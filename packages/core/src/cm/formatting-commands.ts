import { isolateHistory, redo, undo } from "@codemirror/commands";
import { insertNewlineContinueMarkupCommand } from "@codemirror/lang-markdown";
import { indentUnit, syntaxTree } from "@codemirror/language";
import { ChangeSet, EditorState, Facet, Transaction } from "@codemirror/state";
import type { ChangeSpec, Extension, Line, StateCommand, Text, TransactionSpec } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { EditorView, keymap } from "@codemirror/view";

/**
 * 通用的格式命令原语，不绑定任何具体的 Markdown 功能。
 * 标题、列表、表格等功能自己的命令放在各自的包里，基于这里的基础命令组合。
 */

/** Tab 每级缩进的默认空格数 */
export const DEFAULT_TAB_SIZE = 4;

const normalizeTabSize = (tabSize: number | undefined): number => {
    const n = Math.floor(Number(tabSize));
    return Number.isFinite(n) && n >= 1 ? n : DEFAULT_TAB_SIZE;
};

/**
 * 编辑器的缩进配置：`tabSize` 是每级缩进的空格数，默认 4。
 * 它作为 CodeMirror 的 `indentUnit` 下发，所以回车自动缩进、`Mod-]` / `Mod-[`、
 * Tab / Shift-Tab 与工具栏缩进按钮都跟随同一个值。
 */
export function indentSettings(tabSize?: number): Extension {
    const n = normalizeTabSize(tabSize);
    return [indentUnit.of(" ".repeat(n)), EditorState.tabSize.of(n)];
}

/**
 * 行首可退掉的一个缩进单位：能匹配整个单位就退整个单位，否则退一个制表符，
 * 再否则退至多一个单位的空格（兼容手写的 2 空格缩进与制表符缩进）。
 */
function dedentLength(indent: string, unit: string, tabSize: number): number {
    if (indent.startsWith(unit)) return unit.length;
    if (indent.startsWith("\t")) return 1;
    return Math.min(/^ +/.exec(indent)?.[0].length ?? 0, unit === "\t" ? tabSize : unit.length);
}

/**
 * 对当前选区切换行内包裹标记（如 `**` / `*` / `~~` / `==` / `` ` `` / `<u>`...`</u>`）。
 */
export function toggleInlineWrap(view: EditorView, left: string, right: string = left): void {
    toggleInlineWrapRange(view, left, right);
}

type InlineRange = { from: number; to: number };
let chineseWordSegmenter: Intl.Segmenter | undefined;

function wordContainingCursor(state: EditorState, pos: number, left: string, right: string): InlineRange | undefined {
    const word = state.wordAt(pos);
    if (!word || pos <= word.from || pos >= word.to) return;

    const text = state.sliceDoc(word.from, word.to);
    if (!/\p{Script=Han}/u.test(text) || typeof Intl.Segmenter !== "function") return word;

    // Existing delimiters give a more reliable range than re-segmenting the isolated Chinese text.
    if (hasAdjacentWrap(state, word, left, right, true)) return word;

    chineseWordSegmenter ??= new Intl.Segmenter("zh", { granularity: "word" });
    const offset = pos - word.from;
    const segment = chineseWordSegmenter.segment(text).containing(offset);
    if (!segment?.isWordLike || offset === segment.index) return;
    const from = word.from + segment.index;
    return { from, to: from + segment.segment.length };
}

/** Use the current word only for keyboard shortcuts, not toolbar or bubble actions. */
export function toggleInlineWrapForShortcut(view: EditorView, left: string, right: string): void {
    const selection = view.state.selection.main;
    const word = selection.empty ? wordContainingCursor(view.state, selection.head, left, right) : undefined;
    toggleInlineWrapRange(view, left, right, word);
}

function hasAdjacentWrap(
    state: EditorState,
    { from, to }: InlineRange,
    left: string,
    right: string,
    checkStarRuns: boolean,
): boolean {
    const before = state.sliceDoc(Math.max(0, from - left.length), from);
    const after = state.sliceDoc(to, to + right.length);
    if (before !== left || after !== right) return false;
    if (!checkStarRuns || left !== right || (left !== "*" && left !== "**")) return true;

    // A matched run of three stars wraps the word in both bold and italic.
    const opening = state.sliceDoc(Math.max(0, from - 4), from).match(/\*+$/)?.[0].length;
    const closing = state.sliceDoc(to, to + 4).match(/^\*+/)?.[0].length;
    return opening === closing && (opening === left.length || opening === 3);
}

function toggleInlineWrapRange(view: EditorView, left: string, right: string, word?: InlineRange): void {
    const selection = view.state.selection.main;
    const { from, to } = word ?? selection;
    const cursorOffset = word ? selection.head - from : undefined;
    const innerSelection = (start: number, end: number) =>
        cursorOffset === undefined ? { anchor: start, head: end } : { anchor: start + cursorOffset };
    const annotations = word ? isolateHistory.of("full") : undefined;
    const doc = view.state.doc;
    const selected = doc.sliceString(from, to);

    // 情况 1：选区本身已带包裹符号
    if (
        !word &&
        selected.startsWith(left) &&
        selected.endsWith(right) &&
        selected.length >= left.length + right.length
    ) {
        const inner = selected.slice(left.length, selected.length - right.length);
        view.dispatch({
            changes: { from, to, insert: inner },
            selection: { anchor: from, head: from + inner.length },
        });
        view.focus();
        return;
    }

    // 情况 2：选区紧邻外部就是包裹符号
    if (hasAdjacentWrap(view.state, { from, to }, left, right, word !== undefined)) {
        view.dispatch({
            changes: [
                { from: from - left.length, to: from, insert: "" },
                { from: to, to: to + right.length, insert: "" },
            ],
            selection: innerSelection(from - left.length, to - left.length),
            annotations,
        });
        view.focus();
        return;
    }

    // 情况 3：添加包裹符号（空选区时光标落入中间）
    const wrapped = `${left}${selected}${right}`;
    const anchor = from + left.length;
    view.dispatch({
        changes: { from, to, insert: wrapped },
        selection: innerSelection(anchor, anchor + selected.length),
        annotations,
        scrollIntoView: true,
    });
    view.focus();
}

export function indentSelectedLines(view: EditorView, increase: boolean): void {
    const { from, to } = view.state.selection.main;
    const startLine = view.state.doc.lineAt(from).number;
    const endLine = view.state.doc.lineAt(to).number;
    const unit = view.state.facet(indentUnit);
    const changes: Array<{ from: number; to: number; insert: string }> = [];

    for (let l = startLine; l <= endLine; l++) {
        const line = view.state.doc.line(l);
        if (increase) {
            changes.push({ from: line.from, to: line.from, insert: unit });
        } else {
            const n = dedentLength(LEADING_WHITESPACE.exec(line.text)![0], unit, view.state.tabSize);
            if (n > 0) {
                changes.push({ from: line.from, to: line.from + n, insert: "" });
            }
        }
    }
    if (changes.length > 0) view.dispatch({ changes });
    view.focus();
}

/** 一行 Markdown 的块级前缀：`[lead][quote][indent][listMarker]正文` */
export interface BlockPrefix {
    /** 引用前缀之前的前导空白；无引用的行恒为空串 */
    readonly lead: string;
    /** 引用前缀：连续的 `>`，最后一个之后至多保留一个空格；无引用为空串 */
    readonly quote: string;
    /** 最内层容器内的缩进：有引用时是 `> ` 之后的空白，否则是行首空白 */
    readonly indent: string;
    /** 列表标记含尾随空格（任务项含 `[ ] `），如 `- `、`1. `、`- [ ] `；无列表为 null */
    readonly listMarker: string | null;
    /** 前缀之后的正文（有列表时从标记开始） */
    readonly body: string;
}

const LEADING_WHITESPACE = /^\s*/;
const QUOTE_RUN = /^(?:>\s*)*/;
const LIST_MARKER = /^(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/;

/**
 * 解析一行的块级前缀。只认"引用在外、列表在内"的常见嵌套（`> - 项`），
 * 列表项内部的引用（`- > 引用`）按普通列表项处理。
 */
export function parseBlockPrefix(text: string): BlockPrefix {
    const lead = LEADING_WHITESPACE.exec(text)![0];
    const rest = text.slice(lead.length);
    if (!rest.startsWith(">")) {
        return { lead: "", quote: "", indent: lead, listMarker: LIST_MARKER.exec(rest)?.[0] ?? null, body: rest };
    }

    const run = QUOTE_RUN.exec(rest)![0];
    const marks = run.replace(/\s+$/, "");
    const trailing = run.slice(marks.length);
    const body = rest.slice(run.length);
    return {
        lead,
        // `>` 之间保持原样，最后一个之后只保留一个空格，其余空白归入缩进
        quote: trailing ? `${marks} ` : marks,
        indent: trailing.length > 1 ? trailing.slice(1) : "",
        listMarker: LIST_MARKER.exec(body)?.[0] ?? null,
        body,
    };
}

type LineChange = { from: number; to: number; insert: string };

const quoteDepth = (quote: string): number => (quote.match(/>/g) ?? []).length;

/** 列表标记本体（不含任务项的 `[ ] `，那是正文的一部分，不计入子项需要的缩进） */
const LIST_MARK = /^(?:[-*+]|\d+\.)\s+/;

interface ListAnchor {
    /** 标记前的缩进 */
    indent: string;
    /** 标记宽度，即该列表项正文的起始列 */
    markerWidth: number;
}

/** 列表项正文的起始列：子项至少缩进到这里才算嵌套，最多超过 3 格，再深就成了列表项内的缩进代码块 */
const contentColumn = (level: ListAnchor): number => level.indent.length + level.markerWidth;

/**
 * 从当前行向上找列表项：在同一引用层级内跳过空行和缩进的续行，返回第一个满足 `accept` 的列表项。
 * 顶格的非列表行（段落、标题……）或引用层级变化都意味着列表到此为止。
 */
function findListAbove(
    doc: Text,
    lineNo: number,
    quote: string,
    accept: (level: ListAnchor) => boolean,
): ListAnchor | null {
    const depth = quoteDepth(quote);
    for (let n = lineNo - 1; n >= 1; n--) {
        const p = parseBlockPrefix(doc.line(n).text);
        if (quoteDepth(p.quote) !== depth) return null;
        if (!p.listMarker && !p.body.trim()) continue;
        if (p.listMarker) {
            const level = { indent: p.indent, markerWidth: LIST_MARK.exec(p.listMarker)![0].length };
            if (accept(level)) return level;
            continue;
        }
        if (p.indent) continue;
        return null;
    }
    return null;
}

/**
 * Tab：把当前项放到上一项的下一级——上一项缩进加一个缩进单位，但夹在上一项的有效子项区间内
 * （至少到它的正文列，否则不构成嵌套；至多正文列加 3，否则成了缩进代码块）。
 * 已经在上一项的下一级（或更深）时不动，所以连按 Tab 最多只比上一行多一级。
 */
function indentPrefix(p: BlockPrefix, anchor: ListAnchor | null, unit: string): LineChange | null {
    if (p.listMarker) {
        // 上方没有可依附的列表项时不再缩进：再缩一级就成了缩进代码块
        if (!anchor) return null;
        const content = contentColumn(anchor);
        if (p.indent.length >= content) return null;
        const target = Math.min(Math.max(anchor.indent.length + unit.length, content), content + 3);
        const at = p.lead.length + p.quote.length;
        return { from: at, to: at, insert: unit.includes("\t") ? unit : " ".repeat(target - p.indent.length) };
    }
    return p.quote ? { from: p.lead.length, to: p.lead.length, insert: "> " } : null;
}

/**
 * Shift-Tab：退到父项所在的缩进，与 Tab 互为逆操作。
 * 父项是上方最近的、正文列不超过当前缩进的更浅列表项；找不到（顶级项）时只清掉手写的前导空白。
 */
function outdentPrefix(p: BlockPrefix, doc: Text, lineNo: number, unit: string, tabSize: number): LineChange | null {
    if (p.listMarker) {
        const at = p.lead.length + p.quote.length;
        const width = p.indent.length;
        const parent = width
            ? findListAbove(doc, lineNo, p.quote, (level) => level.indent.length < width && contentColumn(level) <= width)
            : null;
        if (parent) return { from: at, to: at + width, insert: parent.indent };
        const n = dedentLength(p.indent, unit, tabSize);
        return n > 0 ? { from: at, to: at + n, insert: "" } : null;
    }
    if (!p.quote) return null;
    // 去掉最外层的 `>` 及其后的一个空格
    const at = p.lead.length;
    const withSpace = p.quote.length > 1 && /\s/.test(p.quote[1]);
    return { from: at, to: at + (withSpace ? 2 : 1), insert: "" };
}

const VERBATIM_BLOCKS = new Set(["FencedCode", "CodeBlock", "CodeText", "Comment", "HTMLBlock"]);

/**
 * 该位置所在的"原样内容块"（依据当前语法树）：围栏代码块、缩进代码块、HTML 块或注释。
 * 这些块里的 `- x`、`> x` 都是普通字符，不能按列表 / 引用处理。
 * 返回块类型的节点名，不在其中时为 null。
 */
export function verbatimBlockAt(state: EditorState, pos: number): string | null {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
    while (node) {
        if (VERBATIM_BLOCKS.has(node.name)) return node.name;
        node = node.parent;
    }
    return null;
}

/** 行内第一个非空白字符所在的位置。缩进代码块的语法节点从缩进之后才开始，所以不能直接用行首查询 */
function firstContentPos(line: Line): number {
    return line.from + LEADING_WHITESPACE.exec(line.text)![0].length;
}

/**
 * 该行是否是代码块的内容行（不含围栏行）。
 * 围栏末尾的空行不属于任何 `CodeText` 节点、直接挂在 `FencedCode` 下，所以只要落在围栏内且不是围栏标记就算内容。
 */
function isCodeContent(state: EditorState, line: Line): boolean {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(firstContentPos(line), 1);
    if (node.name === "CodeMark" || node.name === "CodeInfo") return false;
    for (; node; node = node.parent) {
        if (node.name === "CodeText" || node.name === "CodeBlock" || node.name === "FencedCode") return true;
    }
    return false;
}

function canEdit(view: EditorView): boolean {
    if (view.composing) return false;
    return !view.state.readOnly && Boolean(view.state.facet(EditorView.editable));
}

/**
 * Tab / Shift-Tab：调整光标所在行（或选区各行）的块层级，只处理 `applies` 认可的行。
 * - 列表项（含任务项）：Tab 放到上一项的下一级，最多比上一行多一级，上方没有可依附的列表项时不缩；
 *   Shift-Tab 退到父项所在的缩进，已在顶级时不动；
 * - 引用：Tab 多一层 `>`，Shift-Tab 少一层；
 * - 引用里的列表（`> - 项`）按最内层的结构（列表）处理。
 * 代码块内的行不处理。命中但不满足条件时吃掉按键、不改文档；返回 false 表示没有行命中，交给后续按键处理。
 */
export function shiftBlockLevel(
    view: EditorView,
    applies: (prefix: BlockPrefix) => boolean,
    direction: 1 | -1,
): boolean {
    if (!canEdit(view)) return false;

    const { from, to } = view.state.selection.main;
    const doc = view.state.doc;
    const unit = view.state.facet(indentUnit);
    const changes: ChangeSpec[] = [];
    let matched = false;

    for (let l = doc.lineAt(from).number, end = doc.lineAt(to).number; l <= end; l++) {
        const line = doc.line(l);
        const prefix = parseBlockPrefix(line.text);
        if (!applies(prefix) || verbatimBlockAt(view.state, firstContentPos(line))) continue;
        matched = true;
        const change =
            direction === 1
                ? indentPrefix(prefix, prefix.listMarker ? findListAbove(doc, l, prefix.quote, () => true) : null, unit)
                : outdentPrefix(prefix, doc, l, unit, view.state.tabSize);
        if (change) changes.push({ from: line.from + change.from, to: line.from + change.to, insert: change.insert });
    }

    if (!matched) return false;
    if (changes.length > 0) {
        view.dispatch({ changes, userEvent: direction === 1 ? "input.indent" : "delete.dedent" });
    }
    return true;
}

/**
 * Tab / Shift-Tab 在代码块内容里的语义（围栏行与代码块之外的行不处理，返回 false）：
 * - 无选区的 Tab：在光标处插入一个缩进单位，和代码编辑器一致；
 * - 有选区的 Tab：所选各行缩进一级；Shift-Tab：光标行或所选各行退一级缩进，没有可退的缩进时只吃掉按键。
 */
export function indentCodeLines(view: EditorView, direction: 1 | -1): boolean {
    if (!canEdit(view)) return false;

    const sel = view.state.selection.main;
    const doc = view.state.doc;
    const unit = view.state.facet(indentUnit);

    if (direction === 1 && sel.empty) {
        if (!isCodeContent(view.state, doc.lineAt(sel.head))) return false;
        view.dispatch({
            changes: { from: sel.from, insert: unit },
            selection: { anchor: sel.from + unit.length },
            userEvent: "input.indent",
            scrollIntoView: true,
        });
        return true;
    }

    const changes: ChangeSpec[] = [];
    let matched = false;
    for (let l = doc.lineAt(sel.from).number, end = doc.lineAt(sel.to).number; l <= end; l++) {
        const line = doc.line(l);
        if (!isCodeContent(view.state, line)) continue;
        matched = true;
        if (direction === 1) {
            changes.push({ from: line.from, insert: unit });
        } else {
            const n = dedentLength(LEADING_WHITESPACE.exec(line.text)![0], unit, view.state.tabSize);
            if (n > 0) changes.push({ from: line.from, to: line.from + n });
        }
    }

    if (!matched) return false;
    if (changes.length > 0) {
        view.dispatch({ changes, userEvent: direction === 1 ? "input.indent" : "delete.dedent" });
    }
    return true;
}

/** 代码块内的 Tab / Shift-Tab 键位。装在编辑态扩展里，子编辑器（如 Callout 正文）也应安装 */
export const codeIndentKeymap: Extension = keymap.of([
    {
        key: "Tab",
        run: (view) => indentCodeLines(view, 1),
        shift: (view) => indentCodeLines(view, -1),
    },
]);

/**
 * 在光标处插入块级片段。
 * - 空选区或光标在行尾：插在当前行之后；
 * - `replaceSelection`：把已选的原文包进片段（代码块、公式、Callout），`cursorOffset` 指定光标落在片段的哪里。
 */
export function insertBlockSnippet(
    view: EditorView,
    snippet: string,
    conversion?: { replaceSelection: true; cursorOffset: number },
): void {
    const selection = view.state.selection.main;
    // 只有已将原文写入片段的转换命令可以替换选区；表格、分隔线插在末行之后。
    const endLine = view.state.doc.lineAt(selection.to);
    const insertAt = selection.empty || selection.to === endLine.from ? selection.to : endLine.to;
    const { from, to } = conversion?.replaceSelection ? selection : { from: insertAt, to: insertAt };
    const line = view.state.doc.lineAt(from);
    const needLeadingNewline = from > line.from && line.text.slice(0, from - line.from).trim().length > 0;
    const prefix = needLeadingNewline ? "\n\n" : "";
    const text = `${prefix}${snippet}\n`;
    const targetCursor = conversion ? from + prefix.length + conversion.cursorOffset : from + text.length;

    view.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: Math.min(targetCursor, from + text.length) },
        annotations: selection.empty ? undefined : isolateHistory.of("full"),
        scrollIntoView: true,
    });
    view.focus();
}

export function runUndo(view: EditorView): void {
    undo(view);
    view.focus();
}

export function runRedo(view: EditorView): void {
    redo(view);
    view.focus();
}

/**
 * 行首退格解包：光标停在行首前缀（标题的 `# `、列表的 `- `、引用的 `> `……）之内时，
 * 退格直接删掉整个前缀并把光标落到行首。`match` 需用捕获组 1 表示前缀本体。
 */
export function unwrapLinePrefixOnBackspace(
    view: EditorView,
    match: (text: string) => RegExpMatchArray | null,
): boolean {
    if (view.composing) return false;
    const sel = view.state.selection.main;
    if (!sel.empty) return false;

    const pos = sel.head;
    const line = view.state.doc.lineAt(pos);
    const offsetInLine = pos - line.from;
    const m = match(line.text);
    if (!m || offsetInLine <= 0 || offsetInLine > m[1].length) return false;

    view.dispatch({
        changes: { from: line.from, to: line.from + m[1].length, insert: "" },
        selection: { anchor: line.from },
    });
    return true;
}

/**
 * 回车续行：光标在行尾且本行匹配 `match` 时，换行并带上下一项的前缀。
 * `nextPrefix` 返回 null 表示当前是空项，再按回车即退出（清空本行）。
 */
export function continueLineOnEnter(
    view: EditorView,
    match: (text: string) => RegExpMatchArray | null,
    nextPrefix: (m: RegExpMatchArray) => string | null,
): boolean {
    if (view.composing) return false;
    const sel = view.state.selection.main;
    if (!sel.empty) return false;
    const line = view.state.doc.lineAt(sel.head);
    if (sel.head !== line.to) return false;

    const m = match(line.text);
    if (!m) return false;
    const prefix = nextPrefix(m);
    if (prefix === null) {
        view.dispatch({ changes: { from: line.from, to: line.to, insert: "" } });
        return true;
    }

    const next = `\n${prefix}`;
    view.dispatch({
        changes: { from: sel.head, to: sel.head, insert: next },
        selection: { anchor: sel.head + next.length },
        scrollIntoView: true,
    });
    return true;
}

/** 在 `state` 上运行命令并截获它要派发的事务（不真正应用）；命令不处理时返回 null */
function captureTransaction(command: StateCommand, state: EditorState): Transaction | null {
    let captured: Transaction | null = null;
    command({ state, dispatch: (tr) => (captured = tr) });
    return captured;
}

/** 光标是否紧跟在行首块级标记之后：标记与光标之间只有空白，如 `- |正文`、`> |正文`、`> - [ ] |正文` */
function caretInMarkerSpace(text: string, offset: number): boolean {
    const p = parseBlockPrefix(text);
    if (!p.quote && !p.listMarker) return false;
    const bodyStart = p.lead.length + p.quote.length + p.indent.length + (p.listMarker?.length ?? 0);
    const markerEnd = text.slice(0, bodyStart).trimEnd().length;
    return offset > markerEnd && offset <= bodyStart;
}

/**
 * 自带续行删掉的是光标前、标记后的空白：改成保留一个空格，其余照删。
 * 补回的空格插在换行之前，其后的内容与光标顺延一位；不是这种删空白的变化则返回 null（原样派发）。
 */
function keepMarkerSpace(tr: Transaction, pos: number): TransactionSpec | null {
    const line = tr.startState.doc.lineAt(pos);
    let newlineAt: number | null = null;
    tr.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
        if (
            toA === pos &&
            fromA < toA &&
            !/\S/.test(line.text.slice(fromA - line.from, toA - line.from)) &&
            inserted.sliceString(0, 1) === "\n"
        ) {
            newlineAt = fromB;
        }
    });
    if (newlineAt === null) return null;

    const space = ChangeSet.of({ from: newlineAt, insert: " " }, tr.newDoc.length);
    return {
        changes: tr.changes.compose(space),
        selection: tr.selection?.map(space),
        effects: tr.effects,
        scrollIntoView: tr.scrollIntoView,
        userEvent: tr.annotation(Transaction.userEvent),
    };
}

/**
 * 语言自带的回车续行，关掉了它的一个默认行为：紧凑列表的第二个空项回车时不是退出列表，
 * 而是把这一项往下挪一行、在上方补一个空行把列表撑成松散列表。关掉后空列表项回车一律退出
 * 当前列表（有缩进则退一级），与 Obsidian 一致。
 * `markdown()` 不会把该配置透传给自带的 keymap，所以要以同样的高优先级装在语言之前（见 assembleFeatures）。
 */
export const continueMarkupOnEnter: StateCommand = insertNewlineContinueMarkupCommand({ nonTightLists: false });

export type NewlineHandler = (view: EditorView) => boolean;

/**
 * 要抢在语言自带的回车续行之前处理的回车命令。功能通过这个 Facet 声明，编排层把它们装在
 * 高优先级 keymap 的最前面（见 assembleFeatures）；命令不处理时返回 false，交给后续的续行。
 */
export const newlineHandlers = Facet.define<readonly NewlineHandler[], readonly NewlineHandler[]>({
    combine: (handlers) => handlers.flat(),
});

/** 依次询问各功能声明的回车命令，第一个处理的生效 */
export function runNewlineHandlers(view: EditorView): boolean {
    for (const handle of view.state.facet(newlineHandlers)) {
        if (handle(view)) return true;
    }
    return false;
}

/**
 * 回车时给 CodeMirror 自带的列表 / 引用续行打补丁：光标紧跟在行首标记之后（如 `- |正文`）时，
 * 自带续行会把标记后的空白一并删掉，留下 `-` 这样的残缺标记。这里先于它接管：仍调用自带续行
 * （引用层级、有序编号、任务标记都照旧），只把它删掉的空白补回一个空格，然后一次派发。
 * 行尾与正文中间不处理，返回 false 交给后续按键。
 * 语言的 keymap 是高优先级且先于功能装配，所以本命令也必须以 `Prec.high` 装在语言之前才轮得到。
 */
export function newlineAfterMarker(view: EditorView): boolean {
    if (view.composing) return false;
    const sel = view.state.selection.main;
    if (!sel.empty) return false;
    const line = view.state.doc.lineAt(sel.head);
    // 行尾（含只有标记的空项）不走这里：交给同一 keymap 里紧随其后的 continueMarkupOnEnter
    if (sel.head === line.to || !caretInMarkerSpace(line.text, sel.head - line.from)) return false;

    const tr = captureTransaction(continueMarkupOnEnter, view.state);
    if (!tr) return false;
    const fixed = keepMarkerSpace(tr, sel.head);
    if (fixed) view.dispatch(fixed);
    else view.dispatch(tr);
    return true;
}

import { isolateHistory, redo, undo } from "@codemirror/commands";
import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

/**
 * 通用的格式命令原语，不绑定任何具体的 Markdown 功能。
 * 标题、列表、表格等功能自己的命令放在各自的包里，基于这里的基础命令组合。
 */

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
    const changes: Array<{ from: number; to: number; insert: string }> = [];

    for (let l = startLine; l <= endLine; l++) {
        const line = view.state.doc.line(l);
        if (increase) {
            changes.push({ from: line.from, to: line.from, insert: "    " });
        } else {
            const m = line.text.match(/^( {1,4}|\t)/);
            if (m) {
                changes.push({ from: line.from, to: line.from + m[0].length, insert: "" });
            }
        }
    }
    if (changes.length > 0) view.dispatch({ changes });
    view.focus();
}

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

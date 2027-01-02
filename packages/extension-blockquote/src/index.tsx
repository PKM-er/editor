import { ensureSyntaxTree } from "@codemirror/language";
import { Decoration, EditorView, keymap } from "@codemirror/view";
import { TextQuote } from "lucide-react";
import {
    defineFeature,
    formatStateContributors,
    inlineNodeHandlers,
    newlineHandlers,
    shiftBlockLevel,
    slashCommands,
    unwrapLinePrefixOnBackspace,
    verbatimBlockAt,
    type EditorFeature,
    type InlineNodeContext,
} from "@pkmer/extension-core";

/**
 * 行首完整的引用前缀：所有层级的 `>` 及其间的空白，最后一个之后至多一个空白。
 * 捕获 1 是前缀（含前导空白），捕获 2 是正文。
 */
const QUOTE_LINE = /^(\s*(?:>\s*)*>\s?)(.*)$/;

/** 每一层引用占的宽度（竖线 + 留白），缩进与竖线间距都以它为准 */
const LEVEL_WIDTH = 12;
/** 最多按这么多层缩进；更深的引用同样隐藏标记，只是缩进不再增加 */
const MAX_DEPTH = 8;
/** 行装饰上的层级标记，主题按它决定缩进和竖线数量 */
const DEPTH_ATTR = "data-cm-md-quote-depth";

const BAR_COLOR = "hsl(var(--brand, 38 96% 49%) / 0.6)";

function quoteMarksOnLine(first: InlineNodeContext["node"], lineTo: number): number[] {
    // 这一行上的全部标记。层级只能数节点：惰性续行会让嵌套引用的 QuoteMark 挂在不同深度的父节点下，
    // 所以从第一个标记起先序往后走：只进入 Blockquote（嵌套引用的标记是它的首个子节点），不进入正文
    const marks: number[] = [];
    const cursor = first.node.cursor();
    do {
        if (cursor.from >= lineTo) break;
        if (cursor.name === "QuoteMark") marks.push(cursor.from);
    } while (cursor.next(cursor.name === "Blockquote"));
    return marks;
}

function quotePrefixEnd(text: string, lastMarkOffset: number): number {
    const afterMark = lastMarkOffset + 1;
    return /[ \t]/.test(text.charAt(afterMark)) ? afterMark + 1 : afterMark;
}

/**
 * 引用块 `> `：隐藏行首所有层级的引用标记，按层级缩进并画出多层竖线。
 * 标记按 Lezer 的 `QuoteMark` 节点识别，所以引用里代码块内容的 `>` 不会被当成引用；
 * Callout 由块级 widget 覆盖源码，这里不需要根据文本猜测 Callout。
 */
function renderQuoteMark({ state, node, entries }: InlineNodeContext): void {
    const line = state.doc.lineAt(node.from);
    // 每行只在它的第一个标记处处理一次：第一个标记之前只有前导空白
    if (state.sliceDoc(line.from, node.from).trim()) return;

    const marks = quoteMarksOnLine(node, line.to);
    // 文档末尾还没跟上空白的 `>` 可能正在输入，先不当作引用行
    if (marks[marks.length - 1] === state.doc.length - 1) marks.pop();
    if (marks.length === 0) return;

    entries.push({
        from: line.from,
        to: line.from,
        deco: Decoration.line({
            class: "cm-md-blockquote-line",
            attributes: { [DEPTH_ATTR]: String(Math.min(marks.length, MAX_DEPTH)) },
        }),
    });
    const end = quotePrefixEnd(line.text, marks[marks.length - 1] - line.from);
    entries.push({ from: line.from, to: line.from + end, deco: Decoration.replace({}) });
}

/**
 * 引用里的围栏代码块：编排层不深入代码块，但其中各行行首的引用标记仍是引用前缀，要照常隐藏。
 * 代码内容里的 `>` 不是 QuoteMark，不会被碰到。
 */
function renderQuoteMarksInFence(ctx: InlineNodeContext): void {
    for (const node of ctx.node.node.getChildren("QuoteMark")) {
        renderQuoteMark({ ...ctx, node });
    }
}

/**
 * 引用竖线用同一个重复渐变绘制，不同层级的行也能对齐。
 */
function quoteTheme() {
    const rules: Parameters<typeof EditorView.theme>[0] = {
        ".cm-md-blockquote-line": {
            position: "relative",
            color: "hsl(var(--muted-foreground, 33 10% 42%))",
            "&::before": {
                content: "''",
                position: "absolute",
                top: "0",
                bottom: "0",
                left: "0",
                background: `repeating-linear-gradient(to right, ${BAR_COLOR} 0 3px, transparent 3px ${LEVEL_WIDTH}px)`,
                pointerEvents: "none",
            },
        },
    };
    for (let depth = 1; depth <= MAX_DEPTH; depth++) {
        const selector = `.cm-md-blockquote-line[${DEPTH_ATTR}="${depth}"]`;
        rules[selector] = {
            paddingLeft: `${depth * LEVEL_WIDTH}px !important`,
        };
        rules[`${selector}::before`] = { width: `${depth * LEVEL_WIDTH}px` };
    }
    return EditorView.theme(rules);
}

/** 把选区各行设为引用；已是引用（无论多少层）则取消 */
export function toggleBlockquote(view: EditorView): void {
    const { state } = view;
    const { from, to } = state.selection.main;
    const startLine = state.doc.lineAt(from).number;
    const endLine = state.doc.lineAt(to).number;
    const tree = ensureSyntaxTree(state, state.doc.line(endLine).to);
    const changes: Array<{ from: number; to: number; insert: string }> = [];

    for (let l = startLine; l <= endLine; l++) {
        const line = state.doc.line(l);
        const m = line.text.match(/^(\s*)>/);
        if (m) {
            const first = tree?.resolve(line.from + m[1].length, 1);
            // 代码或 HTML 中行首的 `>` 是正文，不能当作前缀删除。
            if (first?.name !== "QuoteMark") continue;
            const marks = quoteMarksOnLine(first, line.to);
            const end = quotePrefixEnd(line.text, marks[marks.length - 1] - line.from);
            changes.push({ from: first.from, to: line.from + end, insert: "" });
        } else {
            changes.push({ from: line.from, to: line.from, insert: "> " });
        }
    }
    if (changes.length > 0) view.dispatch({ changes });
    view.focus();
}

interface QuoteLineAtCaret {
    readonly from: number;
    readonly to: number;
    /** 引用前缀（含前导空白） */
    readonly prefix: string;
    /** 前缀之后的正文 */
    readonly body: string;
}

/**
 * 光标在行尾且该行以引用前缀开头时，返回这一行的引用信息。
 * 引用里代码块的内容（如围栏内的 `>`）是普通字符，不算引用行。
 */
function quoteLineAtCaret(view: EditorView): QuoteLineAtCaret | null {
    if (view.composing || view.state.readOnly) return null;
    const sel = view.state.selection.main;
    if (!sel.empty) return null;
    const line = view.state.doc.lineAt(sel.head);
    if (sel.head !== line.to) return null;

    const m = line.text.match(QUOTE_LINE);
    if (!m || verbatimBlockAt(view.state, line.from + m[1].lastIndexOf(">"))) return null;
    return { from: line.from, to: line.to, prefix: m[1], body: m[2] };
}

/**
 * 空引用行（只剩引用前缀）上的回车：多于一层时退一层，只剩一层时退出引用。
 * 语言自带的续行在这里只会再续一条空引用行，所以要通过 `newlineHandlers` 抢在它前面。
 */
function exitBlockquoteOnEnter(view: EditorView): boolean {
    const quoted = quoteLineAtCaret(view);
    if (!quoted || quoted.body.trim()) return false;

    // 没有倒数第二个 `>` 说明整行都是前缀，清空即退出引用
    const innermost = quoted.prefix.lastIndexOf(">");
    const outer = quoted.prefix.slice(0, innermost).lastIndexOf(">");
    if (outer === -1) {
        view.dispatch({ changes: { from: quoted.from, to: quoted.to, insert: "" }, selection: { anchor: quoted.from } });
        return true;
    }
    // 去掉最里层，补一个空格让光标仍停在这一层的正文起点
    const at = quoted.from + outer + 1;
    view.dispatch({ changes: { from: at, to: quoted.to, insert: " " }, selection: { anchor: at + 1 } });
    return true;
}

/**
 * 引用块：`> ` 前缀所见即所得（嵌套层级按深度缩进并画多层竖线）、
 * 回车续行（空行再回车：多层时退一层，只剩一层时退出）、行首退格取消一层引用、
 * Tab / Shift-Tab 增减一层 `>`（引用里的列表按列表缩进处理）。
 */
export function blockquote(): EditorFeature {
    return defineFeature("blockquote", {
        extension: [
            inlineNodeHandlers.of([
                { node: "QuoteMark", handle: renderQuoteMark },
                { node: "FencedCode", handle: renderQuoteMarksInFence },
            ]),
            quoteTheme(),
            formatStateContributors.of([
                (view) => {
                    const text = view.state.doc.lineAt(view.state.selection.main.from).text;
                    return { blockquote: /^\s*>/.test(text) };
                },
            ]),
            newlineHandlers.of([exitBlockquoteOnEnter]),
            keymap.of([
                {
                    key: "Enter",
                    // 兜底续行：自带续行不处理时（如语法树还没解析到这一行）按完整层级续行；空行已由 exitBlockquoteOnEnter 处理
                    run: (view) => {
                        const quoted = quoteLineAtCaret(view);
                        if (!quoted || !quoted.body.trim()) return false;
                        const prefix = quoted.prefix.endsWith(" ") ? quoted.prefix : `${quoted.prefix} `;
                        view.dispatch({
                            changes: { from: quoted.to, to: quoted.to, insert: `\n${prefix}` },
                            selection: { anchor: quoted.to + 1 + prefix.length },
                            scrollIntoView: true,
                        });
                        return true;
                    },
                },
                {
                    key: "Backspace",
                    run: (view) => unwrapLinePrefixOnBackspace(view, (text) => text.match(/^(\s*>\s?)/)),
                },
                {
                    key: "Tab",
                    run: (view) => shiftBlockLevel(view, (prefix) => prefix.quote !== "", 1),
                    shift: (view) => shiftBlockLevel(view, (prefix) => prefix.quote !== "", -1),
                },
            ]),
            slashCommands.of([
                {
                    id: "quote",
                    order: 22,
                    label: { zh: "引用", en: "Quote" },
                    hint: ">",
                    keywords: "quote blockquote 引用",
                    icon: <TextQuote className="h-4 w-4" />,
                    run: (view) => toggleBlockquote(view),
                },
            ]),
        ],
    });
}

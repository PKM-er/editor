import { Decoration, EditorView, keymap } from "@codemirror/view";
import { TextQuote } from "lucide-react";
import {
    continueLineOnEnter,
    defineFeature,
    formatStateContributors,
    inlineNodeHandlers,
    shiftBlockLevel,
    slashCommands,
    unwrapLinePrefixOnBackspace,
    type EditorFeature,
    type InlineNodeContext,
} from "@pkmer/extension-core";

const QUOTE_LINE = /^(\s*>\s?)(.*)$/;

/**
 * 引用块 `> `：仅在真正输入 `> ` 空格后隐藏前缀并显示竖线。
 * `> [!note]` 这类标注块由标注块功能整体渲染，这里跳过。
 */
function renderBlockquote({ state, node, entries }: InlineNodeContext): boolean | void {
    const startLine = state.doc.lineAt(node.from).number;
    const endLine = state.doc.lineAt(node.to).number;
    if (/^>\s*\[!/i.test(state.doc.line(startLine).text.trim())) return false;

    for (let l = startLine; l <= endLine; l++) {
        const line = state.doc.line(l);
        const quotePrefix = line.text.match(/^(\s*>\s)/);
        if (!quotePrefix) continue;
        entries.push({
            from: line.from,
            to: line.from,
            deco: Decoration.line({ class: "cm-md-blockquote-line" }),
        });
        entries.push({
            from: line.from,
            to: line.from + quotePrefix[1].length,
            deco: Decoration.replace({}),
        });
    }
    return;
}

/** 把选区各行设为引用；已是引用则取消 */
export function toggleBlockquote(view: EditorView): void {
    const { from, to } = view.state.selection.main;
    const startLine = view.state.doc.lineAt(from).number;
    const endLine = view.state.doc.lineAt(to).number;
    const changes: Array<{ from: number; to: number; insert: string }> = [];

    for (let l = startLine; l <= endLine; l++) {
        const line = view.state.doc.line(l);
        const m = line.text.match(/^(\s*)>\s?/);
        if (m) {
            changes.push({ from: line.from + m[1].length, to: line.from + m[0].length, insert: "" });
        } else {
            changes.push({ from: line.from, to: line.from, insert: "> " });
        }
    }
    if (changes.length > 0) view.dispatch({ changes });
    view.focus();
}

/**
 * 引用块：`> ` 前缀所见即所得、回车续行（空行再回车退出）、行首退格取消引用、
 * Tab / Shift-Tab 增减一层 `>`（引用里的列表按列表缩进处理）。
 */
export function blockquote(): EditorFeature {
    return defineFeature("blockquote", {
        extension: [
            inlineNodeHandlers.of([{ node: "Blockquote", handle: renderBlockquote }]),
            EditorView.theme({
                ".cm-md-blockquote-line": {
                    borderLeft: "3px solid hsl(var(--brand, 38 96% 49%) / 0.6)",
                    paddingLeft: "12px !important",
                    color: "hsl(var(--muted-foreground, 33 10% 42%))",
                },
            }),
            formatStateContributors.of([
                (view) => {
                    const text = view.state.doc.lineAt(view.state.selection.main.from).text;
                    return { blockquote: /^\s*>/.test(text) };
                },
            ]),
            keymap.of([
                {
                    key: "Enter",
                    run: (view) =>
                        continueLineOnEnter(
                            view,
                            (text) => text.match(QUOTE_LINE),
                            // 空引用行再回车退出；刚敲下 `> [!` 可能是在写标注块，也不续行
                            (m) =>
                                !m[2].trim() && !/^\[!/.test(m[2].trim())
                                    ? null
                                    : m[1].endsWith(" ")
                                      ? m[1]
                                      : `${m[1]} `,
                        ),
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

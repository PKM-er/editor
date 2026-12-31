import "./styles.css";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { MarkdownConfig } from "@lezer/markdown";
import { Tag, tags as t } from "@lezer/highlight";
import { Highlighter } from "lucide-react";
import { defineInlineMark, type EditorFeature } from "@pkmer/extension-core";

const highlightTag = Tag.define();
// @lezer/markdown 通过 DelimiterType 对象引用相等配对开闭分隔符，必须使用同一常量实例！
const HighlightDelim = { resolve: "Highlight", mark: "HighlightMark" };

/**
 * Lezer Markdown 的行内扩展：支持 `==高亮==`，连续三个及以上的等号（如 `===`）不作为分隔符。
 */
const highlightSyntax: MarkdownConfig = {
    defineNodes: [
        { name: "Highlight", style: { "Highlight/...": highlightTag } },
        { name: "HighlightMark", style: t.processingInstruction },
    ],
    parseInline: [
        {
            name: "Highlight",
            parse(cx, next, pos) {
                if (next !== 61 /* = */ || cx.char(pos + 1) !== 61) return -1;
                // 连续 3 个及以上等号（如 ===）不作为高亮分隔符
                if (cx.char(pos - 1) === 61 || cx.char(pos + 2) === 61) return -1;
                return cx.addDelimiter(HighlightDelim, pos, pos + 2, true, true);
            },
        },
    ],
};

/** 高亮：`==文本==` 所见即所得，快捷键 Mod-h */
export function highlight(): EditorFeature {
    return defineInlineMark({
        id: "highlight",
        node: "Highlight",
        marker: "==",
        key: "Mod-h",
        label: { zh: "高亮", en: "Highlight" },
        icon: Highlighter,
        order: 23,
        group: 1,
        style: syntaxHighlighting(
            HighlightStyle.define([
                {
                    tag: highlightTag,
                    backgroundColor: "hsl(var(--brand, 38 96% 49%) / 0.22)",
                    borderRadius: "3px",
                    padding: "0 3px",
                },
            ]),
        ),
        syntax: highlightSyntax,
    });
}

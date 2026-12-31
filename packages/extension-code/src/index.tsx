import "./styles.css";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Decoration, EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { Code } from "lucide-react";
import {
    defineInlineMark,
    type EditorFeature,
    type InlineDecoEntry,
    type InlineNodeContext,
} from "@pkmer/extension-core";

/** 行内代码：加等宽气泡底色，并隐藏首尾的反引号 */
function renderInlineCode({ node, entries }: InlineNodeContext): false {
    entries.push({ from: node.from, to: node.to, deco: Decoration.mark({ class: "cm-md-inline-code" }) });
    const first = node.node.firstChild;
    const last = node.node.lastChild;
    if (first && last && last !== first && last.from > first.to) {
        const hide = (mark: typeof first): InlineDecoEntry => ({
            from: mark.from,
            to: mark.to,
            deco: Decoration.replace({}),
        });
        if (first.name === "CodeMark") entries.push(hide(first));
        if (last.name === "CodeMark") entries.push(hide(last));
    }
    return false;
}

/** 行内代码：`` `代码` `` 所见即所得 */
export function code(): EditorFeature {
    return defineInlineMark({
        id: "code",
        node: "InlineCode",
        marker: "`",
        label: { zh: "代码", en: "Code" },
        icon: Code,
        order: 25,
        group: 1,
        renderNode: renderInlineCode,
        style: [
            EditorView.theme({
                ".cm-md-inline-code": {
                    backgroundColor: "hsl(var(--muted, 38 20% 93%) / 0.85)",
                    color: "hsl(var(--foreground, 30 12% 11%))",
                    border: "1px solid hsl(var(--border, 38 20% 87%) / 0.65)",
                    borderRadius: "4px",
                    padding: "1px 5px",
                    fontFamily:
                        "var(--font-monospace-default, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)",
                    fontSize: "0.86em",
                },
            }),
            syntaxHighlighting(
                HighlightStyle.define([
                    {
                        tag: t.monospace,
                        fontFamily:
                            "var(--font-monospace-default, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)",
                        fontSize: "0.88em",
                    },
                ]),
            ),
        ],
    });
}

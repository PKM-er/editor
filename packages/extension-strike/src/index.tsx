import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { Strikethrough } from "lucide-react";
import { defineInlineMark, type EditorFeature } from "@pkmer/extension-core";

/** 删除线：`~~文本~~` 所见即所得 */
export function strike(): EditorFeature {
    return defineInlineMark({
        id: "strike",
        node: "Strikethrough",
        marker: "~~",
        key: "Mod-Shift-x",
        label: { zh: "删除线", en: "Strikethrough" },
        icon: Strikethrough,
        order: 24,
        group: 1,
        style: syntaxHighlighting(
            HighlightStyle.define([{ tag: t.strikethrough, textDecoration: "line-through", opacity: "0.68" }]),
        ),
    });
}

import "./styles.css";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { Bold } from "lucide-react";
import { defineInlineMark, type EditorFeature } from "@pkmer/extension-core";

/** 粗体：`**文本**` 所见即所得，快捷键 Mod-b */
export function bold(): EditorFeature {
    return defineInlineMark({
        id: "bold",
        node: "StrongEmphasis",
        marker: "**",
        key: "Mod-b",
        label: { zh: "粗体", en: "Bold" },
        icon: Bold,
        order: 20,
        group: 1,
        style: syntaxHighlighting(HighlightStyle.define([{ tag: t.strong, fontWeight: "700" }])),
    });
}

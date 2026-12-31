import "./styles.css";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { Italic } from "lucide-react";
import { defineInlineMark, selectionHasWrap, type EditorFeature } from "@pkmer/extension-core";

/** 斜体：`*文本*` 所见即所得，快捷键 Mod-i */
export function italic(): EditorFeature {
    return defineInlineMark({
        id: "italic",
        node: "Emphasis",
        marker: "*",
        key: "Mod-i",
        label: { zh: "斜体", en: "Italic" },
        icon: Italic,
        order: 21,
        group: 1,
        // 光标落在粗体内部时，两侧同样是 `*`，不能误判为斜体
        isActive: (view) => selectionHasWrap(view, "*") && !selectionHasWrap(view, "**"),
        style: syntaxHighlighting(HighlightStyle.define([{ tag: t.emphasis, fontStyle: "italic" }])),
    });
}

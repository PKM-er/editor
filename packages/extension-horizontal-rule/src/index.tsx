import "./styles.css";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { Minus, SquareSplitVertical } from "lucide-react";
import {
    defineFeature,
    insertBlockSnippet,
    inlineNodeHandlers,
    slashCommands,
    toolbarItems,
    type EditorFeature,
    type InlineNodeContext,
} from "@pkmer/extension-core";

class HorizontalRuleWidget extends WidgetType {
    eq(): boolean {
        return true;
    }
    toDOM(): HTMLElement {
        const hr = document.createElement("hr");
        hr.className = "cm-md-hr";
        return hr;
    }
}

/** 分割线 `---`、`***`：始终渲染为水平线 */
function renderHorizontalRule({ node, entries }: InlineNodeContext): void {
    entries.push({
        from: node.from,
        to: node.to,
        deco: Decoration.replace({ widget: new HorizontalRuleWidget() }),
    });
}

/** 在当前行之后插入一条分割线 */
export function insertHorizontalRule(view: EditorView): void {
    insertBlockSnippet(view, "---");
}

/**
 * 分割线：`---` 所见即所得，工具栏「更多」与斜杠菜单里可插入。
 */
export function horizontalRule(): EditorFeature {
    return defineFeature("horizontal-rule", {
        extension: [
            inlineNodeHandlers.of([{ node: "HorizontalRule", handle: renderHorizontalRule }]),
            EditorView.theme({
                ".cm-md-hr": {
                    display: "block",
                    border: "none",
                    borderTop: "1px solid hsl(var(--border, 38 20% 87%))",
                    margin: "12px 0",
                    width: "100%",
                },
            }),
            toolbarItems.of([
                {
                    id: "divider",
                    order: 52,
                    group: 3,
                    more: {
                        label: { zh: "分割线", en: "Divider" },
                        icon: <Minus className="h-3.5 w-3.5" />,
                        run: ({ view }) => insertHorizontalRule(view),
                    },
                },
            ]),
            slashCommands.of([
                {
                    id: "divider",
                    order: 27,
                    label: { zh: "分割线", en: "Divider" },
                    hint: "---",
                    keywords: "hr divider 分割线",
                    icon: <SquareSplitVertical className="h-4 w-4" />,
                    run: (view) => insertHorizontalRule(view),
                },
            ]),
        ],
    });
}

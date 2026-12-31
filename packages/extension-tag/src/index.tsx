import "./styles.css";
import { Decoration, EditorView } from "@codemirror/view";
import {
    TAG_PATTERN,
    TAG_TRIGGER_REGEX,
    defineFeature,
    lineScanHandlers,
    overlayTriggers,
    type EditorFeature,
    type LineScanContext,
    type OverlayMenuItem,
    type OverlayTriggerMatchContext,
    type OverlayTriggerState,
} from "@pkmer/extension-core";

export interface TagOptions {
    /** 候选标签，用于输入 `#` 时的补全；不传或为空时不弹出补全 */
    tags?: readonly string[];
}

/**
 * `#tag` 暖琥珀胶囊（附带 data-mention="tag" / data-id，兼容只读态标签筛选）
 */
function renderTags({ line, text, entries }: LineScanContext): void {
    if (!text.includes("#")) return;
    for (const m of text.matchAll(TAG_PATTERN)) {
        const mFrom = line.from + (m.index ?? 0);
        const mTo = mFrom + m[0].length;
        entries.push({
            from: mFrom,
            to: mTo,
            deco: Decoration.mark({
                class: "cm-md-tag",
                attributes: {
                    "data-mention": "tag",
                    "data-id": m[0].slice(1),
                },
            }),
        });
    }
}

/** 光标前正在输入的 `#tag`；仅行首或空白后触发，避免把标题 `##` 或颜色 `#fff` 误判 */
function matchTagTrigger({ view, head, textBefore }: OverlayTriggerMatchContext): OverlayTriggerState | null {
    const match = textBefore.match(TAG_TRIGGER_REGEX);
    if (!match) return null;
    const startInLine = textBefore.length - match[0].length;
    const prevChar = startInLine > 0 ? textBefore[startInLine - 1] : "";
    if (startInLine !== 0 && !/\s/.test(prevChar)) return null;
    return {
        kind: "tag",
        from: view.state.doc.lineAt(head).from + startInLine,
        to: head,
        query: match[1] || "",
    };
}

/**
 * `#tag`：正文里的标签渲染为胶囊；传入 `tags` 后输入 `#` 会弹出标签补全。
 */
export function tag(options: TagOptions = {}): EditorFeature {
    const tags = options.tags ?? [];

    const extension = [
        lineScanHandlers.of([renderTags]),
        EditorView.theme({
            ".cm-md-tag": {
                color: "hsl(var(--brand-ink, 36 90% 38%))",
                backgroundColor: "hsl(var(--brand, 38 96% 49%) / 0.12)",
                border: "1px solid hsl(var(--brand, 38 96% 49%) / 0.22)",
                borderRadius: "9999px",
                padding: "1px 7px",
                fontSize: "0.86em",
                fontWeight: "500",
                cursor: "pointer",
            },
        }),
    ];

    if (tags.length > 0) {
        extension.push(
            overlayTriggers.of([
                {
                    id: "tag",
                    order: 0,
                    match: matchTagTrigger,
                    items: ({ state, replaceTrigger }) => {
                        const q = state.query.replace(/'/g, "").toLowerCase();
                        const items: OverlayMenuItem[] = [];
                        for (const name of tags) {
                            if (q && !name.toLowerCase().includes(q)) continue;
                            items.push({
                                id: `tag-${name}`,
                                label: `#${name}`,
                                onSelect: () => replaceTrigger(`#${name} `),
                            });
                            if (items.length >= 24) break;
                        }
                        return items;
                    },
                },
            ]),
        );
    }

    return defineFeature("tag", { extension });
}

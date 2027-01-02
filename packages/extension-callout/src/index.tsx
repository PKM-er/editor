import { Decoration, EditorView } from "@codemirror/view";
import { Quote } from "lucide-react";
import {
    blockMatchers,
    contextMenuProviders,
    defineFeature,
    insertBlockSnippet,
    isEnglishLocale,
    slashCommands,
    toolbarItems,
    type BlockMatcher,
    type EditorFeature,
} from "@pkmer/extension-core";
import { calloutContextMenu } from "./context-menu";
import { OBSIDIAN_CALLOUT_SPECS } from "./callout-helper";
import {
    CalloutBlockEditorWidget,
    focusTypedCalloutTitle,
    parseMarkdownCallout,
    serializeMarkdownCallout,
} from "./callout-widget";

export { CalloutBlockEditorWidget, parseMarkdownCallout, serializeMarkdownCallout } from "./callout-widget";
export type { ParsedMarkdownCallout } from "./callout-widget";
export type { CalloutContextMenuPayload } from "./context-menu";
export { buildCalloutTypeMenuItems } from "./context-menu";
export * from "./callout-helper";

/** 嵌套 Callout 的最大层级；更深的层级按普通引用显示 */
export const MAX_CALLOUT_NEST_DEPTH = 3;

const CALLOUT_HEAD_RE = /^>\s*\[![^\]|]+(?:\|[^\]]+)?\][+-]?/i;

/** Obsidian 标准标注块 `> [!type] 标题` + 若干 `> ` 行，整块替换为嵌套子编辑器 */
const matchCallout: BlockMatcher = ({ state, depth, lineNo, line, trimmed, totalLines, readOnly }) => {
    if (!(depth < MAX_CALLOUT_NEST_DEPTH && CALLOUT_HEAD_RE.test(trimmed))) return null;
    let endLine = lineNo;
    while (endLine + 1 <= totalLines && /^>(?:\s|$)/.test(state.doc.line(endLine + 1).text.trim())) {
        endLine++;
    }
    const blockFrom = line.from;
    const blockTo = state.doc.line(endLine).to;
    const raw = state.doc.sliceString(blockFrom, blockTo);
    const parsed = parseMarkdownCallout(raw);
    if (!parsed) return null;
    return {
        endLine,
        decoration: Decoration.replace({
            widget: new CalloutBlockEditorWidget(parsed, raw, blockFrom, blockTo, depth, readOnly),
            block: true,
        }),
    };
};

export interface InsertCalloutOptions {
    type?: string;
    title?: string;
    foldState?: null | "+" | "-";
    content?: string;
}

/**
 * 插入标注块。有选区时把原始 Markdown 整段转为正文，逐行保留引用前缀和段落间的空行。
 */
export function insertCallout(view: EditorView, options: InsertCalloutOptions = {}): void {
    const { from, to, empty } = view.state.selection.main;
    const body = empty ? (options.content ?? "") : view.state.doc.sliceString(from, to);
    const raw = serializeMarkdownCallout({
        type: options.type || "note",
        metadata: "",
        fold: options.foldState ?? "",
        title: options.title ?? "",
        body,
    });
    const snippet = body ? raw : `${raw}\n> `;
    insertBlockSnippet(view, snippet, { replaceSelection: true, cursorOffset: snippet.length });
}

/**
 * 标注块（Callout）：Obsidian 13 种官方类型，标题与正文所见即所得（嵌套子编辑器），
 * 图标点击切换类型，可折叠；工具栏下拉与斜杠菜单可插入。
 */
export function callout(): EditorFeature {
    return defineFeature("callout", {
        extension: [
            blockMatchers.of([matchCallout]),
            focusTypedCalloutTitle,
            contextMenuProviders.of([
                { id: "builtin-callout-menu", scope: "callout", priority: 10, provider: calloutContextMenu },
            ]),
            toolbarItems.of([
                {
                    id: "callout",
                    order: 41,
                    group: 3,
                    render: ({ view, isEn, openId, setOpenId, buttonClassName }) => (
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setOpenId(openId === "callout" ? null : "callout")}
                                title={isEn ? "Callout" : "标注块"}
                                className={buttonClassName(openId === "callout")}
                            >
                                <Quote className="h-3.5 w-3.5" />
                            </button>
                            {openId === "callout" && (
                                <div className="absolute left-0 top-full z-30 mt-1 grid w-72 grid-cols-4 gap-1 rounded-lg border border-border bg-background p-2 shadow-xl">
                                    {OBSIDIAN_CALLOUT_SPECS.map((calloutType) => {
                                        const Icon = calloutType.icon;
                                        return (
                                            <button
                                                key={calloutType.canonical}
                                                type="button"
                                                onClick={() => {
                                                    insertCallout(view, {
                                                        type: calloutType.canonical,
                                                        title: calloutType.label,
                                                    });
                                                    setOpenId(null);
                                                }}
                                                className="flex flex-col items-center gap-1 rounded-md border border-transparent p-1.5 text-[10px] hover:border-border hover:bg-accent transition-colors"
                                            >
                                                <Icon
                                                    className="h-3.5 w-3.5"
                                                    style={{ color: `rgb(${calloutType.rgbVar})` }}
                                                />
                                                <span>{calloutType.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ),
                },
            ]),
            slashCommands.of([
                {
                    id: "callout",
                    order: 23,
                    label: { zh: "标注块", en: "Callout" },
                    hint: "[!note]",
                    keywords: "callout alert tip note 标注 提示",
                    icon: <Quote className="h-4 w-4" />,
                    run: (view) =>
                        insertCallout(view, { type: "note", title: isEnglishLocale() ? "Note" : "标注", content: "" }),
                },
            ]),
        ],
    });
}

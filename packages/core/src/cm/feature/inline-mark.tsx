import type { ComponentType } from "react";
import type { Extension } from "@codemirror/state";
import type { MarkdownConfig } from "@lezer/markdown";
import { Decoration, EditorView, keymap } from "@codemirror/view";
import { toggleInlineWrap, toggleInlineWrapForShortcut } from "../formatting-commands";
import { defineFeature, type EditorFeature } from "./feature";
import { formatStateContributors, selectionHasWrap } from "./format-state";
import {
    inlineNodeHandlers,
    snapNodes,
    type InlineDecoEntry,
    type InlineNodeContext,
    type InlineNodeHandler,
} from "./live-preview-facets";
import {
    bubbleItems,
    toolbarItems,
    type BilingualText,
    type BubbleItemContext,
    type ToolbarItemContext,
} from "./ui-facets";

export interface InlineMarkSpec {
    /** 功能 id，同时是格式激活态里的键名，例如 `bold` */
    readonly id: string;
    /** Lezer 节点名，例如 `StrongEmphasis`。没有语法树节点的标记（如 `<u>`）可省略 */
    readonly node?: string;
    /** 开标记，例如 `**` */
    readonly marker: string;
    /** 闭标记，默认与开标记相同 */
    readonly markerEnd?: string;
    /** 默认快捷键，例如 `Mod-b` */
    readonly key?: string;
    readonly label: BilingualText;
    readonly icon: ComponentType<{ className?: string }>;
    /** 在工具栏 / 气泡菜单里的排序 */
    readonly order: number;
    /** 在工具栏里的分组，相邻条目分组不同时会插入分隔线 */
    readonly group: number;
    /** 主题、语法高亮等样式扩展 */
    readonly style?: Extension;
    /** 需要并入 Markdown 解析器的语法扩展（例如新增一种行内标记） */
    readonly syntax?: MarkdownConfig | readonly MarkdownConfig[];
    /** 自定义语法树节点的渲染；默认隐藏首尾两个子节点（即开闭标记） */
    readonly renderNode?: InlineNodeHandler;
    /** 当前选区是否处于该格式，用于工具栏 / 气泡的激活态。默认判断选区是否被开闭标记包裹 */
    readonly isActive?: (view: EditorView) => boolean;
}

const BUBBLE_BUTTON = "flex h-7 w-7 items-center justify-center rounded transition-colors";

/** 默认渲染：隐藏首尾两个子节点，即开标记与闭标记 */
const hideDelimiterMarks = ({ node, entries }: InlineNodeContext): void => {
    const first = node.node.firstChild;
    const last = node.node.lastChild;
    if (!first || !last || last === first || last.from <= first.to) return;
    const hide = (from: number, to: number): InlineDecoEntry => ({ from, to, deco: Decoration.replace({}) });
    entries.push(hide(first.from, first.to), hide(last.from, last.to));
};

/**
 * 定义一个行内格式功能：一次完成它需要的全部注册——
 * 语法树节点渲染、边界吸附、格式激活态、快捷键、工具栏按钮与气泡菜单按钮。
 * 粗体、斜体、高亮这类"包裹标记"功能各自只需几十行。
 */
export function defineInlineMark(spec: InlineMarkSpec): EditorFeature {
    const { id, marker, markerEnd = marker } = spec;
    const toggle = (view: EditorView) => toggleInlineWrap(view, marker, markerEnd);
    const isActive = spec.isActive ?? ((view: EditorView) => selectionHasWrap(view, marker, markerEnd));
    const title = (isEn: boolean) => (isEn ? spec.label.en : spec.label.zh);

    const extension: Extension[] = [
        formatStateContributors.of([(view) => ({ [id]: isActive(view) })]),
        keymap.of(
            spec.key
                ? [
                      {
                          key: spec.key,
                          run: (view) => {
                              if (view.state.readOnly || !view.state.facet(EditorView.editable)) return false;
                              toggleInlineWrapForShortcut(view, marker, markerEnd);
                              return true;
                          },
                      },
                  ]
                : [],
        ),
        toolbarItems.of([
            {
                id,
                order: spec.order,
                group: spec.group,
                render: ({ view, isEn, fmt, buttonClassName }: ToolbarItemContext) => {
                    const Icon = spec.icon;
                    return (
                        <button
                            type="button"
                            onClick={() => toggle(view)}
                            title={title(isEn)}
                            className={buttonClassName(Boolean(fmt[id]))}
                        >
                            <Icon className="h-3.5 w-3.5" />
                        </button>
                    );
                },
            },
        ]),
        bubbleItems.of([
            {
                id,
                order: spec.order,
                render: ({ view, isEn, fmt }: BubbleItemContext) => {
                    const Icon = spec.icon;
                    const active = Boolean(fmt[id]);
                    return (
                        <button
                            type="button"
                            title={title(isEn)}
                            onClick={() => toggle(view)}
                            className={`${BUBBLE_BUTTON} ${
                                active
                                    ? "bg-brand/15 text-brand"
                                    : "text-foreground/80 hover:bg-accent hover:text-accent-foreground"
                            }`}
                        >
                            <Icon className="h-3.5 w-3.5" />
                        </button>
                    );
                },
            },
        ]),
    ];

    if (spec.node) {
        extension.push(
            inlineNodeHandlers.of([{ node: spec.node, handle: spec.renderNode ?? hideDelimiterMarks }]),
            snapNodes.of([{ node: spec.node }]),
        );
    }
    if (spec.style) extension.push(spec.style);

    return defineFeature(id, { extension, syntax: spec.syntax });
}

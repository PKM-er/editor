import { EditorView } from "@codemirror/view";
import { Facet } from "@codemirror/state";
import type { ReactNode } from "react";
import type { ActiveFormatState } from "./format-state";

/**
 * 界面贡献点。
 *
 * 工具栏、斜杠菜单、选区气泡这些外壳各自是一个独立的包，只负责布局、键盘导航和定位；
 * 具体有哪些按钮、哪些菜单项，由功能通过下面的 Facet 声明，外壳渲染时从编辑器状态里读取。
 */

/** 中英文文案 */
export interface BilingualText {
    zh: string;
    en: string;
}

/* -------------------------------------------------------------------------- */
/* 外壳插槽：工具栏、浮层菜单这类挂在编辑器外层 DOM 上的 React 组件            */
/* -------------------------------------------------------------------------- */

export interface ShellSlotRenderProps {
    readonly view: EditorView;
    /** 文档、选区或焦点每变化一次加一，用于驱动外壳刷新 */
    readonly updateTick: number;
}

export interface ShellSlot {
    readonly id: string;
    /** 挂在编辑器正文上方（工具栏）还是下方；默认下方 */
    readonly placement?: "top" | "bottom";
    readonly render: (props: ShellSlotRenderProps) => ReactNode;
}

export const shellSlots = Facet.define<readonly ShellSlot[], readonly ShellSlot[]>({
    combine: (slots) => slots.flat(),
});

/* -------------------------------------------------------------------------- */
/* 工具栏                                                                     */
/* -------------------------------------------------------------------------- */

export interface ToolbarItemContext {
    readonly view: EditorView;
    readonly isEn: boolean;
    /** 当前展开的下拉面板 id；同一时刻只展开一个，由工具栏统一管理 */
    readonly openId: string | null;
    readonly setOpenId: (id: string | null) => void;
    readonly fmt: ActiveFormatState;
    /** 工具栏按钮的统一外观 */
    readonly buttonClassName: (active?: boolean) => string;
}

export interface ToolbarMorePanelContext extends ToolbarItemContext {
    /** 关闭"更多"下拉 */
    readonly close: () => void;
}

export interface ToolbarItem {
    readonly id: string;
    /** 排序，小的在前 */
    readonly order: number;
    /** 分组；相邻条目的 group 不同时，工具栏会在它们之间插入分隔线 */
    readonly group: number;
    /** 直接渲染在工具栏上的条目（按钮或带下拉的按钮） */
    readonly render?: (ctx: ToolbarItemContext) => ReactNode;
    /**
     * 收进「更多」下拉的低频操作：有 `panel` 时点击后在下拉里展开面板（如表格生成器），
     * 否则直接执行 `run`。
     */
    readonly more?: {
        readonly label: BilingualText;
        readonly icon: ReactNode;
        readonly run?: (ctx: ToolbarItemContext) => void;
        readonly panel?: (ctx: ToolbarMorePanelContext) => ReactNode;
    };
}

export const toolbarItems = Facet.define<readonly ToolbarItem[], readonly ToolbarItem[]>({
    combine: (items) => items.flat().sort((a, b) => a.order - b.order),
});

/* -------------------------------------------------------------------------- */
/* 斜杠菜单 / `@` 菜单                                                        */
/* -------------------------------------------------------------------------- */

export interface SlashCommand {
    readonly id: string;
    readonly order: number;
    readonly label: BilingualText;
    readonly hint?: string;
    /** 搜索关键字（小写） */
    readonly keywords: string;
    readonly icon: ReactNode;
    readonly run: (view: EditorView) => void;
}

export const slashCommands = Facet.define<readonly SlashCommand[], readonly SlashCommand[]>({
    combine: (commands) => commands.flat().sort((a, b) => a.order - b.order),
});

export interface AtCommandContext {
    readonly view: EditorView;
    /** `@xxx` 触发词在文档中的范围 */
    readonly trigger: OverlayTriggerState;
    /** 用给定文本替换触发词并把光标移到其后 */
    readonly replaceTrigger: (text: string) => void;
    /** 关闭菜单并在光标离开触发位置前不再弹出 */
    readonly dismiss: () => void;
}

export interface AtCommand {
    readonly id: string;
    readonly order: number;
    readonly label: BilingualText;
    /** 提示文字，可随时间变化（如"今天日期"） */
    readonly hint?: string | (() => string);
    readonly keywords: string;
    readonly icon: ReactNode;
    readonly run: (ctx: AtCommandContext) => void;
}

export const atCommands = Facet.define<readonly AtCommand[], readonly AtCommand[]>({
    combine: (commands) => commands.flat().sort((a, b) => a.order - b.order),
});

/* -------------------------------------------------------------------------- */
/* 自定义文本触发器                                                           */
/* -------------------------------------------------------------------------- */

export interface OverlayMenuItem {
    readonly id: string;
    readonly label: string;
    readonly hint?: string;
    readonly icon?: ReactNode;
    readonly onSelect: () => void;
}

export interface OverlayTriggerState {
    /** 触发种类，便于调试与区分 */
    readonly kind: string;
    readonly from: number;
    readonly to: number;
    /** 触发词之后已输入的内容（小写） */
    readonly query: string;
}

export interface OverlayTriggerMatchContext {
    readonly view: EditorView;
    readonly head: number;
    readonly lineFrom: number;
    /** 当前行里光标之前的文本 */
    readonly textBefore: string;
}

export interface OverlayTriggerItemsContext {
    readonly view: EditorView;
    readonly state: OverlayTriggerState;
    /** 用给定文本替换触发词并把光标移到其后 */
    readonly replaceTrigger: (text: string) => void;
}

export interface OverlayTrigger {
    readonly id: string;
    /** 自定义触发器先于内置的 `/`、`@` 匹配；多个自定义触发器之间按 order 排序 */
    readonly order: number;
    /** 光标前的文本命中触发词时返回其范围，否则返回 null */
    readonly match: (ctx: OverlayTriggerMatchContext) => OverlayTriggerState | null;
    /** 候选项，需根据 query 自行过滤 */
    readonly items: (ctx: OverlayTriggerItemsContext) => readonly OverlayMenuItem[];
}

export const overlayTriggers = Facet.define<readonly OverlayTrigger[], readonly OverlayTrigger[]>({
    combine: (triggers) => triggers.flat().sort((a, b) => a.order - b.order),
});

/* -------------------------------------------------------------------------- */
/* 选区气泡菜单                                                               */
/* -------------------------------------------------------------------------- */

export interface BubbleItemContext {
    readonly view: EditorView;
    readonly isEn: boolean;
    /** 选中文本 */
    readonly text: string;
    readonly fmt: ActiveFormatState;
    /** 当前展开的子面板 id（链接表单、AI 菜单等）；同一时刻只展开一个 */
    readonly openId: string | null;
    readonly setOpenId: (id: string | null) => void;
}

export interface BubbleItem {
    readonly id: string;
    readonly order: number;
    /** 气泡按钮行里的一个条目 */
    readonly render: (ctx: BubbleItemContext) => ReactNode;
    /** 点击后出现在气泡按钮行下方的子面板，不需要时返回 null */
    readonly renderPanel?: (ctx: BubbleItemContext) => ReactNode | null;
}

export const bubbleItems = Facet.define<readonly BubbleItem[], readonly BubbleItem[]>({
    combine: (items) => items.flat().sort((a, b) => a.order - b.order),
});

/* -------------------------------------------------------------------------- */
/* 轻提示                                                                     */
/* -------------------------------------------------------------------------- */

/** 宿主通过 `<PkmerEditor onShowToast>` 提供；粘贴上传、语音等功能用它报告失败。 */
export const editorToast = Facet.define<(message: string, code: string) => void>();

export function showToast(view: EditorView, message: string, code = "error"): void {
    view.state.facet(editorToast)[0]?.(message, code);
}

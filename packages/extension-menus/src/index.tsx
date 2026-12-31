import "./styles.css";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { EditorView } from "@codemirror/view";
import { Type } from "lucide-react";
import {
    atCommands,
    bubbleItems,
    computeActiveFormatState,
    defineFeature,
    getEditorTranslations,
    isEnglishLocale,
    overlayTriggers,
    shellSlots,
    slashCommands,
    useOverlayPosition,
    type AtCommandContext,
    type BubbleItemContext,
    type EditorFeature,
    type OverlayMenuItem,
    type OverlayTriggerState,
    type SlashCommand,
} from "@pkmer/extension-core";

const SLASH_PATTERN = /(?:^|\s)\/([a-zA-Z0-9\u4e00-\u9fff-]*)$/;
const AT_PATTERN = /(?:^|\s)@([a-zA-Z0-9\u4e00-\u9fff-]*)$/;

/** 斜杠菜单自带的"正文"项：只吃掉触发词，不做任何转换 */
const TEXT_COMMAND: SlashCommand = {
    id: "text",
    order: 0,
    label: { zh: "正文", en: "Text" },
    keywords: "text paragraph 正文 段落",
    icon: <Type className="h-4 w-4" />,
    run: () => {},
};

interface TriggerMenu {
    state: OverlayTriggerState;
    items: readonly OverlayMenuItem[];
}

function tokenTrigger(textBefore: string, head: number, pattern: RegExp, kind: string): OverlayTriggerState | null {
    const match = textBefore.match(pattern);
    if (!match) return null;
    const tokenLen = 1 + (match[1]?.length || 0);
    return { kind, from: head - tokenLen, to: head, query: (match[1] || "").toLowerCase() };
}

function matchesQuery(query: string, label: string, keywords: string): boolean {
    return !query || label.toLowerCase().includes(query) || keywords.toLowerCase().includes(query);
}

function hintText(hint?: string | (() => string)): string | undefined {
    return typeof hint === "function" ? hint() : hint;
}

/**
 * 文本触发浮层：`#tag` 这类自定义触发器、`/` 斜杠菜单、`@` 菜单共用同一套键盘导航与定位。
 * 触发器与菜单项由各功能通过 Facet 贡献，这里只负责检测、过滤和渲染。
 */
const TriggerMenus: React.FC<{ view: EditorView; updateTick: number; slash: boolean; at: boolean }> = ({
    view,
    updateTick,
    slash,
    at,
}) => {
    const isEn = isEnglishLocale();
    const translations = getEditorTranslations();
    const [dismissedAt, setDismissedAt] = useState<number | null>(null);
    const [activeIdx, setActiveIdx] = useState(0);

    const editable = view.state.facet(EditorView.editable);
    const triggers = view.state.facet(overlayTriggers);
    const slashItems = view.state.facet(slashCommands);
    const atItems = view.state.facet(atCommands);

    const replaceTrigger = useCallback(
        (state: OverlayTriggerState, text: string, after?: () => void) => {
            view.dispatch({
                changes: { from: state.from, to: state.to, insert: text },
                selection: { anchor: state.from + text.length },
                scrollIntoView: true,
            });
            setDismissedAt(null);
            after?.();
            view.focus();
        },
        [view],
    );

    // 光标前是否有触发词，以及它对应的候选项
    const findTrigger = useCallback((): TriggerMenu | null => {
        const sel = view.state.selection.main;
        if (!sel.empty || view.composing) return null;
        const head = sel.head;
        const line = view.state.doc.lineAt(head);
        const textBefore = line.text.slice(0, head - line.from);

        for (const trigger of triggers) {
            const state = trigger.match({ view, head, lineFrom: line.from, textBefore });
            if (!state) continue;
            return {
                state,
                items: trigger.items({ view, state, replaceTrigger: (text) => replaceTrigger(state, text) }),
            };
        }

        if (slash) {
            const state = tokenTrigger(textBefore, head, SLASH_PATTERN, "slash");
            if (state) {
                const commands = [TEXT_COMMAND, ...slashItems].filter((command) =>
                    matchesQuery(state.query, isEn ? command.label.en : command.label.zh, command.keywords),
                );
                return {
                    state,
                    items: commands.map((command) => ({
                        id: command.id,
                        label: isEn ? command.label.en : command.label.zh,
                        hint: hintText(command.hint),
                        icon: command.icon,
                        onSelect: () => replaceTrigger(state, "", () => command.run(view)),
                    })),
                };
            }
        }

        if (at) {
            const state = tokenTrigger(textBefore, head, AT_PATTERN, "at");
            if (state) {
                const commands = atItems.filter((command) =>
                    matchesQuery(state.query, isEn ? command.label.en : command.label.zh, command.keywords),
                );
                return {
                    state,
                    items: commands.map((command) => {
                        const ctx: AtCommandContext = {
                            view,
                            trigger: state,
                            replaceTrigger: (text) => replaceTrigger(state, text),
                            dismiss: () => setDismissedAt(state.from),
                        };
                        return {
                            id: command.id,
                            label: isEn ? command.label.en : command.label.zh,
                            hint: hintText(command.hint),
                            icon: command.icon,
                            onSelect: () => command.run(ctx),
                        };
                    }),
                };
            }
        }

        return null;
    }, [view, triggers, slashItems, atItems, slash, at, isEn, replaceTrigger]);

    // 被 Esc 关掉后，在光标离开触发词之前不再弹出
    const menu = useMemo<TriggerMenu | null>(() => {
        if (!editable) return null;
        const found = findTrigger();
        if (!found || (dismissedAt !== null && found.state.from === dismissedAt)) return null;
        return found;
    }, [editable, findTrigger, updateTick, dismissedAt]);

    useEffect(() => {
        setActiveIdx(0);
    }, [menu?.state.kind, menu?.state.query]);

    // 离开触发起点后重置 dismiss 标记
    useEffect(() => {
        if (dismissedAt !== null && !findTrigger()) setDismissedAt(null);
    }, [findTrigger, updateTick, dismissedAt]);

    const items = useMemo(() => menu?.items ?? [], [menu]);

    // 捕获键盘上下、回车、Esc 控制触发浮层（严格守卫中文 IME isComposing）
    useEffect(() => {
        if (!menu || items.length === 0) return;

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.isComposing || e.keyCode === 229 || view.composing) return;
            if (e.key === "ArrowDown") {
                e.preventDefault();
                e.stopPropagation();
                setActiveIdx((prev) => (prev + 1) % items.length);
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                e.stopPropagation();
                setActiveIdx((prev) => (prev - 1 + items.length) % items.length);
            } else if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                e.stopPropagation();
                items[activeIdx]?.onSelect();
            } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setDismissedAt(menu.state.from);
            }
        };

        const dom = view.contentDOM;
        dom.addEventListener("keydown", onKeyDown, true);
        return () => dom.removeEventListener("keydown", onKeyDown, true);
    }, [menu, view, items, activeIdx]);

    const menuRef = useOverlayPosition(view, menu ? "cursor" : null, updateTick);

    if (!menu) return null;

    return createPortal(
        <div
            ref={menuRef}
            data-cm-overlay=""
            className="pkmer-editor-root max-h-72 w-60 overflow-y-auto rounded-lg border border-border bg-background p-1 text-foreground shadow-xl"
            style={{ position: "fixed", zIndex: 60, pointerEvents: "auto" }}
            onMouseDown={(e) => e.preventDefault()}
        >
            {items.length === 0 ? (
                <div className="px-3 py-2 text-xs text-muted-foreground">{translations.ui["no-results"]}</div>
            ) : (
                items.map((item, idx) => (
                    <button
                        key={item.id}
                        type="button"
                        className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${
                            idx === activeIdx ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
                        }`}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => item.onSelect()}
                    >
                        {item.icon && <span className="shrink-0 text-muted-foreground">{item.icon}</span>}
                        <span className="truncate flex-1">{item.label}</span>
                        {item.hint && (
                            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.hint}</span>
                        )}
                    </button>
                ))
            )}
        </div>,
        view.dom.ownerDocument.body,
    );
};

/**
 * 选区气泡菜单：按钮与子面板由各功能通过 `bubbleItems` 贡献。
 * 输入框获得焦点时气泡保持打开；同一时刻只展开一个子面板。
 */
const BubbleMenu: React.FC<{ view: EditorView; updateTick: number }> = ({ view, updateTick }) => {
    const isEn = isEnglishLocale();
    const [menuFocused, setMenuFocused] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);

    const editable = view.state.facet(EditorView.editable);
    const items = view.state.facet(bubbleItems);

    const bubbleState = useMemo(() => {
        if (!editable || items.length === 0) return null;
        if (!view.hasFocus && !menuFocused) return null;
        const sel = view.state.selection.main;
        if (sel.empty) return null;
        return {
            text: view.state.doc.sliceString(sel.from, sel.to),
            format: computeActiveFormatState(view),
        };
    }, [view, updateTick, editable, items, menuFocused]);

    useEffect(() => {
        if (!bubbleState) {
            setMenuFocused(false);
            setOpenId(null);
        }
    }, [Boolean(bubbleState)]);

    const menuRef = useOverlayPosition(view, bubbleState ? "selection" : null, updateTick);
    if (!bubbleState) return null;

    const ctx: BubbleItemContext = {
        view,
        isEn,
        text: bubbleState.text,
        fmt: bubbleState.format,
        openId,
        setOpenId,
    };

    return createPortal(
        <div
            ref={menuRef}
            data-cm-overlay=""
            data-cm-selection-toolbar=""
            className="pkmer-editor-root flex w-max max-w-[calc(100vw-16px)] flex-col items-start gap-1"
            style={{ position: "fixed", zIndex: 55, pointerEvents: "auto" }}
            onClick={(event) => event.stopPropagation()}
            onFocus={() => setMenuFocused(true)}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenuFocused(false);
            }}
            onMouseDown={(e) => {
                if ((e.target as HTMLElement).tagName === "INPUT") {
                    // 浏览器先让编辑器失焦，再让链接输入框获焦。
                    setMenuFocused(true);
                } else {
                    e.preventDefault();
                    if (menuFocused) view.focus();
                }
            }}
        >
            <div className="flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-border bg-background p-1 shadow-lg">
                {items.map((item) => (
                    <React.Fragment key={item.id}>{item.render(ctx)}</React.Fragment>
                ))}
            </div>
            {items.map((item) =>
                openId === item.id && item.renderPanel ? (
                    <React.Fragment key={`${item.id}-panel`}>{item.renderPanel(ctx)}</React.Fragment>
                ) : null,
            )}
        </div>,
        view.dom.ownerDocument.body,
    );
};

export interface SlashMenuOptions {
    /** 同时启用 `@` 菜单（时间、日期、AI 等由各功能贡献）。默认开启 */
    readonly at?: boolean;
}

/**
 * 斜杠菜单：输入 `/` 弹出各功能贡献的命令，并承载 `#tag` 这类自定义触发浮层。
 * 只读态不显示。
 */
export function slashMenu(options: SlashMenuOptions = {}): EditorFeature {
    return defineFeature("slash-menu", {
        extension: shellSlots.of([
            {
                id: "slash-menu",
                render: ({ view, updateTick }) => (
                    <TriggerMenus view={view} updateTick={updateTick} slash at={options.at !== false} />
                ),
            },
        ]),
    });
}

/** 选区气泡菜单：选中文本时浮出格式按钮。只读态不显示。 */
export function bubbleMenu(): EditorFeature {
    return defineFeature("bubble-menu", {
        extension: shellSlots.of([
            {
                id: "bubble-menu",
                render: ({ view, updateTick }) => <BubbleMenu view={view} updateTick={updateTick} />,
            },
        ]),
    });
}

/** 斜杠菜单 + `@` 菜单 + 选区气泡，一次装齐 */
export function menus(options: SlashMenuOptions = {}): EditorFeature {
    return defineFeature("menus", { extension: [slashMenu(options), bubbleMenu()] });
}

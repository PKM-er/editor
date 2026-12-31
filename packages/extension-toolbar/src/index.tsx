import "./styles.css";
import React, { useEffect, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import { Ellipsis, Redo2, Undo2 } from "lucide-react";
import {
    cn,
    computeActiveFormatState,
    defineFeature,
    isEnglishLocale,
    runRedo,
    runUndo,
    shellSlots,
    toolbarItems,
    type EditorFeature,
    type ToolbarItemContext,
} from "@pkmer/extension-core";

const BUTTON_BASE =
    "inline-flex h-6 min-w-6 items-center justify-center rounded px-1 text-foreground/55 transition-colors hover:bg-accent hover:text-foreground disabled:opacity-35";

function buttonClassName(active = false): string {
    return cn(BUTTON_BASE, active && "bg-brand/15 text-brand");
}

const HISTORY_ITEMS = [
    {
        id: "undo",
        order: 0,
        group: 0,
        render: ({ view, isEn }: ToolbarItemContext) => (
            <button
                type="button"
                onClick={() => runUndo(view)}
                title={isEn ? "Undo" : "撤销"}
                className={buttonClassName()}
            >
                <Undo2 className="h-3.5 w-3.5" />
            </button>
        ),
    },
    {
        id: "redo",
        order: 1,
        group: 0,
        render: ({ view, isEn }: ToolbarItemContext) => (
            <button
                type="button"
                onClick={() => runRedo(view)}
                title={isEn ? "Redo" : "重做"}
                className={buttonClassName()}
            >
                <Redo2 className="h-3.5 w-3.5" />
            </button>
        ),
    },
];

const MORE_OPEN = "more";
const morePanelId = (id: string) => `${MORE_OPEN}:${id}`;

/**
 * 工具栏外壳：撤销 / 重做 + 各功能贡献的按钮。
 * 相邻条目分组不同时插入分隔线；带 `more` 的条目统一收进右端的「更多」下拉。
 */
const ToolbarShell: React.FC<{ view: EditorView; updateTick: number }> = ({ view, updateTick }) => {
    const isEn = isEnglishLocale();
    const barRef = useRef<HTMLDivElement>(null);
    const [openId, setOpenId] = useState<string | null>(null);

    const editable = view.state.facet(EditorView.editable);
    const inlineItems = view.state.facet(toolbarItems).filter((item) => item.render);
    const moreItems = view.state.facet(toolbarItems).filter((item) => item.more);
    const fmt = computeActiveFormatState(view);
    // 确保 updateTick 触发刷新激活态
    void updateTick;

    // 点击外部或 Escape 收起下拉面板（桌面点击 + 移动端触摸通用）
    useEffect(() => {
        if (!openId) return;
        const onPointerDown = (e: PointerEvent) => {
            if (barRef.current && !barRef.current.contains(e.target as Node)) {
                setOpenId(null);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpenId(null);
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [openId]);

    if (!editable) return null;

    const ctx: ToolbarItemContext = { view, isEn, openId, setOpenId, fmt, buttonClassName };
    const panelItem = openId?.startsWith(`${MORE_OPEN}:`)
        ? moreItems.find((item) => morePanelId(item.id) === openId)
        : undefined;

    return (
        <div
            ref={barRef}
            data-panel-open={openId ? "" : undefined}
            className="toolbar relative flex items-center justify-between gap-1 border-b border-hairline px-3 py-1.5 select-none"
            onMouseDown={(e) => {
                if ((e.target as HTMLElement).tagName !== "INPUT") {
                    e.preventDefault();
                }
            }}
        >
            <div className="flex flex-wrap items-center gap-0.5 min-w-0">
                {inlineItems.map((item, index) => (
                    <React.Fragment key={item.id}>
                        {index > 0 && item.group !== inlineItems[index - 1].group && (
                            <span className="mx-0.5 h-4 w-px bg-border/80" />
                        )}
                        {item.render?.(ctx)}
                    </React.Fragment>
                ))}

                {moreItems.length > 0 && (
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => setOpenId(openId ? null : MORE_OPEN)}
                            title={isEn ? "More formats" : "更多格式"}
                            aria-haspopup="menu"
                            aria-expanded={openId !== null}
                            className={buttonClassName(openId !== null)}
                        >
                            <Ellipsis className="h-3.5 w-3.5" />
                        </button>
                        {openId === MORE_OPEN && (
                            <div
                                role="menu"
                                className="absolute right-0 top-full z-30 mt-1 flex w-40 flex-col rounded-lg border border-border bg-background p-1 shadow-lg"
                            >
                                {moreItems.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            if (item.more?.panel) {
                                                setOpenId(morePanelId(item.id));
                                            } else {
                                                item.more?.run?.(ctx);
                                                setOpenId(null);
                                            }
                                        }}
                                        className="flex h-7 items-center gap-2 rounded-md px-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
                                    >
                                        <span className="shrink-0 text-muted-foreground">{item.more?.icon}</span>
                                        <span className="truncate">
                                            {isEn ? item.more?.label.en : item.more?.label.zh}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {panelItem?.more?.panel && (
                            <div className="absolute right-0 top-full z-30 mt-1 rounded-lg border border-border bg-background p-3 shadow-xl">
                                {panelItem.more.panel({ ...ctx, close: () => setOpenId(null) })}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

/**
 * 格式工具栏。只渲染各功能通过 `toolbarItems` 贡献的条目，自身只带撤销 / 重做。
 * 只读态不显示。
 */
export function toolbar(): EditorFeature {
    return defineFeature("toolbar", {
        extension: [
            toolbarItems.of(HISTORY_ITEMS),
            shellSlots.of([
                {
                    id: "toolbar",
                    placement: "top",
                    render: ({ view, updateTick }) => <ToolbarShell view={view} updateTick={updateTick} />,
                },
            ]),
        ],
    });
}

import { Decoration, EditorView, WidgetType, keymap } from "@codemirror/view";
import { ChevronDown, IndentDecrease, IndentIncrease, List, ListOrdered } from "lucide-react";
import {
    cn,
    continueLineOnEnter,
    defineFeature,
    formatStateContributors,
    hangingIndentLine,
    indentSelectedLines,
    lineScanHandlers,
    shiftBlockLevel,
    slashCommands,
    toolbarItems,
    unwrapLinePrefixOnBackspace,
    type EditorFeature,
    type LineScanContext,
} from "@pkmer/extension-core";

// 任务行 `- [ ] ` 由任务列表功能负责，这里一律避让
const TASK_LINE = /^(\s*)([-*+]\s+)\[[ xX]\]/;
const BULLET_LINE = /^(\s*[-*+]\s+)(.*)$/;
const ORDERED_LINE = /^(\s*)(\d+)(\.\s+)(.*)$/;

class BulletDotWidget extends WidgetType {
    eq(): boolean {
        return true;
    }
    toDOM(): HTMLElement {
        const span = document.createElement("span");
        span.className = "cm-md-bullet-dot";
        span.textContent = "•";
        return span;
    }
}

/** 普通无序列表 `- item`：圆点全程替换为琥珀色圆点；折行后与正文悬挂对齐 */
function renderBullet({ line, text, isQuoteLine, entries }: LineScanContext): void {
    if (isQuoteLine || TASK_LINE.test(text)) return;
    const m = text.match(/^(\s*)([-*+])(\s+)/);
    if (!m) return;
    const markFrom = line.from + m[1].length;
    const markTo = markFrom + m[2].length + m[3].length;
    entries.push({ from: markFrom, to: markTo, deco: Decoration.replace({ widget: new BulletDotWidget() }) });
    entries.push({ from: line.from, to: line.from, deco: hangingIndentLine(markTo - line.from) });
}

/** 有序列表 `1. item`：序号保留为文本，只做折行后的悬挂对齐 */
function renderOrdered({ line, text, isQuoteLine, entries }: LineScanContext): void {
    if (isQuoteLine) return;
    const m = text.match(/^\s*\d+\.\s+/);
    if (!m) return;
    entries.push({ from: line.from, to: line.from, deco: hangingIndentLine(m[0].length) });
}

/**
 * 把选区各行设为无序或有序列表；已是该种列表则取消。
 * 任务行会转换为目标列表，其它种类的列表前缀也会被替换。
 */
export function toggleList(view: EditorView, kind: "bullet" | "ordered"): void {
    const { from, to } = view.state.selection.main;
    const startLine = view.state.doc.lineAt(from).number;
    const endLine = view.state.doc.lineAt(to).number;

    const changes: Array<{ from: number; to: number; insert: string }> = [];
    let orderIdx = 1;

    for (let l = startLine; l <= endLine; l++) {
        const line = view.state.doc.line(l);
        const taskM = line.text.match(/^(\s*)[-*+]\s+\[[ xX]\]\s+/);
        const bulletM = line.text.match(/^(\s*)[-*+]\s+/);
        const orderedM = line.text.match(/^(\s*)\d+\.\s+/);

        if (kind === "bullet") {
            if (bulletM && !taskM) {
                changes.push({ from: line.from + bulletM[1].length, to: line.from + bulletM[0].length, insert: "" });
            } else if (taskM) {
                changes.push({ from: line.from + taskM[1].length, to: line.from + taskM[0].length, insert: "- " });
            } else if (orderedM) {
                changes.push({
                    from: line.from + orderedM[1].length,
                    to: line.from + orderedM[0].length,
                    insert: "- ",
                });
            } else {
                const indent = line.text.match(/^\s*/)?.[0] ?? "";
                changes.push({ from: line.from + indent.length, to: line.from + indent.length, insert: "- " });
            }
        } else {
            if (orderedM) {
                changes.push({ from: line.from + orderedM[1].length, to: line.from + orderedM[0].length, insert: "" });
            } else if (taskM) {
                changes.push({
                    from: line.from + taskM[1].length,
                    to: line.from + taskM[0].length,
                    insert: `${orderIdx++}. `,
                });
            } else if (bulletM) {
                changes.push({
                    from: line.from + bulletM[1].length,
                    to: line.from + bulletM[0].length,
                    insert: `${orderIdx++}. `,
                });
            } else {
                const indent = line.text.match(/^\s*/)?.[0] ?? "";
                changes.push({
                    from: line.from + indent.length,
                    to: line.from + indent.length,
                    insert: `${orderIdx++}. `,
                });
            }
        }
    }

    if (changes.length > 0) {
        view.dispatch({ changes });
    }
    view.focus();
}

/**
 * 无序 / 有序列表：圆点所见即所得、回车自动续行（空项再回车退出）、行首退格解包、
 * Tab / Shift-Tab 缩进与减少缩进（任务行与引用里的列表同样生效）、缩进按钮。
 */
export function list(): EditorFeature {
    return defineFeature("list", {
        extension: [
            lineScanHandlers.of([renderBullet, renderOrdered]),
            EditorView.theme({
                ".cm-md-bullet-dot": {
                    display: "inline-block",
                    color: "hsl(var(--brand, 38 96% 49%))",
                    fontWeight: "700",
                    marginRight: "6px",
                    userSelect: "none",
                },
            }),
            formatStateContributors.of([
                (view) => {
                    const text = view.state.doc.lineAt(view.state.selection.main.from).text;
                    if (TASK_LINE.test(text)) return {};
                    if (/^\s*[-*+]\s+/.test(text)) return { listKind: "bullet" };
                    if (/^\s*\d+\.\s+/.test(text)) return { listKind: "ordered" };
                    return {};
                },
            ]),
            keymap.of([
                {
                    key: "Enter",
                    run: (view) =>
                        // 无序续行
                        continueLineOnEnter(
                            view,
                            (text) => (TASK_LINE.test(text) ? null : text.match(BULLET_LINE)),
                            (m) => (m[2].trim() ? m[1] : null),
                        ) ||
                        // 有序续行：序号加一
                        continueLineOnEnter(
                            view,
                            (text) => text.match(ORDERED_LINE),
                            (m) => (m[4].trim() ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : null),
                        ),
                },
                {
                    key: "Backspace",
                    run: (view) =>
                        unwrapLinePrefixOnBackspace(view, (text) =>
                            TASK_LINE.test(text) ? null : text.match(/^(\s*[-*+]\s+)/),
                        ) || unwrapLinePrefixOnBackspace(view, (text) => text.match(/^(\s*\d+\.\s+)/)),
                },
                {
                    key: "Tab",
                    run: (view) => shiftBlockLevel(view, (prefix) => prefix.listMarker !== null, 1),
                    shift: (view) => shiftBlockLevel(view, (prefix) => prefix.listMarker !== null, -1),
                },
            ]),
            toolbarItems.of([
                {
                    id: "list",
                    order: 31,
                    group: 2,
                    render: ({ view, isEn, fmt, openId, setOpenId, buttonClassName }) => (
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setOpenId(openId === "list" ? null : "list")}
                                title={isEn ? "Lists" : "列表"}
                                className={buttonClassName(openId === "list" || Boolean(fmt.listKind))}
                            >
                                <List className="h-3.5 w-3.5" />
                                <ChevronDown className="h-3 w-3 ml-0.5" />
                            </button>
                            {openId === "list" && (
                                <div className="absolute left-0 top-full z-30 mt-1 flex items-center gap-0.5 rounded-lg border border-border bg-background p-1 shadow-lg">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            toggleList(view, "bullet");
                                            setOpenId(null);
                                        }}
                                        className={buttonClassName(fmt.listKind === "bullet")}
                                        title={isEn ? "Bullet List" : "无序列表"}
                                    >
                                        <List className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            toggleList(view, "ordered");
                                            setOpenId(null);
                                        }}
                                        className={buttonClassName(fmt.listKind === "ordered")}
                                        title={isEn ? "Ordered List" : "有序列表"}
                                    >
                                        <ListOrdered className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    ),
                },
                {
                    id: "indent-increase",
                    order: 32,
                    group: 2,
                    render: ({ view, isEn, buttonClassName }) => (
                        <button
                            type="button"
                            onClick={() => indentSelectedLines(view, true)}
                            title={isEn ? "Increase indent" : "增加缩进"}
                            className={cn(buttonClassName(), "sm:hidden")}
                        >
                            <IndentIncrease className="h-3.5 w-3.5" />
                        </button>
                    ),
                },
                {
                    id: "indent-decrease",
                    order: 33,
                    group: 2,
                    render: ({ view, isEn, buttonClassName }) => (
                        <button
                            type="button"
                            onClick={() => indentSelectedLines(view, false)}
                            title={isEn ? "Decrease indent" : "减少缩进"}
                            className={cn(buttonClassName(), "sm:hidden")}
                        >
                            <IndentDecrease className="h-3.5 w-3.5" />
                        </button>
                    ),
                },
            ]),
            slashCommands.of([
                {
                    id: "bullet",
                    order: 20,
                    label: { zh: "无序列表", en: "Bullet List" },
                    hint: "-",
                    keywords: "bullet ul list 无序 列表",
                    icon: <List className="h-4 w-4" />,
                    run: (view) => toggleList(view, "bullet"),
                },
                {
                    id: "ordered",
                    order: 21,
                    label: { zh: "有序列表", en: "Ordered List" },
                    hint: "1.",
                    keywords: "ordered ol list 有序 列表",
                    icon: <ListOrdered className="h-4 w-4" />,
                    run: (view) => toggleList(view, "ordered"),
                },
            ]),
        ],
    });
}

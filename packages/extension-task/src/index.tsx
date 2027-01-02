import { Decoration, EditorView, ViewPlugin, WidgetType, keymap } from "@codemirror/view";
import { ListChecks } from "lucide-react";
import {
    continueLineOnEnter,
    defineFeature,
    formatStateContributors,
    hangingIndentLine,
    lineScanHandlers,
    shiftBlockLevel,
    slashCommands,
    toolbarItems,
    unwrapLinePrefixOnBackspace,
    type EditorFeature,
    type LineScanContext,
} from "@pkmer/extension-core";

export interface TaskOptions {
    /** 待办勾选后触发（只读态也能直接勾选） */
    onToggle?: () => void;
    /** 勾选回调的防抖毫秒数，默认 0（每次勾选立即回调）。编辑器销毁时尚未触发的回调会补发一次 */
    toggleDebounceDelay?: number;
}

const TASK_LINE = /^(\s*)([-*+]\s+)(\[[ xX]\])(\s+)(.*)$/;
const TASK_PREFIX = /^(\s*[-*+]\s+\[[ xX]\]\s+)/;
const TASK_MARKER = /^[-*+]\s+\[[ xX]\]\s+/;

class TaskCheckboxWidget extends WidgetType {
    constructor(
        readonly checked: boolean,
        readonly markFrom: number,
        readonly markTo: number,
        private readonly notify: () => void,
    ) {
        super();
    }

    eq(other: TaskCheckboxWidget): boolean {
        return (
            other.checked === this.checked &&
            other.markFrom === this.markFrom &&
            other.markTo === this.markTo &&
            other.notify === this.notify
        );
    }

    toDOM(view: EditorView): HTMLElement {
        const span = document.createElement("span");
        span.className = "cm-md-task-checkbox";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = this.checked;
        input.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const nextChar = this.checked ? " " : "x";
            if (this.markFrom >= 0 && this.markTo <= view.state.doc.length) {
                view.dispatch({
                    changes: { from: this.markFrom, to: this.markTo, insert: `[${nextChar}]` },
                });
                this.notify();
            }
        });
        span.appendChild(input);
        return span;
    }

    ignoreEvent(): boolean {
        return true;
    }
}

/** 勾选回调的防抖：延迟期间只通知一次，销毁前把没来得及通知的补上 */
function createToggleNotifier(onToggle: (() => void) | undefined, delay: number | undefined) {
    let timer: number | null = null;
    let pending = false;
    return {
        notify(): void {
            if (!onToggle) return;
            if (!delay || delay <= 0) {
                onToggle();
                return;
            }
            pending = true;
            if (timer !== null) window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                timer = null;
                pending = false;
                onToggle();
            }, delay);
        },
        flush(): void {
            if (timer !== null) {
                window.clearTimeout(timer);
                timer = null;
            }
            if (pending) {
                pending = false;
                onToggle?.();
            }
        },
    };
}

/**
 * 待办复选框 `- [ ] ` / `- [x] `：全程所见即所得，不因光标靠近行首跳回源码；
 * 已完成项的正文加删除线；折行后与正文悬挂对齐。引用行里的待办不处理。
 */
function renderTask({ line, text, isQuoteLine, entries, notify }: LineScanContext & { notify: () => void }): void {
    if (isQuoteLine) return;
    const m = text.match(TASK_LINE);
    if (!m) return;

    const checked = m[3][1] === "x" || m[3][1] === "X";
    const replaceFrom = line.from + m[1].length;
    const markFrom = replaceFrom + m[2].length;
    const markTo = markFrom + m[3].length;
    const replaceTo = markTo + m[4].length;

    entries.push({
        from: replaceFrom,
        to: replaceTo,
        deco: Decoration.replace({ widget: new TaskCheckboxWidget(checked, markFrom, markTo, notify) }),
    });
    entries.push({ from: line.from, to: line.from, deco: hangingIndentLine(replaceTo - line.from) });
    if (checked && replaceTo < line.to) {
        entries.push({ from: replaceTo, to: line.to, deco: Decoration.mark({ class: "cm-md-task-done" }) });
    }
}

/** 把选区各行设为任务列表；已是任务则取消，其它列表前缀会被替换 */
export function toggleTaskList(view: EditorView): void {
    const { from, to } = view.state.selection.main;
    const startLine = view.state.doc.lineAt(from).number;
    const endLine = view.state.doc.lineAt(to).number;
    const changes: Array<{ from: number; to: number; insert: string }> = [];

    for (let l = startLine; l <= endLine; l++) {
        const line = view.state.doc.line(l);
        const taskM = line.text.match(/^(\s*)[-*+]\s+\[[ xX]\]\s+/);
        const listM = line.text.match(/^(\s*)(?:[-*+]|\d+\.)\s+/);
        if (taskM) {
            changes.push({ from: line.from + taskM[1].length, to: line.from + taskM[0].length, insert: "" });
        } else if (listM) {
            changes.push({ from: line.from + listM[1].length, to: line.from + listM[0].length, insert: "- [ ] " });
        } else {
            const indent = line.text.match(/^\s*/)?.[0] ?? "";
            changes.push({ from: line.from + indent.length, to: line.from + indent.length, insert: "- [ ] " });
        }
    }

    if (changes.length > 0) view.dispatch({ changes });
    view.focus();
}

/**
 * 任务列表：复选框所见即所得、回车续行（空项再回车退出）、行首退格取消任务、斜杠菜单与工具栏按钮。
 */
export function task(options: TaskOptions = {}): EditorFeature {
    const notifier = createToggleNotifier(options.onToggle, options.toggleDebounceDelay);

    return defineFeature("task", {
        extension: [
            lineScanHandlers.of([(ctx: LineScanContext) => renderTask({ ...ctx, notify: notifier.notify })]),
            EditorView.theme({
                ".cm-md-task-checkbox": {
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    verticalAlign: "middle",
                    marginRight: "6px",
                    cursor: "pointer",
                },
                ".cm-md-task-checkbox input": {
                    width: "15px",
                    height: "15px",
                    accentColor: "hsl(var(--brand, 38 96% 49%))",
                    cursor: "pointer",
                    borderRadius: "3px",
                },
                ".cm-md-task-done": {
                    textDecoration: "line-through",
                    opacity: "0.6",
                },
            }),
            formatStateContributors.of([
                (view) => {
                    const text = view.state.doc.lineAt(view.state.selection.main.from).text;
                    return { listKind: TASK_LINE.test(text) ? "task" : null };
                },
            ]),
            keymap.of([
                {
                    key: "Enter",
                    run: (view) =>
                        continueLineOnEnter(
                            view,
                            (text) => text.match(TASK_LINE),
                            // 新任务默认未完成；空项再回车退出
                            (m) => (m[5].trim() ? `${m[1]}${m[2]}[ ] ` : null),
                        ),
                },
                {
                    key: "Backspace",
                    run: (view) => unwrapLinePrefixOnBackspace(view, (text) => text.match(TASK_PREFIX)),
                },
                {
                    key: "Tab",
                    run: (view) => shiftBlockLevel(view, (prefix) => TASK_MARKER.test(prefix.listMarker ?? ""), 1),
                    shift: (view) =>
                        shiftBlockLevel(view, (prefix) => TASK_MARKER.test(prefix.listMarker ?? ""), -1),
                },
            ]),
            toolbarItems.of([
                {
                    id: "task",
                    order: 34,
                    group: 2,
                    render: ({ view, isEn, fmt, buttonClassName }) => (
                        <button
                            type="button"
                            onClick={() => toggleTaskList(view)}
                            title={isEn ? "Task List" : "任务列表"}
                            className={buttonClassName(fmt.listKind === "task")}
                        >
                            <ListChecks className="h-3.5 w-3.5" />
                        </button>
                    ),
                },
            ]),
            slashCommands.of([
                {
                    id: "task",
                    order: 19,
                    label: { zh: "任务列表", en: "Task List" },
                    hint: "[ ]",
                    keywords: "task todo checkbox 任务 待办",
                    icon: <ListChecks className="h-4 w-4" />,
                    run: (view) => toggleTaskList(view),
                },
            ]),
            // 编辑器销毁前补发防抖中的勾选回调
            ViewPlugin.fromClass(
                class {
                    destroy() {
                        notifier.flush();
                    }
                },
            ),
        ],
    });
}

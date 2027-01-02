import { EditorState } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorView, keymap, placeholder as cmPlaceholder, WidgetType } from "@codemirror/view";
import {
    codeIndentKeymap,
    createLivePreviewExtension,
    exitBlockToEditor,
    inheritedFeatureExtensions,
    InternalBlockSync,
    isEnglishLocale,
    resolveLiveBlockRange,
    showEditorContextMenu,
    pkmerCmTheme,
    pkmerSyntaxHighlighting,
} from "@pkmer/extension-core";
import { inlineMarkdownToHTML } from "@pkmer/extension-md-to-html";
import {
    CALLOUT_FOLD_CHEVRON_SVG,
    formatDefaultCalloutTitle,
    OBSIDIAN_CALLOUT_SPECS,
    renderCalloutIconSvg,
    resolveCalloutSpec,
} from "./callout-helper";
import type { CalloutContextMenuPayload } from "./context-menu";

export interface ParsedMarkdownCallout {
    /** 保留用户原始书写类型（如 tip / summary / caution / custom），绝不无故篡改本地同步源码 */
    type: string;
    metadata: string;
    /** "" 不可折叠 | "+" 可折叠默认展开 | "-" 可折叠默认折叠 */
    fold: "" | "+" | "-";
    title: string;
    body: string;
}

const CALLOUT_HEADER_RE = /^>\s*\[!([^\]|]+?)(?:\|([^\]]+))?\]([+-])?(?:\s+(.*))?$/i;

export function parseMarkdownCallout(raw: string): ParsedMarkdownCallout | null {
    const lines = raw.split(/\r?\n/);
    if (lines.length === 0) return null;
    const headerMatch = lines[0].trim().match(CALLOUT_HEADER_RE);
    if (!headerMatch) return null;

    const type = (headerMatch[1] || "note").trim().toLowerCase();
    const metadata = (headerMatch[2] || "").trim();
    const fold = (headerMatch[3] || "") as "" | "+" | "-";
    const title = (headerMatch[4] || "").trim();

    const bodyLines = lines.slice(1).map((line) => line.replace(/^\s*>\s?/, ""));
    return {
        type,
        metadata,
        fold,
        title,
        body: bodyLines.join("\n"),
    };
}

export function serializeMarkdownCallout(data: ParsedMarkdownCallout): string {
    const metaPart = data.metadata ? `|${data.metadata}` : "";
    const titlePart = data.title.trim() ? ` ${data.title.trim()}` : "";
    const header = `> [!${data.type}${metaPart}]${data.fold}${titlePart}`;

    if (data.body.length === 0) return header;

    const bodyLines = data.body
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => (line.length > 0 ? `> ${line}` : ">"));

    return `${header}\n${bodyLines.join("\n")}`;
}

interface CalloutWidgetInternalState {
    from: number;
    to: number;
    raw: string;
    data: ParsedMarkdownCallout;
    collapsed: boolean;
    focused: boolean;
    rootEl: HTMLElement;
    iconBtn: HTMLButtonElement | null;
    syncTitle: (data: ParsedMarkdownCallout) => void;
    beginTitleEditing: () => void;
    foldBtn: HTMLButtonElement;
    bodyWrap: HTMLElement;
    childView: EditorView;
    syncTimer: number | null;
    closePicker: () => void;
}

const activeCalloutWidgets = new WeakMap<HTMLElement, CalloutWidgetInternalState>();

/** Move the caret from the replaced Markdown into the title of a newly typed Callout. */
export const focusTypedCalloutTitle = EditorView.updateListener.of(
    ({ view, state, docChanged, transactions, changes }) => {
        if (!docChanged || !view.hasFocus || view.composing || state.readOnly || !state.facet(EditorView.editable))
            return;
        const { main, ranges } = state.selection;
        if (ranges.length !== 1 || !main.empty) return;
        const line = state.doc.lineAt(main.head);
        if (main.head !== line.to || !line.text.endsWith("]")) return;
        if (!transactions.some((tr) => tr.docChanged && tr.isUserEvent("input.type"))) return;

        let typedClosingBracket = false;
        changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
            if (fromB <= line.to - 1 && toB === line.to) typedClosingBracket = true;
        });
        if (!typedClosingBracket) return;

        // The listener runs after CodeMirror draws the replacement. Look up the exact block
        // at the header start, not just the first callout with the same title or type.
        const { node, offset } = view.domAtPos(line.from);
        const root = node.childNodes.item(offset);
        if (!(root instanceof HTMLElement)) return;
        const widget = activeCalloutWidgets.get(root);
        if (widget?.from === line.from && !widget.data.title) widget.beginTitleEditing();
    },
);

/**
 * Obsidian 原生标准 Callout 所见即所得块内编辑器（CM6 Block Widget + 嵌套子 CM6 Live Preview）：
 * - 100% 对齐 Obsidian 官方 13 种标准类型、亮/暗 RGB 柔和圆角色块、Lucide 图标与右侧 chevron 折叠箭；
 * - 图标点击弹出 13 类型图标网格一键切换 `[!type]`，保留别名/metadata 同步保真；
 * - 标题平时渲染行内 Markdown，聚焦时用原始 Markdown 直编；
 * - 正文区挂载极轻嵌套子 CM6 Live Preview 实例：支持在 Callout 内所见即所得直接编辑粗体/斜体/高亮/行内代码/列表/待办/行内公式悬浮预览/表格/子 Callout，全程零 `> ` 噪音；
 * - 写回父文档带 `InternalBlockSync` 注解，`updateDOM()` 原位复用 DOM 与子 `EditorView`，中文 IME 与光标 100% 零失焦。
 */
export class CalloutBlockEditorWidget extends WidgetType {
    constructor(
        readonly parsed: ParsedMarkdownCallout,
        readonly raw: string,
        readonly from: number,
        readonly to: number,
        readonly depth: number = 0,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: CalloutBlockEditorWidget): boolean {
        return (
            other.raw === this.raw &&
            other.from === this.from &&
            other.to === this.to &&
            other.depth === this.depth &&
            other.readOnly === this.readOnly
        );
    }

    private commit(view: EditorView, root: HTMLElement, state: CalloutWidgetInternalState) {
        const nextRaw = serializeMarkdownCallout(state.data);
        if (nextRaw === state.raw) return;

        const range = resolveLiveBlockRange(view, root, state.raw, state.from, state.to);
        if (!range) return;

        state.raw = nextRaw;
        state.from = range.from;
        state.to = range.from + nextRaw.length;

        view.dispatch({
            changes: { from: range.from, to: range.to, insert: nextRaw },
            annotations: InternalBlockSync.of("callout"),
        });
    }

    private syncRootMetadata(root: HTMLElement, data: ParsedMarkdownCallout, collapsed: boolean) {
        const spec = resolveCalloutSpec(data.type);
        root.dataset.callout = "";
        root.dataset.calloutType = data.type;
        root.dataset.calloutCanonical = spec.canonical;
        if (data.metadata) {
            root.dataset.calloutMetadata = data.metadata;
        } else {
            delete root.dataset.calloutMetadata;
        }
        const isFoldable = data.fold === "+" || data.fold === "-";
        if (isFoldable) {
            root.dataset.calloutFold = collapsed ? "collapsed" : "expanded";
        } else {
            delete root.dataset.calloutFold;
        }
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();
        const hideIcon = this.parsed.metadata.split("|").some((m) => m.trim().toLowerCase() === "icon");
        const initialCollapsed = this.parsed.fold === "-";

        const root = document.createElement("div");
        root.className = "pkmer-callout pkmer-cm-callout-block group/callout relative";
        if (this.readOnly) {
            root.dataset.readonly = "true";
        }
        this.syncRootMetadata(root, this.parsed, initialCollapsed);

        // 顶栏（严格对齐 Obsidian 顺序：图标 → 彩色粗体标题 → 右侧 chevron 折叠箭）
        const titleRow = document.createElement("div");
        titleRow.className = "pkmer-callout-title";

        let pickerEl: HTMLDivElement | null = null;
        let docDownListener: ((ev: PointerEvent) => void) | null = null;

        const closePicker = () => {
            if (pickerEl) {
                pickerEl.remove();
                pickerEl = null;
            }
            if (docDownListener) {
                document.removeEventListener("pointerdown", docDownListener);
                docDownListener = null;
            }
        };

        let iconBtn: HTMLButtonElement | null = null;
        if (!hideIcon) {
            iconBtn = document.createElement("button");
            iconBtn.type = "button";
            iconBtn.className = "pkmer-callout-icon pkmer-callout-icon-btn";
            iconBtn.title = isEn ? "Change callout type" : "切换 Callout 类型";
            iconBtn.innerHTML = renderCalloutIconSvg(this.parsed.type);
            titleRow.appendChild(iconBtn);
        }

        const titleField = document.createElement("div");
        titleField.className = "pkmer-callout-title-field";
        const titlePreview = document.createElement("span");
        titlePreview.className = "pkmer-callout-title-inner pkmer-callout-title-preview";
        titleField.appendChild(titlePreview);
        titleRow.appendChild(titleField);

        const titleEditor = document.createElement("div");
        titleEditor.className = "pkmer-callout-title-editor";
        titleEditor.hidden = true;
        const titleSizer = document.createElement("div");
        titleSizer.className = "pkmer-callout-title-sizer";
        titleSizer.setAttribute("aria-hidden", "true");
        const titleInput = document.createElement("textarea");
        titleInput.rows = 1;
        titleInput.wrap = "soft";
        titleInput.className = "pkmer-callout-title-input";
        titleInput.setAttribute("aria-label", isEn ? "Callout title" : "Callout 标题");
        if (!this.readOnly) {
            titlePreview.tabIndex = 0;
            titlePreview.setAttribute("role", "group");
            titlePreview.setAttribute(
                "aria-label",
                isEn ? "Callout title, press Enter to edit" : "Callout 标题，按回车编辑",
            );
            titleEditor.append(titleSizer, titleInput);
            titleField.appendChild(titleEditor);
        }
        // 同宽的隐藏文本撑开编辑框：输入和窗口缩放时都能换行，无需读写滚动高度。
        const sizeTitleEditor = () => {
            titleSizer.textContent = (titleInput.value || titleInput.placeholder) + "\u200b";
        };

        let renderedTitle: string | undefined;
        let renderedDefault = false;
        const syncTitle = (data: ParsedMarkdownCallout) => {
            const defaultTitle = formatDefaultCalloutTitle(data.type);
            titleInput.placeholder = defaultTitle;
            if (!titleEditor.hidden) sizeTitleEditor();
            const title = data.title.trim();
            const nextTitle = title || defaultTitle;
            const isDefault = !title;
            if (nextTitle === renderedTitle && isDefault === renderedDefault) return;
            renderedTitle = nextTitle;
            renderedDefault = isDefault;
            titlePreview.classList.toggle("pkmer-callout-title-default", renderedDefault);
            if (renderedDefault) {
                titlePreview.textContent = defaultTitle;
            } else {
                titlePreview.innerHTML = inlineMarkdownToHTML(title);
                for (const link of titlePreview.querySelectorAll<HTMLAnchorElement>("a[href]")) {
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                }
            }
        };
        syncTitle(this.parsed);

        // 折叠箭（遵循 Obsidian：有 +/- 时常驻显示，编辑态无 +/- 时 hover 显现方便启用折叠）
        const foldBtn = document.createElement("button");
        foldBtn.type = "button";
        foldBtn.className = "pkmer-callout-fold pkmer-callout-fold-btn";
        foldBtn.title = isEn ? "Toggle fold" : "折叠 / 展开";
        foldBtn.innerHTML = CALLOUT_FOLD_CHEVRON_SVG;
        titleRow.appendChild(foldBtn);

        // 右上角 hover 小删除按钮（仅编辑态挂载）
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "×";
        deleteBtn.title = isEn ? "Delete callout" : "删除 Callout";
        deleteBtn.className = "pkmer-callout-edit-btn";
        if (!this.readOnly) {
            titleRow.appendChild(deleteBtn);
        }

        // 正文区：嵌套极轻子 CM6 Live Preview 实例（全程所见即所得，0 个 `> ` 噪音）
        const bodyWrap = document.createElement("div");
        bodyWrap.className = "pkmer-callout-content pkmer-callout-nested-editor";

        let state!: CalloutWidgetInternalState;

        const scheduleCommit = () => {
            if (state.syncTimer !== null) window.clearTimeout(state.syncTimer);
            state.syncTimer = window.setTimeout(() => {
                state.syncTimer = null;
                this.commit(view, root, state);
            }, 90);
        };

        const flushCommit = () => {
            if (state.syncTimer !== null) {
                window.clearTimeout(state.syncTimer);
                state.syncTimer = null;
            }
            this.commit(view, root, state);
        };

        const beginTitleEditing = () => {
            if (this.readOnly || !titleEditor.hidden) return;
            titleInput.value = state.data.title;
            sizeTitleEditor();
            titleField.dataset.editing = "true";
            titleEditor.hidden = false;
            titleInput.focus();
            titlePreview.hidden = true;
            titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length);
        };

        const childNavKeymap = keymap.of([
            {
                key: "ArrowUp",
                run: (cv) => {
                    if (cv.composing) return false;
                    const sel = cv.state.selection.main;
                    if (!sel.empty) return false;
                    const firstLine = cv.state.doc.line(1);
                    if (sel.head <= firstLine.to && cv.state.doc.lineAt(sel.head).number === 1) {
                        beginTitleEditing();
                        return true;
                    }
                    return false;
                },
            },
            {
                key: "ArrowDown",
                run: (cv) => {
                    if (cv.composing) return false;
                    const sel = cv.state.selection.main;
                    if (!sel.empty) return false;
                    const lastLineNo = cv.state.doc.lines;
                    if (cv.state.doc.lineAt(sel.head).number === lastLineNo && sel.head === cv.state.doc.length) {
                        flushCommit();
                        state.focused = false;
                        exitBlockToEditor(view, state.from, state.to, "after");
                        return true;
                    }
                    return false;
                },
            },
            {
                key: "Escape",
                run: () => {
                    flushCommit();
                    state.focused = false;
                    exitBlockToEditor(view, state.from, state.to, "after");
                    return true;
                },
            },
        ]);

        // 子编辑器继承父编辑器安装的全部功能，再补上基础主题与下一层级的 Live Preview 编排
        const nestedExts = [
            inheritedFeatureExtensions(view.state),
            pkmerSyntaxHighlighting,
            pkmerCmTheme,
            createLivePreviewExtension({ readonly: this.readOnly }, this.depth + 1),
        ];
        const childState = EditorState.create({
            doc: this.parsed.body,
            extensions: this.readOnly
                ? [EditorView.lineWrapping, EditorView.editable.of(false), ...nestedExts]
                : [
                      history(),
                      EditorView.lineWrapping,
                      ...nestedExts,
                      cmPlaceholder(isEn ? "Write callout content..." : "输入 Callout 内容..."),
                      childNavKeymap,
                      codeIndentKeymap,
                      keymap.of([...defaultKeymap, ...historyKeymap]),
                      EditorView.updateListener.of((update) => {
                          if (update.focusChanged) {
                              if (update.view.hasFocus) {
                                  state.focused = true;
                              }
                          }
                          if (update.docChanged) {
                              state.data.body = update.state.doc.toString();
                              scheduleCommit();
                          }
                      }),
                  ],
        });

        const childView = new EditorView({
            state: childState,
            parent: bodyWrap,
        });

        state = {
            from: this.from,
            to: this.to,
            raw: this.raw,
            data: { ...this.parsed },
            collapsed: initialCollapsed,
            focused: false,
            rootEl: root,
            iconBtn,
            syncTitle,
            beginTitleEditing,
            foldBtn,
            bodyWrap,
            childView,
            syncTimer: null,
            closePicker,
        };
        activeCalloutWidgets.set(root, state);

        const updateFoldUI = () => {
            const isFoldable = state.data.fold === "+" || state.data.fold === "-";
            foldBtn.dataset.explicit = isFoldable ? "true" : "false";
            this.syncRootMetadata(root, state.data, state.collapsed);
            bodyWrap.style.display = state.collapsed ? "none" : "block";
        };

        const applyCalloutType = (nextType: string) => {
            state.data.type = nextType;
            if (iconBtn) {
                iconBtn.innerHTML = renderCalloutIconSvg(nextType);
            }
            syncTitle(state.data);
            this.syncRootMetadata(root, state.data, state.collapsed);
            flushCommit();
        };

        const openTypePicker = (anchorBtn: HTMLElement) => {
            if (this.readOnly) return;
            if (pickerEl) {
                closePicker();
                return;
            }
            const currentCanonical = resolveCalloutSpec(state.data.type).canonical;
            const menu = document.createElement("div");
            menu.className = "pkmer-callout-type-picker";
            for (const item of OBSIDIAN_CALLOUT_SPECS) {
                const opt = document.createElement("button");
                opt.type = "button";
                opt.className = "pkmer-callout-type-option";
                if (item.canonical === currentCanonical) {
                    opt.dataset.active = "true";
                }
                opt.style.setProperty("--opt-rgb", item.rgbVar);
                opt.innerHTML = `<span class="pkmer-callout-type-option-icon">${renderCalloutIconSvg(item.canonical)}</span><span>${item.label}</span>`;
                opt.addEventListener("mousedown", (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    closePicker();
                    applyCalloutType(item.canonical);
                });
                menu.appendChild(opt);
            }
            root.appendChild(menu);
            pickerEl = menu;

            docDownListener = (ev: PointerEvent) => {
                if (!menu.contains(ev.target as Node) && !anchorBtn.contains(ev.target as Node)) {
                    closePicker();
                }
            };
            document.addEventListener("pointerdown", docDownListener);
        };

        if (iconBtn && !this.readOnly) {
            iconBtn.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
                openTypePicker(iconBtn!);
            });
        }

        foldBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this.readOnly) {
                // 只读态仅本地切换展开/折叠视图，不改动文档也不触发误保存
                state.collapsed = !state.collapsed;
                this.syncRootMetadata(root, state.data, state.collapsed);
                bodyWrap.style.display = state.collapsed ? "none" : "block";
                return;
            }
            state.collapsed = !state.collapsed;
            state.data.fold = state.collapsed ? "-" : "+";
            updateFoldUI();
            flushCommit();
        });

        if (!this.readOnly) {
            titlePreview.addEventListener("click", (event) => {
                if (event.target instanceof Element && event.target.closest("a[href]")) return;
                beginTitleEditing();
            });
            titlePreview.addEventListener("keydown", (event) => {
                if (event.target !== titlePreview || (event.key !== "Enter" && event.key !== " ")) return;
                event.preventDefault();
                beginTitleEditing();
            });
        }

        titleInput.addEventListener("focus", () => {
            state.focused = true;
        });
        titleInput.addEventListener("input", () => {
            // A soft wrap is visual only. Pasting several lines must still produce one Markdown header.
            const title = titleInput.value.replace(/\n/g, " ");
            if (title !== titleInput.value) {
                const { selectionStart, selectionEnd, selectionDirection } = titleInput;
                titleInput.value = title;
                titleInput.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
            }
            state.data.title = title;
            sizeTitleEditor();
            scheduleCommit();
        });
        titleInput.addEventListener("blur", () => {
            delete titleField.dataset.editing;
            titleEditor.hidden = true;
            titlePreview.hidden = false;
            syncTitle(state.data);
            flushCommit();
        });
        titleInput.addEventListener("keydown", (e) => {
            if (e.isComposing) return;
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                const lineHeight = Number.parseFloat(window.getComputedStyle(titleInput).lineHeight);
                const wrapped = titleSizer.getBoundingClientRect().height > lineHeight + 1;
                const boundary = e.key === "ArrowUp" ? 0 : titleInput.value.length;
                if (
                    e.shiftKey ||
                    (wrapped && (titleInput.selectionStart !== boundary || titleInput.selectionEnd !== boundary))
                ) {
                    return;
                }
            }
            if (e.key === "Enter" || e.key === "ArrowDown") {
                e.preventDefault();
                if (state.collapsed) {
                    state.collapsed = false;
                    state.data.fold = "+";
                    updateFoldUI();
                    flushCommit();
                }
                childView.dispatch({ selection: { anchor: 0 } });
                childView.focus();
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                flushCommit();
                state.focused = false;
                exitBlockToEditor(view, state.from, state.to, "before");
            } else if (e.key === "Escape") {
                e.preventDefault();
                flushCommit();
                state.focused = false;
                exitBlockToEditor(view, state.from, state.to, "after");
            }
        });

        const deleteCalloutBlock = () => {
            closePicker();
            const range = resolveLiveBlockRange(view, root, state.raw, state.from, state.to);
            if (!range) return;
            view.dispatch({
                changes: { from: range.from, to: range.to, insert: "" },
                selection: { anchor: range.from },
            });
            view.focus();
        };

        deleteBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            deleteCalloutBlock();
        });

        // 顶栏右键呼出可注册的 `callout` 场景菜单（含 13 种 Callout 类型切换子菜单，支持不同区块扩展）
        if (!this.readOnly) {
            titleRow.addEventListener("contextmenu", (e) => {
                const payload: CalloutContextMenuPayload = {
                    type: state.data.type,
                    fold: state.data.fold,
                    collapsed: state.collapsed,
                    setType: applyCalloutType,
                    toggleFold: () => {
                        state.collapsed = !state.collapsed;
                        state.data.fold = state.collapsed ? "-" : "+";
                        updateFoldUI();
                        flushCommit();
                    },
                    clearFold: () => {
                        state.collapsed = false;
                        state.data.fold = "";
                        updateFoldUI();
                        flushCommit();
                    },
                    openTypePicker: () => {
                        openTypePicker(iconBtn || titleRow);
                    },
                    deleteCallout: deleteCalloutBlock,
                };
                showEditorContextMenu({
                    scope: "callout",
                    view,
                    event: e,
                    target: titleRow,
                    payload,
                });
            });
        }

        root.addEventListener("focusout", (e) => {
            const next = e.relatedTarget as Node | null;
            if (!next || !root.contains(next)) {
                state.focused = false;
                flushCommit();
            }
        });

        root.append(titleRow, bodyWrap);
        updateFoldUI();
        return root;
    }

    updateDOM(dom: HTMLElement): boolean {
        const state = activeCalloutWidgets.get(dom);
        if (!state) return false;
        // readonly 切换时由 CM6 重建以热挂载/卸载子编辑器扩展与右键能力
        if ((dom.dataset.readonly === "true") !== this.readOnly) {
            return false;
        }

        // 活跃编辑态下原位复用 DOM 与子 CM6 实例，中文 IME 与光标 100% 零失焦
        if (state.focused || state.childView.hasFocus) {
            state.from = this.from;
            state.to = this.to;
            state.raw = this.raw;
            return true;
        }

        state.from = this.from;
        state.to = this.to;
        state.raw = this.raw;
        state.data = { ...this.parsed };
        state.collapsed = this.parsed.fold === "-";

        if (state.iconBtn) {
            state.iconBtn.innerHTML = renderCalloutIconSvg(this.parsed.type);
        }
        state.syncTitle(this.parsed);
        state.foldBtn.dataset.explicit = this.parsed.fold === "+" || this.parsed.fold === "-" ? "true" : "false";
        this.syncRootMetadata(state.rootEl, state.data, state.collapsed);
        state.bodyWrap.style.display = state.collapsed ? "none" : "block";

        const curBody = state.childView.state.doc.toString();
        if (curBody !== this.parsed.body) {
            state.childView.dispatch({
                changes: { from: 0, to: curBody.length, insert: this.parsed.body },
            });
        }
        return true;
    }

    destroy(dom: HTMLElement): void {
        const state = activeCalloutWidgets.get(dom);
        if (!state) return;
        if (state.syncTimer !== null) {
            window.clearTimeout(state.syncTimer);
            state.syncTimer = null;
        }
        state.closePicker();
        state.childView.destroy();
        activeCalloutWidgets.delete(dom);
    }

    ignoreEvent(event: Event): boolean {
        if (this.readOnly) {
            return event.type !== "dblclick";
        }
        return event.type !== "dragstart";
    }
}

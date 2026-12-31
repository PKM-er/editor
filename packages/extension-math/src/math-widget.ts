import { EditorState, Extension, StateField } from "@codemirror/state";
import { EditorView, showTooltip, Tooltip, tooltips, WidgetType } from "@codemirror/view";
import { paintFormula } from "./lazy-math";
import { exitBlockToEditor, InternalBlockSync, isEnglishLocale, resolveLiveBlockRange } from "@pkmer/extension-core";

export const INLINE_MATH_RE = /(?<!\\)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)/g;

export interface ActiveInlineMath {
    from: number;
    to: number;
    tex: string;
}

/**
 * 检测当前主光标/选区是否落在任意行内 `$...$` 公式区间内（自动跳过代码围栏与 `$$` 块级公式）。
 */
export function findActiveInlineMathAtSelection(state: EditorState): ActiveInlineMath | null {
    const sel = state.selection.main;
    const line = state.doc.lineAt(sel.head);
    const trimmed = line.text.trim();
    if (!line.text.includes("$") || trimmed.startsWith("$$")) return null;

    // 简单判断当前行是否在围栏代码块内
    let inFence = false;
    let fenceChar = "";
    let fenceLen = 0;
    for (let i = 1; i < line.number; i++) {
        const t = state.doc.line(i).text.trim();
        if (!inFence) {
            const m = t.match(/^([`~]{3,})([^\n]*)$/);
            if (m && !(m[1][0] === "`" && m[2].includes("`"))) {
                inFence = true;
                fenceChar = m[1][0];
                fenceLen = m[1].length;
            }
        } else {
            const m = t.match(/^([`~]{3,})$/);
            if (m && m[1][0] === fenceChar && m[1].length >= fenceLen) {
                inFence = false;
            }
        }
    }
    if (inFence) return null;

    INLINE_MATH_RE.lastIndex = 0;
    for (const m of line.text.matchAll(INLINE_MATH_RE)) {
        const from = line.from + (m.index ?? 0);
        const to = from + m[0].length;
        if (sel.from <= to && sel.to >= from) {
            return { from, to, tex: m[1] };
        }
    }
    return null;
}

/**
 * 行内公式常态渲染 Widget（仅在光标移出 `$...$` 时显示）：
 * 点击任意位置立即将光标落入原生源码 `$...$` 中进行无跳动编辑，正上方自动浮出实时 KaTeX 预览。
 */
export class InlineMathRenderWidget extends WidgetType {
    constructor(
        readonly tex: string,
        readonly raw: string,
        readonly from: number,
        readonly to: number,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: InlineMathRenderWidget): boolean {
        return (
            other.tex === this.tex &&
            other.raw === this.raw &&
            other.from === this.from &&
            other.to === this.to &&
            other.readOnly === this.readOnly
        );
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();
        const span = document.createElement("span");
        span.className = this.readOnly
            ? "pkmer-cm-math-inline inline-block align-baseline px-0.5"
            : "pkmer-cm-math-inline inline-block align-baseline rounded px-1 cursor-pointer hover:bg-muted/70 transition-colors";
        if (!this.readOnly) {
            span.title = isEn ? "Click to edit inline formula" : "点击编辑行内公式";
        }
        paintFormula(span, this.tex, false);

        if (!this.readOnly) {
            span.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const range = resolveLiveBlockRange(view, span, this.raw, this.from, this.to);
                const targetFrom = range ? range.from : this.from;
                const targetTo = range ? range.to : this.to;
                const rect = span.getBoundingClientRect();
                const nearEnd = rect.width > 0 && e.clientX - rect.left > rect.width * 0.55;
                const anchor = nearEnd
                    ? Math.max(targetFrom + 1, Math.min(targetTo - 1, view.state.doc.length))
                    : Math.min(targetFrom + 1, view.state.doc.length);
                view.dispatch({
                    selection: { anchor },
                    scrollIntoView: true,
                });
                view.focus();
            });
        }

        return span;
    }

    ignoreEvent(event: Event): boolean {
        if (this.readOnly) return event.type !== "dblclick";
        return true;
    }
}

function buildInlineMathTooltip(state: EditorState): Tooltip | null {
    const active = findActiveInlineMathAtSelection(state);
    if (!active) return null;

    return {
        pos: active.from,
        end: active.to,
        above: false,
        strictSide: false,
        create() {
            const dom = document.createElement("div");
            dom.className = "pkmer-cm-inline-math-tooltip";

            const preview = document.createElement("div");
            preview.className = "pkmer-cm-inline-math-tooltip-preview";

            const errBox = document.createElement("div");
            errBox.className = "pkmer-cm-inline-math-tooltip-error";

            const updateContent = (tex: string) => {
                paintFormula(preview, tex, false, errBox);
            };

            updateContent(active.tex);
            dom.append(preview, errBox);

            return {
                dom,
                update(update) {
                    const next = findActiveInlineMathAtSelection(update.state);
                    if (next) {
                        updateContent(next.tex);
                    }
                },
            };
        },
    };
}

/**
 * 行内公式实时悬浮预览扩展：
 * 当光标进入 `$...$` 编辑原生 LaTeX 源码时，在公式文本正上方浮出实时 KaTeX 渲染气泡，
 * 行文零跳动、键盘方向键穿行零阻力；光标移出后气泡自动消失并还原为行内公式。
 */
export function createInlineMathHoverPreviewExtension(): Extension {
    const tooltipField = StateField.define<Tooltip | null>({
        create(state) {
            return buildInlineMathTooltip(state);
        },
        update(prev, tr) {
            if (!tr.docChanged && !tr.selection) return prev;
            const next = buildInlineMathTooltip(tr.state);
            if (!next) return null;
            // 若仍在同一公式区间内，复用现有 Tooltip 对象让 update() 原位刷新内容，零闪烁
            if (prev && prev.pos === next.pos && prev.end === next.end) {
                return prev;
            }
            return next;
        },
        provide: (field) => showTooltip.from(field),
    });

    return [tooltips({ position: "fixed" }), tooltipField];
}

const QUICK_MATH_SYMBOLS = [
    { label: "a/b", insert: "\\frac{a}{b}" },
    { label: "√x", insert: "\\sqrt{x}" },
    { label: "xⁿ", insert: "x^{n}" },
    { label: "xᵢ", insert: "x_{i}" },
    { label: "∑", insert: "\\sum_{i=1}^{n} " },
    { label: "∫", insert: "\\int_{a}^{b} " },
    { label: "≠", insert: "\\neq " },
    { label: "≤", insert: "\\le " },
    { label: "≥", insert: "\\ge " },
    { label: "→", insert: "\\to " },
    { label: "α", insert: "\\alpha" },
    { label: "∞", insert: "\\infty" },
];

interface MathWidgetInternalState {
    from: number;
    to: number;
    raw: string;
    tex: string;
    editing: boolean;
    textarea: HTMLTextAreaElement | null;
    previewEl: HTMLElement | null;
    errorEl: HTMLElement | null;
    editorBox: HTMLElement | null;
    viewBox: HTMLElement | null;
}

const activeMathWidgets = new WeakMap<HTMLElement, MathWidgetInternalState>();

/**
 * 自研公式块内可视化编辑器（同时支持行内 `$...$` 与块级 `$$...$$`）：
 * - 常态：纯 KaTeX 渲染；
 * - 点击：原地展开「上方实时 KaTeX 预览 + 下方 LaTeX 编辑区 + 常用数学符号快捷条」，报错温和提示不白屏；
 * - 写回主文档带 `InternalBlockSync` 注解，`updateDOM()` 原位保焦不打断连续输入与中文 IME。
 */
export class MathBlockEditorWidget extends WidgetType {
    constructor(
        readonly tex: string,
        readonly raw: string,
        readonly displayMode: boolean,
        readonly from: number,
        readonly to: number,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: MathBlockEditorWidget): boolean {
        return (
            other.tex === this.tex &&
            other.raw === this.raw &&
            other.displayMode === this.displayMode &&
            other.from === this.from &&
            other.to === this.to &&
            other.readOnly === this.readOnly
        );
    }

    private formatMarkdown(nextTex: string): string {
        if (this.displayMode) {
            return `$$\n${nextTex}\n$$`;
        }
        const singleLine = nextTex.replace(/\r?\n/g, " ").trim();
        return `$${singleLine}$`;
    }

    private commitToEditor(view: EditorView, root: HTMLElement, state: MathWidgetInternalState, nextTex: string) {
        const nextRaw = this.formatMarkdown(nextTex);
        if (nextRaw === state.raw) return;

        const range = resolveLiveBlockRange(view, root, state.raw, state.from, state.to);
        if (!range) return;

        state.tex = nextTex;
        state.raw = nextRaw;
        state.from = range.from;
        state.to = range.from + nextRaw.length;

        view.dispatch({
            changes: { from: range.from, to: range.to, insert: nextRaw },
            annotations: InternalBlockSync.of("math"),
        });
    }

    private refreshPreview(state: MathWidgetInternalState) {
        if (state.viewBox) {
            paintFormula(state.viewBox, state.tex, this.displayMode, state.errorEl, state.previewEl);
        }
    }

    private setEditing(root: HTMLElement, state: MathWidgetInternalState, editing: boolean) {
        state.editing = editing;
        if (state.viewBox) state.viewBox.style.display = editing ? "none" : this.displayMode ? "block" : "inline-block";
        if (state.editorBox) state.editorBox.style.display = editing ? "flex" : "none";
        if (editing && state.textarea) {
            state.textarea.value = state.tex;
            requestAnimationFrame(() => {
                state.textarea?.focus();
                const len = state.textarea?.value.length ?? 0;
                state.textarea?.setSelectionRange(len, len);
            });
        }
        root.dataset.editing = editing ? "true" : "false";
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();
        const root = document.createElement(this.displayMode ? "div" : "span");
        root.className = this.displayMode
            ? "pkmer-cm-math-block my-0 rounded-lg border border-transparent hover:border-border/80 transition-colors"
            : "pkmer-cm-math-inline inline-block align-baseline rounded px-1 hover:bg-muted/60 transition-colors";
        root.dataset.editing = "false";
        if (this.readOnly) {
            root.dataset.readonly = "true";
            const viewBox = document.createElement(this.displayMode ? "div" : "span");
            viewBox.className = this.displayMode ? "overflow-x-auto py-3 px-4 text-center rounded-lg bg-muted/25" : "";
            paintFormula(viewBox, this.tex, this.displayMode);
            root.appendChild(viewBox);
            return root;
        }

        // 1. 常态纯 KaTeX 视图
        const viewBox = document.createElement(this.displayMode ? "div" : "span");
        viewBox.className = this.displayMode
            ? "cursor-pointer overflow-x-auto py-[9px] px-4 text-center rounded-lg bg-muted/25 hover:bg-muted/45 transition-colors"
            : "cursor-pointer";
        viewBox.title = isEn ? "Click to edit formula" : "点击编辑公式";

        // 2. 原地展开的双层公式编辑器
        const editorBox = document.createElement("div");
        editorBox.className = "flex flex-col gap-2 rounded-lg border border-brand/50 bg-background shadow-sm text-left";
        editorBox.style.display = "none";
        if (!this.displayMode) {
            editorBox.style.minWidth = "280px";
            editorBox.style.maxWidth = "100%";
        }

        // 上方：实时 KaTeX 预览
        const previewEl = document.createElement("div");
        previewEl.className =
            "overflow-x-auto rounded-md bg-muted/35 py-2 px-4 text-center min-h-[38px] flex items-center justify-center";

        // 温和错误提示（不白屏）
        const errorEl = document.createElement("div");
        errorEl.className = "text-xs text-amber-600 dark:text-amber-400 px-1 truncate";
        errorEl.style.display = "none";

        // 中间：常用符号快捷条
        const symbolBar = document.createElement("div");
        symbolBar.className = "flex flex-wrap items-center gap-1 px-1.5";

        // 下方：LaTeX 编辑框
        const textarea = document.createElement("textarea");
        textarea.rows = this.displayMode ? 3 : 1;
        textarea.value = this.tex;
        textarea.placeholder = isEn ? "Enter LaTeX formula..." : "输入 LaTeX 公式...";
        textarea.className =
            "w-full rounded-md bg-muted/30 px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus-visible:outline-none focus:border-brand resize-y";
        textarea.spellcheck = false;

        // 底栏提示 + 完成按钮
        const footer = document.createElement("div");
        footer.className = "flex items-center justify-between text-[11px] text-muted-foreground p-1.5";
        const hint = document.createElement("span");
        hint.textContent = isEn ? "Esc or Ctrl+Enter to finish" : "按 Esc 或 Ctrl+Enter 完成";
        const doneBtn = document.createElement("button");
        doneBtn.type = "button";
        doneBtn.textContent = isEn ? "Done" : "完成";
        doneBtn.className =
            "rounded bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity";
        footer.append(hint, doneBtn);

        const state: MathWidgetInternalState = {
            from: this.from,
            to: this.to,
            raw: this.raw,
            tex: this.tex,
            editing: false,
            textarea,
            previewEl,
            errorEl,
            editorBox,
            viewBox,
        };
        activeMathWidgets.set(root, state);

        for (const sym of QUICK_MATH_SYMBOLS) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.textContent = sym.label;
            btn.title = sym.insert;
            btn.className =
                "rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-xs font-mono hover:bg-accent hover:text-accent-foreground transition-colors";
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const start = textarea.selectionStart ?? textarea.value.length;
                const end = textarea.selectionEnd ?? textarea.value.length;
                const next = textarea.value.slice(0, start) + sym.insert + textarea.value.slice(end);
                textarea.value = next;
                const caret = start + sym.insert.length;
                textarea.setSelectionRange(caret, caret);
                textarea.focus();
                state.tex = next;
                this.refreshPreview(state);
                this.commitToEditor(view, root, state, next);
            });
            symbolBar.appendChild(btn);
        }

        viewBox.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.setEditing(root, state, true);
        });

        let syncTimer: number | null = null;
        textarea.addEventListener("input", () => {
            state.tex = textarea.value;
            this.refreshPreview(state);
            if (syncTimer !== null) window.clearTimeout(syncTimer);
            syncTimer = window.setTimeout(() => {
                syncTimer = null;
                this.commitToEditor(view, root, state, textarea.value);
            }, 120);
        });

        const finishEditing = (exitDir?: "before" | "after") => {
            if (syncTimer !== null) {
                window.clearTimeout(syncTimer);
                syncTimer = null;
            }
            this.commitToEditor(view, root, state, textarea.value);
            this.setEditing(root, state, false);
            if (exitDir) {
                exitBlockToEditor(view, state.from, state.to, exitDir);
            }
        };

        doneBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            finishEditing("after");
        });

        textarea.addEventListener("keydown", (e) => {
            if (e.isComposing) return;
            if (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) {
                e.preventDefault();
                e.stopPropagation();
                finishEditing("after");
            } else if (!this.displayMode && e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                finishEditing("after");
            }
        });

        editorBox.addEventListener("focusout", (e) => {
            const nextFocused = e.relatedTarget as Node | null;
            if (!nextFocused || !editorBox.contains(nextFocused)) {
                finishEditing();
            }
        });

        editorBox.append(previewEl, errorEl, symbolBar, textarea, footer);
        root.append(viewBox, editorBox);
        this.refreshPreview(state);
        return root;
    }

    updateDOM(dom: HTMLElement): boolean {
        if ((dom.dataset.readonly === "true") !== this.readOnly) {
            return false;
        }
        const state = activeMathWidgets.get(dom);
        if (!state) return false;

        // 正在块内编辑时原位更新坐标并保留 DOM，100% 防止失焦与打断中文 IME
        if (state.editing) {
            state.from = this.from;
            state.to = this.to;
            state.raw = this.raw;
            return true;
        }

        state.from = this.from;
        state.to = this.to;
        state.raw = this.raw;
        state.tex = this.tex;
        if (state.textarea) state.textarea.value = this.tex;
        this.refreshPreview(state);
        return true;
    }

    ignoreEvent(event: Event): boolean {
        if (this.readOnly) return event.type !== "dblclick";
        return event.type !== "dragstart";
    }
}

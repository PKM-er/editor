import { Extension, Prec, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, keymap, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import type { AiAutocompleteResolvedContext, AiAutocompleteSuggestionResult } from "./types";

export interface CmAiAutocompleteOptions {
    requestSuggestion?: (
        context: AiAutocompleteResolvedContext,
        signal?: AbortSignal,
    ) => Promise<AiAutocompleteSuggestionResult>;
    triggerDelaySeconds?: number;
    postAcceptDelayMs?: number;
    onError?: (error: unknown) => void;
    getExternalContext?: (ctx: { insertedText: string }) => unknown[] | Promise<unknown[]>;
}

interface GhostState {
    pos: number | null;
    text: string | null;
}

const setGhostEffect = StateEffect.define<GhostState>();

class GhostTextWidget extends WidgetType {
    constructor(readonly text: string) {
        super();
    }
    eq(other: GhostTextWidget): boolean {
        return other.text === this.text;
    }
    toDOM(): HTMLElement {
        const span = document.createElement("span");
        span.className = "cm-ai-ghost-text";
        span.textContent = this.text;
        return span;
    }
    ignoreEvent(): boolean {
        return true;
    }
}

const ghostTextField = StateField.define<GhostState>({
    create: () => ({ pos: null, text: null }),
    update(value, tr) {
        for (const eff of tr.effects) {
            if (eff.is(setGhostEffect)) {
                return eff.value;
            }
        }
        if (tr.docChanged || tr.selection) {
            return { pos: null, text: null };
        }
        return value;
    },
    provide: (field) =>
        EditorView.decorations.from(field, (state) => {
            if (!state.text || state.pos === null) return Decoration.none;
            return Decoration.set([
                Decoration.widget({
                    widget: new GhostTextWidget(state.text),
                    side: 1,
                }).range(state.pos),
            ]);
        }),
});

function normalizeGhostPreview(raw: AiAutocompleteSuggestionResult): { fullText: string; preview: string } | null {
    const text = typeof raw === "string" ? raw : raw?.text;
    if (!text || !text.trim()) return null;
    const singleLine = text.replace(/\r?\n+/g, " ").trim();
    const preview = singleLine.length > 80 ? `${singleLine.slice(0, 80)}...` : singleLine;
    return { fullText: text, preview };
}

/**
 * 原生 CM6 AI Ghost Text 自动补全扩展：
 * - 仅在光标位于行尾且非中文 IME 组合态（!view.composing）时延时触发；
 * - 按 Tab 接受建议直接插入纯 Markdown，其他任意输入或光标移动自动取消；
 * - 卸载或新输入自动 Abort 飞行中的请求。
 */
export function createCmAiAutocompleteExtension(optionsRef: {
    current: CmAiAutocompleteOptions | undefined;
}): Extension {
    let pendingFullText: string | null = null;

    const acceptKeymap = keymap.of([
        {
            key: "Tab",
            run(view) {
                if (view.composing) return false;
                const ghost = view.state.field(ghostTextField, false);
                if (!ghost?.text || ghost.pos === null) return false;
                const insertText = pendingFullText || ghost.text;
                pendingFullText = null;
                view.dispatch({
                    changes: { from: ghost.pos, to: ghost.pos, insert: insertText },
                    selection: { anchor: ghost.pos + insertText.length },
                    effects: setGhostEffect.of({ pos: null, text: null }),
                    scrollIntoView: true,
                });
                return true;
            },
        },
        {
            key: "Escape",
            run(view) {
                const ghost = view.state.field(ghostTextField, false);
                if (!ghost?.text) return false;
                pendingFullText = null;
                view.dispatch({ effects: setGhostEffect.of({ pos: null, text: null }) });
                return true;
            },
        },
    ]);

    const runnerPlugin = ViewPlugin.fromClass(
        class {
            timer: number | null = null;
            controller: AbortController | null = null;

            clear() {
                if (this.timer !== null) {
                    window.clearTimeout(this.timer);
                    this.timer = null;
                }
                if (this.controller) {
                    this.controller.abort();
                    this.controller = null;
                }
            }

            update(update: ViewUpdate) {
                const opts = optionsRef.current;
                if (!opts?.requestSuggestion) return;

                if (!update.docChanged && !update.selectionSet) return;
                if (update.view.composing) {
                    this.clear();
                    return;
                }

                this.clear();
                pendingFullText = null;

                // 仅在单光标且位于行尾且当前行有实质文本时触发补全
                const sel = update.state.selection.main;
                if (!sel.empty) return;
                const line = update.state.doc.lineAt(sel.head);
                if (sel.head !== line.to || line.text.trim().length < 2) return;

                const delayMs = Math.max(300, (opts.triggerDelaySeconds ?? 1.5) * 1000);
                const view = update.view;
                const triggerPos = sel.head;

                this.timer = window.setTimeout(async () => {
                    this.timer = null;
                    if (!view.dom.isConnected || view.composing) return;
                    if (view.state.selection.main.head !== triggerPos) return;

                    const req = optionsRef.current?.requestSuggestion;
                    if (!req) return;

                    const controller = new AbortController();
                    this.controller = controller;
                    try {
                        const doc = view.state.doc;
                        const prefix = doc.sliceString(Math.max(0, triggerPos - 1200), triggerPos);
                        const currentLineText = doc.lineAt(triggerPos).text;
                        const headings: Array<{ level: number; title: string }> = [];
                        let docTitle: string | undefined;

                        for (let l = 1; l <= doc.lines; l++) {
                            const m = doc.line(l).text.match(/^(#{1,6})\s+(.+)$/);
                            if (m) {
                                const level = m[1].length;
                                const title = m[2].trim();
                                if (!docTitle) docTitle = title;
                                headings.push({ level, title });
                            }
                        }

                        const externalContext = optionsRef.current?.getExternalContext
                            ? await optionsRef.current.getExternalContext({ insertedText: "" })
                            : [];

                        if (controller.signal.aborted || !view.dom.isConnected) return;

                        const context: AiAutocompleteResolvedContext = {
                            editorContext: {
                                title: docTitle,
                                currentBlock: currentLineText,
                                bodyBeforeCursor: prefix,
                                headings,
                            },
                            insertedText: "",
                            externalContext: Array.isArray(externalContext) ? (externalContext as any) : [],
                        };

                        const raw = await req(context, controller.signal);
                        if (controller.signal.aborted || !view.dom.isConnected || view.composing) return;
                        if (view.state.selection.main.head !== triggerPos) return;

                        const normalized = normalizeGhostPreview(raw);
                        if (!normalized) return;

                        pendingFullText = normalized.fullText;
                        view.dispatch({
                            effects: setGhostEffect.of({
                                pos: triggerPos,
                                text: normalized.preview,
                            }),
                        });
                    } catch (err) {
                        if (err instanceof DOMException && err.name === "AbortError") return;
                        optionsRef.current?.onError?.(err);
                    } finally {
                        if (this.controller === controller) {
                            this.controller = null;
                        }
                    }
                }, delayMs);
            }

            destroy() {
                this.clear();
            }
        },
    );

    // 有建议时 Tab 必须优先于列表 / 引用的缩进键位，无论宿主把功能排在 extensions 的哪个位置
    return [ghostTextField, Prec.high(acceptKeymap), runnerPlugin];
}

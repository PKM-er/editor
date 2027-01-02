import React, { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Compartment, EditorState, Extension } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorView, keymap, placeholder as cmPlaceholder } from "@codemirror/view";
import { cn } from "../lib/cn";
import { ToastType, type PkmerEditorProps, type PkmerEditorRef } from "../types";
import { countMarkdownWords, extractMarkdownMetadata } from "../utils/markdown-metadata";
import { getEditorHost } from "../host/editor-host";
import { pkmerCmTheme, pkmerSyntaxHighlighting } from "./markdown-syntax";
import { createLivePreviewExtension } from "./live-preview";
import { showEditorContextMenu } from "./context-menu-registry";
import { assembleFeatures } from "./feature/assemble";
import { editorToast, shellSlots, type ShellSlot } from "./feature/ui-facets";
import { codeIndentKeymap, indentSettings } from "./formatting-commands";

const NO_EXTENSIONS: readonly Extension[] = [];
const NO_SLOTS: readonly ShellSlot[] = [];
const editingKeys = keymap.of([...defaultKeymap, ...historyKeymap]);
const readonlyAttributes = [
    EditorView.editable.of(false),
    EditorView.editorAttributes.of({ class: "cm-readonly-mode" }),
];
const editableAttributes = EditorView.editable.of(true);

// CodeMirror 的内部位置始终按单字符换行计算。只在导出时恢复原文的 CRLF。
function sourceLineBreak(text: string) {
    const first = text.indexOf("\n");
    return first > 0 && text[first - 1] === "\r" ? "\r\n" : "\n";
}

/**
 * 外部 value 与当前文档的首尾差异区间。只替换差异部分，
 * 落在差异之外的选区能经 CodeMirror 的位置映射原地保留，而不是整篇重置到开头。
 */
function diffChange(from: string, to: string): { from: number; to: number; insert: string } {
    const limit = Math.min(from.length, to.length);
    let prefix = 0;
    while (prefix < limit && from.charCodeAt(prefix) === to.charCodeAt(prefix)) prefix++;
    let suffix = 0;
    while (
        suffix < limit - prefix &&
        from.charCodeAt(from.length - 1 - suffix) === to.charCodeAt(to.length - 1 - suffix)
    ) {
        suffix++;
    }
    return { from: prefix, to: from.length - suffix, insert: to.slice(prefix, to.length - suffix) };
}

function normalizeKeyForCm(rawKey: string): string {
    return rawKey
        .replace(/\bMod-/g, "Mod-")
        .replace(/\bCtrl-/g, "Ctrl-")
        .replace(/\bCmd-/g, "Meta-")
        .replace(/\bShift-/g, "Shift-")
        .replace(/\bAlt-/g, "Alt-");
}

function sameExtensions(a: readonly Extension[] | undefined, b: readonly Extension[] | undefined): boolean {
    if (a === b) return true;
    if (!a || !b || a.length !== b.length) return false;
    return a.every((item, index) => item === b[index]);
}

/**
 * 新一代 CodeMirror 6 全所见即所得 Live Preview Markdown 编辑器（纯 Markdown SSOT）：
 * - 只读态与编辑态统一由同一个 CodeMirror 6 实例通过 `Compartment` 控制，100% 保证阅读与编辑像素级视觉一致；
 * - 只读态自动卸载编辑期重扩展（history、界面外壳等）保持轻量，并支持直接勾选待办与折叠 Callout；
 * - 开启 `allowDoubleClickToEdit` 或外部切换 `readonly` 时原地热切换 `Compartment`，零重建、零闪烁，光标直落双击位置；
 * - 具体支持哪些 Markdown 语法、有哪些工具栏按钮，完全由 `extensions` 里安装的功能决定。
 */
export const CmMarkdownEditor = React.memo(
    React.forwardRef<PkmerEditorRef, PkmerEditorProps>(function CmMarkdownEditor(props, ref) {
        const containerRef = useRef<HTMLDivElement>(null);
        const hostRef = useRef<HTMLDivElement>(null);
        const viewRef = useRef<EditorView | null>(null);

        // 每个编辑器实例独立的 Compartment，支持只读 ↔ 可编辑零闪烁原地热切换
        const compartmentsRef = useRef<{
            features: Compartment;
            editable: Compartment;
            livePreview: Compartment;
            editingExtras: Compartment;
            indent: Compartment;
        } | null>(null);
        if (!compartmentsRef.current) {
            compartmentsRef.current = {
                features: new Compartment(),
                editable: new Compartment(),
                livePreview: new Compartment(),
                editingExtras: new Compartment(),
                indent: new Compartment(),
            };
        }

        const [internalReadonly, setInternalReadonly] = useState<boolean>(Boolean(props.readonly));
        useEffect(() => {
            setInternalReadonly(Boolean(props.readonly));
        }, [props.readonly]);

        const effectiveReadonly = internalReadonly;
        const readonlyRef = useRef(effectiveReadonly);
        readonlyRef.current = effectiveReadonly;

        const [updateTick, setUpdateTick] = useState(0);
        const [editorViewState, setEditorViewState] = useState<EditorView | null>(null);

        // 所有外部回调通过 ref 包装，彻底避免父组件重渲染导致重建编辑器丢内容或陈旧闭包
        const onChangeRef = useRef(props.onChange);
        onChangeRef.current = props.onChange;
        const onFocusRef = useRef(props.onFocus);
        onFocusRef.current = props.onFocus;
        const onBlurRef = useRef(props.onBlur);
        onBlurRef.current = props.onBlur;
        const onReadonlyChangeRef = useRef(props.onReadonlyChange);
        onReadonlyChangeRef.current = props.onReadonlyChange;
        const customShortcutsRef = useRef(props.customShortcuts);
        customShortcutsRef.current = props.customShortcuts;
        const onShowToastRef = useRef(props.onShowToast);
        onShowToastRef.current = props.onShowToast;
        const pendingClickPosRef = useRef<number | null>(null);

        // 已装进编辑器的扩展数组，用来判断 props.extensions 是否真的变了
        const installedExtensionsRef = useRef<readonly Extension[] | undefined>(undefined);
        const extensionsRef = useRef(props.extensions);
        extensionsRef.current = props.extensions;

        // 流式写入状态（供 Canvas 多选 AI 合并与指令节点使用）
        const streamStateRef = useRef<{
            isStreaming: boolean;
            streamId: string | null;
            startPosition: number | null;
            accumulatedText: string;
        }>({
            isStreaming: false,
            streamId: null,
            startPosition: null,
            accumulatedText: "",
        });

        const input = props.value !== undefined ? props.value : props.defaultValue;
        const markdown = useMemo(() => getEditorHost().toMarkdown(input), [input]);
        const lineBreak = useRef(sourceLineBreak(markdown));
        const readMarkdown = () => {
            const doc = viewRef.current?.state.doc;
            return doc?.sliceString(0, doc.length, lineBreak.current) ?? "";
        };

        // 父级虚拟列表会在布局阶段测量卡片，必须先挂载正文，避免缓存空容器的高度。
        useLayoutEffect(() => {
            const host = hostRef.current;
            const comps = compartmentsRef.current;
            if (!host || !comps) return;

            const startReadonly = readonlyRef.current;
            const startExtensions = extensionsRef.current ?? NO_EXTENSIONS;
            installedExtensionsRef.current = startExtensions;
            // 只在安装时读一次；之后的变化走下方 props.extensions 的 effect
            const placeholderText = props.editorPlaceholder ?? "Press / for commands...";

            const state = EditorState.create({
                doc: markdown,
                extensions: [
                    EditorView.lineWrapping,
                    pkmerSyntaxHighlighting,
                    pkmerCmTheme,
                    // 排在功能之前：tabSize 以宿主配置为准，优先于 extensions 里可能混入的 indentUnit
                    comps.indent.of(indentSettings(props.tabSize)),
                    comps.features.of(assembleFeatures(startExtensions)),
                    comps.editable.of(startReadonly ? readonlyAttributes : editableAttributes),
                    comps.livePreview.of(createLivePreviewExtension({ readonly: startReadonly })),
                    comps.editingExtras.of(
                        buildEditingExtrasExtensions(startReadonly, placeholderText, () => customShortcutsRef.current),
                    ),
                    editorToast.of((message, code) => onShowToastRef.current?.(message, code as ToastType)),
                    EditorView.updateListener.of((update) => {
                        if (update.docChanged) {
                            onChangeRef.current?.();
                        }
                        if (!readonlyRef.current && (update.docChanged || update.selectionSet || update.focusChanged)) {
                            setUpdateTick((n) => n + 1);
                        }
                        if (update.focusChanged) {
                            if (update.view.hasFocus) {
                                onFocusRef.current?.();
                            } else {
                                onBlurRef.current?.();
                            }
                        }
                    }),
                ],
            });

            const view = new EditorView({ state, parent: host });
            viewRef.current = view;
            // 只有工具栏和浮层消费该状态，预览挂载无需再渲染一次。
            if (!startReadonly) setEditorViewState(view);
            props.onInit?.();

            return () => {
                props.onDestroy?.();
                view.destroy();
                viewRef.current = null;
                setEditorViewState(null);
            };
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);

        // props.extensions 变化：原地重配功能 Compartment（解析器配置随之更新）
        useEffect(() => {
            const view = viewRef.current;
            const comps = compartmentsRef.current;
            if (!view || !comps) return;
            const next = props.extensions ?? NO_EXTENSIONS;
            if (sameExtensions(installedExtensionsRef.current, next)) return;
            installedExtensionsRef.current = next;

            view.dispatch({ effects: comps.features.reconfigure(assembleFeatures(next)) });
            if (!readonlyRef.current) setUpdateTick((n) => n + 1);
        }, [props.extensions]);

        // props.tabSize 变化：原地重配缩进 Compartment
        useEffect(() => {
            const view = viewRef.current;
            const comps = compartmentsRef.current;
            if (!view || !comps) return;
            view.dispatch({ effects: comps.indent.reconfigure(indentSettings(props.tabSize)) });
        }, [props.tabSize]);

        // 只读 ↔ 可编辑 Compartment 原地热切换（绝不重建 EditorView 实例，零闪烁！）
        useEffect(() => {
            const view = viewRef.current;
            const comps = compartmentsRef.current;
            if (!view || !comps || view.state.facet(EditorView.editable) === !effectiveReadonly) return;

            view.dispatch({
                effects: [
                    comps.editable.reconfigure(effectiveReadonly ? readonlyAttributes : editableAttributes),
                    comps.livePreview.reconfigure(createLivePreviewExtension({ readonly: effectiveReadonly })),
                    comps.editingExtras.reconfigure(
                        buildEditingExtrasExtensions(
                            effectiveReadonly,
                            props.editorPlaceholder ?? "Press / for commands...",
                            () => customShortcutsRef.current,
                        ),
                    ),
                ],
            });

            if (!effectiveReadonly) {
                setEditorViewState(view);
                const targetPos = pendingClickPosRef.current;
                pendingClickPosRef.current = null;
                requestAnimationFrame(() => {
                    if (!viewRef.current) return;
                    if (typeof targetPos === "number") {
                        const clamped = Math.max(0, Math.min(targetPos, viewRef.current.state.doc.length));
                        viewRef.current.dispatch({
                            selection: { anchor: clamped },
                            scrollIntoView: true,
                        });
                    }
                    viewRef.current.focus();
                });
            }
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [effectiveReadonly]);

        // 同步外部受控 value（仅在真正与当前文档不同时替换，绝不无故破坏光标或双触发 onChange）。
        // 必须用 layout effect：它随提交同步执行，快照与文档之间插不进别的事务。
        // 若推迟到 useEffect，定时器里的文档变更（表格 / Callout / 公式块的防抖回写）会走默认优先级渲染，
        // effect 要等下一个调度任务才执行；期间再来一笔按键事务，这里就会拿旧快照覆盖新文档，光标被重置且按键丢失。
        useLayoutEffect(() => {
            if (props.value === undefined) return;
            const view = viewRef.current;
            if (!view) return;
            const nextMd = markdown;
            lineBreak.current = sourceLineBreak(nextMd);
            const curMd = readMarkdown();
            if (nextMd === curMd) return;
            view.dispatch({ changes: diffChange(curMd, nextMd) });
        }, [props.value, markdown]);

        // 同步所有对外 PkmerEditorRef 方法
        // 插入命令只追加到选区末尾，只有明确的替换命令才能删除原文。
        const writeMarkdown = (markdownText: string, replace: boolean, cursorOffset = markdownText.length) => {
            const view = viewRef.current;
            if (!view) return;
            const range = view.state.selection.main;
            const from = replace ? range.from : range.to;
            const offset = Math.max(0, Math.min(cursorOffset, markdownText.length));
            view.dispatch({
                changes: { from, to: range.to, insert: markdownText },
                selection: { anchor: from + offset },
                scrollIntoView: true,
            });
            return view;
        };

        useImperativeHandle(
            ref,
            (): PkmerEditorRef => ({
                getId: () => props.id || "pkmer-cm-editor",
                isFocused: false,
                focus: () => {
                    viewRef.current?.focus();
                },
                blur: () => {
                    viewRef.current?.contentDOM.blur();
                },
                destroy: () => {
                    viewRef.current?.destroy();
                    viewRef.current = null;
                },
                getMarkdown: readMarkdown,
                // PkmerEditorRef.getJSON() 沿用历史签名里的 JSON 类型，这里保持与旧实现相同的收口方式。
                getJSON: () => getEditorHost().fromMarkdown(readMarkdown()) as unknown as JSON,
                getWordCount: () => countMarkdownWords(viewRef.current?.state.doc.toString() ?? ""),
                getMetadata: () => extractMarkdownMetadata(viewRef.current?.state.doc.toString() ?? "") as any,
                get metadata() {
                    return extractMarkdownMetadata(viewRef.current?.state.doc.toString() ?? "") as any;
                },
                insertMarkdown: (inserted: string) => {
                    if (inserted) writeMarkdown(inserted, false);
                },
                insertMarkdownAtPosition: (inserted: string, clientX: number, clientY: number) => {
                    const view = viewRef.current;
                    if (!view || !inserted) return;
                    const coordsPos = view.posAtCoords({ x: clientX, y: clientY });
                    const pos =
                        typeof coordsPos === "number"
                            ? Math.max(0, Math.min(coordsPos, view.state.doc.length))
                            : view.state.doc.length;
                    const line = view.state.doc.lineAt(pos);
                    const needLead = pos > line.from && line.text.trim().length > 0 ? "\n\n" : "";
                    const payload = `${needLead}${inserted}\n`;
                    view.dispatch({
                        changes: { from: pos, to: pos, insert: payload },
                        selection: { anchor: pos + payload.length },
                        scrollIntoView: true,
                    });
                    view.focus();
                },
                setMarkdown: (next: string) => {
                    const view = viewRef.current;
                    if (!view) return;
                    lineBreak.current = sourceLineBreak(next);
                    if (readMarkdown() === next) return;
                    view.dispatch({
                        changes: { from: 0, to: view.state.doc.length, insert: next },
                    });
                },
                setJSON: (json: JSON) => {
                    const view = viewRef.current;
                    if (!view) return;
                    const next = getEditorHost().toMarkdown(json);
                    lineBreak.current = sourceLineBreak(next);
                    if (readMarkdown() === next) return;
                    view.dispatch({
                        changes: { from: 0, to: view.state.doc.length, insert: next },
                    });
                },
                scrollToAchor: (anchor: string) => {
                    const view = viewRef.current;
                    if (!view || !anchor) return;
                    const target = anchor.trim().toLowerCase();
                    const doc = view.state.doc;
                    for (let l = 1; l <= doc.lines; l++) {
                        const line = doc.line(l);
                        const m = line.text.match(/^#{1,6}\s+(.+)$/);
                        if (!m) continue;
                        const text = m[1].trim().toLowerCase();
                        const slug = text.replace(/\s+/g, "-");
                        if (text === target || slug === target) {
                            view.dispatch({
                                selection: { anchor: line.from },
                                effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 48 }),
                            });
                            return;
                        }
                    }
                },
                clear: () => {
                    const view = viewRef.current;
                    if (!view) return;
                    view.dispatch({
                        changes: { from: 0, to: view.state.doc.length, insert: "" },
                        selection: { anchor: 0 },
                    });
                },
                startStreamText: (position?: number) => {
                    const view = viewRef.current;
                    const streamId = `stream-${Date.now()}`;
                    const startPos =
                        typeof position === "number" && view
                            ? Math.max(0, Math.min(position, view.state.doc.length))
                            : (view?.state.selection.main.to ?? 0);
                    streamStateRef.current = {
                        isStreaming: true,
                        streamId,
                        startPosition: startPos,
                        accumulatedText: "",
                    };
                    return streamId;
                },
                appendStreamText: (text: string) => {
                    const view = viewRef.current;
                    if (!view || !text) return;
                    const st = streamStateRef.current;
                    const base = st.startPosition ?? view.state.selection.main.to;
                    const insertPos = Math.min(base + st.accumulatedText.length, view.state.doc.length);
                    st.accumulatedText += text;
                    view.dispatch({
                        changes: { from: insertPos, to: insertPos, insert: text },
                        selection: { anchor: insertPos + text.length },
                        scrollIntoView: true,
                    });
                },
                typeStreamText: async (text: string) => {
                    const view = viewRef.current;
                    if (!view || !text) return;
                    const st = streamStateRef.current;
                    const base = st.startPosition ?? view.state.selection.main.to;
                    const insertPos = Math.min(base + st.accumulatedText.length, view.state.doc.length);
                    st.accumulatedText += text;
                    view.dispatch({
                        changes: { from: insertPos, to: insertPos, insert: text },
                        selection: { anchor: insertPos + text.length },
                        scrollIntoView: true,
                    });
                },
                streamWords: async (text: string) => {
                    const view = viewRef.current;
                    if (!view || !text) return;
                    const chunks = text.match(/\S+\s*|\n/g) || [text];
                    for (const chunk of chunks) {
                        if (!viewRef.current) break;
                        const st = streamStateRef.current;
                        const base = st.startPosition ?? viewRef.current.state.selection.main.to;
                        const insertPos = Math.min(base + st.accumulatedText.length, viewRef.current.state.doc.length);
                        st.accumulatedText += chunk;
                        viewRef.current.dispatch({
                            changes: { from: insertPos, to: insertPos, insert: chunk },
                            selection: { anchor: insertPos + chunk.length },
                            scrollIntoView: true,
                        });
                        await new Promise((r) => window.setTimeout(r, 12));
                    }
                },
                endStreamText: () => {
                    streamStateRef.current = {
                        isStreaming: false,
                        streamId: null,
                        startPosition: null,
                        accumulatedText: "",
                    };
                },
                replaceStreamText: (newText: string) => {
                    const view = viewRef.current;
                    const st = streamStateRef.current;
                    if (!view || st.startPosition === null) return;
                    const from = Math.min(st.startPosition, view.state.doc.length);
                    const to = Math.min(from + st.accumulatedText.length, view.state.doc.length);
                    st.accumulatedText = newText;
                    view.dispatch({
                        changes: { from, to, insert: newText },
                        selection: { anchor: from + newText.length },
                    });
                },
                getStreamState: () => ({ ...streamStateRef.current }),
                getDom: () => containerRef.current,
                getSelectionRange: () => {
                    const range = viewRef.current?.state.selection.main;
                    return range ? { from: range.from, to: range.to } : null;
                },
                getSelectedText: () => {
                    const view = viewRef.current;
                    if (!view) return "";
                    const { from, to } = view.state.selection.main;
                    return view.state.doc.sliceString(from, to);
                },
                setCursorPosition: (position: number) => {
                    const view = viewRef.current;
                    if (!view) return;
                    const pos = Math.max(0, Math.min(position, view.state.doc.length));
                    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
                    view.focus();
                },
                insertMarkdownWithCursor: (inserted: string, cursorOffset?: number) => {
                    writeMarkdown(inserted, false, cursorOffset)?.focus();
                },
                replaceSelectionWithMarkdown: (inserted: string, cursorOffset?: number) => {
                    writeMarkdown(inserted, true, cursorOffset)?.focus();
                },
            }),
            [props.id],
        );

        const slots = editorViewState ? editorViewState.state.facet(shellSlots) : NO_SLOTS;

        const handleHostDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
            if (!effectiveReadonly || !props.allowDoubleClickToEdit) return;
            const target = e.target as HTMLElement | null;
            // 排除图片灯箱、音频播放器、复选框、折叠按钮、链接，避免误触发切编辑
            if (target?.closest('img, audio, input[type="checkbox"], button, a, [data-href]')) {
                return;
            }
            const view = viewRef.current;
            if (view) {
                // 只读期间缓存的缩放和行高可能已过时（白板缩放过，或卡片在全屏收回的动画里挂载）。
                // 先排一次测量，posAtCoords 会就地执行它，按当前布局换算，光标才会落在双击处。
                view.requestMeasure();
                const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
                pendingClickPosRef.current = typeof pos === "number" ? pos : null;
            }
            setInternalReadonly(false);
            onReadonlyChangeRef.current?.(false);
        };

        return (
            <div
                ref={containerRef}
                className={cn(
                    "pkmer-editor-box pkmer-editor-root pkmer-cm-editor relative flex flex-col w-full",
                    props.className,
                )}
                style={props.style}
                onDoubleClick={handleHostDoubleClick}
            >
                {/* 工具栏、浮层菜单等外壳：由安装的功能通过 shellSlot 提供，在编辑器获得实例后挂载 */}
                {editorViewState &&
                    slots
                        .filter((slot) => slot.placement === "top")
                        .map((slot) => (
                            <React.Fragment key={slot.id}>
                                {slot.render({ view: editorViewState, updateTick })}
                            </React.Fragment>
                        ))}

                <div
                    ref={hostRef}
                    className={cn(
                        effectiveReadonly
                            ? "pkmer-cm-host w-full cursor-default"
                            : "pkmer-cm-host min-h-[84px] flex-1 w-full cursor-text",
                        props.editorClassName,
                    )}
                />

                {editorViewState &&
                    slots
                        .filter((slot) => slot.placement !== "top")
                        .map((slot) => (
                            <React.Fragment key={slot.id}>
                                {slot.render({ view: editorViewState, updateTick })}
                            </React.Fragment>
                        ))}
            </div>
        );
    }),
);

/** 编辑态才安装的扩展：历史、占位符、自定义快捷键、默认按键与右键菜单入口。 */
function buildEditingExtrasExtensions(
    readOnly: boolean,
    placeholderText: string,
    getCustomShortcuts: () => PkmerEditorProps["customShortcuts"],
): Extension {
    if (readOnly) return [];

    const shortcutKeymap = keymap.of([
        {
            key: "Ctrl-Enter",
            run: () => {
                const fn = getCustomShortcuts()?.["Ctrl-Enter"] || getCustomShortcuts()?.["Mod-Enter"];
                if (!fn) return false;
                const res = fn();
                return res !== false;
            },
        },
        {
            key: "Mod-Enter",
            run: () => {
                const fn = getCustomShortcuts()?.["Mod-Enter"] || getCustomShortcuts()?.["Ctrl-Enter"];
                if (!fn) return false;
                const res = fn();
                return res !== false;
            },
        },
    ]);

    const extraShortcuts = Object.entries(getCustomShortcuts() || {})
        .filter(([k]) => k !== "Ctrl-Enter" && k !== "Mod-Enter")
        .map(([key]) => ({
            key: normalizeKeyForCm(key),
            run: () => {
                const fn = getCustomShortcuts()?.[key];
                if (!fn) return false;
                return fn() !== false;
            },
        }));

    return [
        history(),
        cmPlaceholder(placeholderText),
        shortcutKeymap,
        ...(extraShortcuts.length > 0 ? [keymap.of(extraShortcuts)] : []),
        // 代码块内的 Tab / Shift-Tab；列表、引用的 Tab 由各功能自己处理，它们会避开代码块
        codeIndentKeymap,
        editingKeys,
        EditorView.domEventHandlers({
            contextmenu(event, v) {
                if (event.defaultPrevented) return false;
                const target = event.target as HTMLElement | null;
                const sel = v.state.selection.main;
                const selectedText = sel.empty ? "" : v.state.doc.sliceString(sel.from, sel.to);
                const payload = {
                    from: sel.from,
                    to: sel.to,
                    selectedText,
                };
                if (!sel.empty) {
                    if (showEditorContextMenu({ scope: "selection", view: v, event, target, payload })) {
                        return true;
                    }
                }
                return showEditorContextMenu({ scope: "editor", view: v, event, target, payload });
            },
        }),
    ];
}

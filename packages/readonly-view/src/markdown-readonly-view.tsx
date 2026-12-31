import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { mdToHTMLWithTag } from "@pkmer/extension-md-to-html";
import {
    CALLOUT_FOLD_CHEVRON_SVG,
    formatDefaultCalloutTitle,
    renderCalloutIconSvg,
    resolveCalloutSpec,
} from "@pkmer/extension-callout";
import { paintFormula } from "@pkmer/extension-math";
import {
    cn,
    countMarkdownWords,
    extractMarkdownMetadata,
    getEditorHost,
    toggleMarkdownTaskAtIndex,
    type PkmerEditorRef,
} from "@pkmer/extension-core";

export interface MarkdownReadonlyViewProps {
    id?: string;
    /** 默认值：纯 Markdown 字符串；历史 JSON 由宿主注入的 toMarkdown 归一化 */
    defaultValue?: string | JSON | object;
    /** 受控值 */
    value?: string | JSON | object;
    className?: string;
    /** 兼容编辑器的 props：只读视图没有编辑区，忽略 */
    editorClassName?: string;
    style?: React.CSSProperties;
    onInit?: () => void;
    onChange?: () => void;
    onDestroy?: () => void;
    /** 待办勾选后触发；配置后只读视图里的待办可点击 */
    onTaskToggle?: () => void;
    /** 勾选回调的防抖毫秒数，默认 500 */
    taskToggleDebounceDelay?: number;
}

/**
 * 为 `@r4ai/remark-callout` 输出的标准 Callout DOM 注入与 Obsidian 1:1 对齐的图标、折叠箭与规范类名，
 * 支持 `<div data-callout>`、可折叠 `<details data-callout>`、嵌套 Callout 及 `[!type|icon]` 隐藏图标。
 */
function enhanceObsidianCalloutsHtml(html: string): string {
    if (!html || !html.includes("data-callout")) return html;
    if (typeof DOMParser === "undefined") return html;

    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const callouts = doc.querySelectorAll("[data-callout]");

        callouts.forEach((root) => {
            const rawAttr = root.getAttribute("data-callout-type") || root.getAttribute("data-callout") || "note";
            let rawType = rawAttr;
            let metadata = root.getAttribute("data-callout-metadata") || "";
            if (rawAttr.includes("|")) {
                const [t, ...rest] = rawAttr.split("|");
                rawType = t;
                if (!metadata) metadata = rest.join("|");
            }
            const spec = resolveCalloutSpec(rawType);
            root.classList.add("pkmer-callout");
            root.setAttribute("data-callout-type", rawType.trim().toLowerCase() || "note");
            root.setAttribute("data-callout-canonical", spec.canonical);
            if (metadata) {
                root.setAttribute("data-callout-metadata", metadata);
            }

            const titleEl = Array.from(root.children).find((el) => el.hasAttribute("data-callout-title")) as
                HTMLElement | undefined;
            if (titleEl && !titleEl.querySelector(".pkmer-callout-title-inner")) {
                titleEl.classList.add("pkmer-callout-title");
                const existingInner = titleEl.innerHTML.trim() || formatDefaultCalloutTitle(rawType);
                const hideIcon = metadata.split("|").some((m) => m.trim().toLowerCase() === "icon");
                const isFoldable = root.tagName.toLowerCase() === "details";

                const parts: string[] = [];
                if (!hideIcon) {
                    parts.push(`<span class="pkmer-callout-icon">${renderCalloutIconSvg(rawType)}</span>`);
                }
                parts.push(`<span class="pkmer-callout-title-inner">${existingInner}</span>`);
                if (isFoldable) {
                    parts.push(`<span class="pkmer-callout-fold">${CALLOUT_FOLD_CHEVRON_SVG}</span>`);
                }
                titleEl.innerHTML = parts.join("");
            }

            const bodyEl = Array.from(root.children).find((el) => el.hasAttribute("data-callout-body")) as
                HTMLElement | undefined;
            if (bodyEl) {
                bodyEl.classList.add("pkmer-callout-content");
            }
        });

        return doc.body.innerHTML;
    } catch {
        return html;
    }
}

/**
 * 将 Markdown 离线渲染为与 CM6 Live Preview 像素级一致的 HTML（含 KaTeX、圆角表格、Obsidian Callout 与交互式待办）。
 */
export function renderReadonlyMarkdownHtml(markdown: string, interactiveTasks: boolean): string {
    if (!markdown) return "";
    let html = mdToHTMLWithTag(markdown);

    // 为 GFM 表格包裹与 CM6 TableBlockEditorWidget 同款的圆角滚框
    html = html.replace(
        /<table(\b[^>]*)>([\s\S]*?)<\/table>/gi,
        '<div class="pkmer-readonly-table-wrap"><table$1>$2</table></div>',
    );

    // 注入 Obsidian 标准 Callout 图标与折叠指示器
    html = enhanceObsidianCalloutsHtml(html);

    if (interactiveTasks) {
        let taskIdx = 0;
        html = html.replace(
            /<input([^>]*type="checkbox"[^>]*?)\s*disabled(?:="[^"]*")?([^>]*?)>/gi,
            (_m, before: string, after: string) =>
                `<input${before} data-pkmer-task-index="${taskIdx++}" class="pkmer-readonly-task-checkbox cursor-pointer accent-brand"${after}>`,
        );
    }

    return html;
}

/**
 * 极轻只读 Markdown 视图（承接全部 `readonly={true}` 入口）：
 * - 零 CodeMirror / ProseKit 实例开销；
 * - 原生点击 checkbox 精准按索引翻转 Markdown 源码 `[ ]` ↔ `[x]` 并带防抖与卸载 flush 回调 `onTaskToggle`；
 * - 双击图片精准对齐全文索引派发全局灯箱事件；
 */
export const MarkdownReadonlyView = React.forwardRef<PkmerEditorRef, MarkdownReadonlyViewProps>(
    function MarkdownReadonlyView(props, ref) {
        const externalMd = useMemo(
            () => getEditorHost().toMarkdown(props.value !== undefined ? props.value : props.defaultValue),
            [props.value, props.defaultValue],
        );

        const [localMd, setLocalMd] = useState(externalMd);
        const latestMdRef = useRef(localMd);
        const containerRef = useRef<HTMLDivElement>(null);
        const toggleTimerRef = useRef<number | null>(null);
        const pendingToggleRef = useRef(false);
        const onTaskToggleRef = useRef(props.onTaskToggle);
        onTaskToggleRef.current = props.onTaskToggle;
        const onChangeRef = useRef(props.onChange);
        onChangeRef.current = props.onChange;

        useEffect(() => {
            setLocalMd(externalMd);
            latestMdRef.current = externalMd;
        }, [externalMd]);

        // 卸载前若仍有防抖中的待办勾选，立即 flush 持久化防止丢勾选状态
        useEffect(() => {
            return () => {
                if (toggleTimerRef.current !== null) {
                    window.clearTimeout(toggleTimerRef.current);
                    toggleTimerRef.current = null;
                }
                if (pendingToggleRef.current) {
                    pendingToggleRef.current = false;
                    onTaskToggleRef.current?.();
                }
            };
        }, []);

        useEffect(() => {
            props.onInit?.();
            return () => {
                props.onDestroy?.();
            };
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);

        const renderedHtml = useMemo(
            () => renderReadonlyMarkdownHtml(localMd, Boolean(props.onTaskToggle)),
            [localMd, props.onTaskToggle],
        );
        const markup = useMemo(() => ({ __html: renderedHtml }), [renderedHtml]);

        useEffect(() => {
            const container = containerRef.current;
            if (!container || !renderedHtml.includes("<math-")) return;
            // 只增强 Markdown 已解析的公式节点，不替换整张卡片或打断复选框与折叠状态。
            for (const node of container.querySelectorAll("math-inline, math-display")) {
                const block = node.localName === "math-display";
                const output = document.createElement(block ? "div" : "span");
                output.className = block ? "pkmer-readonly-math-block" : "pkmer-readonly-math-inline";
                paintFormula(output, node.textContent ?? "", block);
                node.replaceWith(output);
            }
        }, [renderedHtml]);

        const handleTaskCheckboxChange = (target: HTMLInputElement) => {
            const rawIdx = target.getAttribute("data-pkmer-task-index");
            if (rawIdx === null) return;
            const idx = Number(rawIdx);
            if (!Number.isFinite(idx)) return;

            const nextMd = toggleMarkdownTaskAtIndex(latestMdRef.current, idx);
            if (nextMd === latestMdRef.current) return;

            latestMdRef.current = nextMd;
            setLocalMd(nextMd);
            onChangeRef.current?.();

            if (onTaskToggleRef.current) {
                pendingToggleRef.current = true;
                if (toggleTimerRef.current !== null) {
                    window.clearTimeout(toggleTimerRef.current);
                }
                const delay = props.taskToggleDebounceDelay ?? 500;
                toggleTimerRef.current = window.setTimeout(() => {
                    toggleTimerRef.current = null;
                    pendingToggleRef.current = false;
                    onTaskToggleRef.current?.();
                }, delay);
            }
        };

        // 绑定原生 change 监听，确保 dangerouslySetInnerHTML 内注入的 checkbox 在所有浏览器与测试环境下 100% 可靠触发
        const handleTaskChangeRef = useRef(handleTaskCheckboxChange);
        handleTaskChangeRef.current = handleTaskCheckboxChange;

        useEffect(() => {
            const el = containerRef.current;
            if (!el) return;
            const onNativeChange = (ev: Event) => {
                const target = ev.target as HTMLInputElement | null;
                if (target && target.tagName === "INPUT" && target.type === "checkbox") {
                    handleTaskChangeRef.current(target);
                }
            };
            el.addEventListener("change", onNativeChange);
            return () => el.removeEventListener("change", onNativeChange);
        }, []);

        const handleContainerDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
            const target = e.target as HTMLElement | null;
            if (!target || target.tagName !== "IMG") return;
            const clickedImg = target as HTMLImageElement;
            const allImgs = Array.from(containerRef.current?.querySelectorAll("img") || []);
            const images = allImgs
                .filter((img) => Boolean(img.src))
                .map((img) => ({
                    src: img.src,
                    alt: img.alt || undefined,
                    title: img.title || undefined,
                }));
            const currentIndex = Math.max(
                0,
                images.findIndex((i) => i.src === clickedImg.src),
            );
            if (images.length > 0) {
                getEditorHost().previewImage({ images, currentIndex });
            }
        };

        useImperativeHandle(
            ref,
            (): PkmerEditorRef => ({
                getId: () => props.id || "pkmer-readonly",
                isFocused: false,
                focus: () => {},
                blur: () => {},
                destroy: () => {},
                getMarkdown: () => latestMdRef.current,
                getJSON: () => getEditorHost().fromMarkdown(latestMdRef.current) as unknown as JSON,
                getWordCount: () => countMarkdownWords(latestMdRef.current),
                getMetadata: () => extractMarkdownMetadata(latestMdRef.current) as any,
                insertMarkdown: () => {},
                insertMarkdownAtPosition: () => {},
                setMarkdown: (md: string) => {
                    latestMdRef.current = md;
                    setLocalMd(md);
                },
                setJSON: (json: JSON) => {
                    const md = getEditorHost().toMarkdown(json);
                    latestMdRef.current = md;
                    setLocalMd(md);
                },
                get metadata() {
                    return extractMarkdownMetadata(latestMdRef.current) as any;
                },
                scrollToAchor: (anchor: string) => {
                    const root = containerRef.current;
                    if (!root) return;
                    const headings = Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6"));
                    const normalized = anchor.trim().toLowerCase();
                    const hit = headings.find((h) => {
                        const txt = (h.textContent || "").trim().toLowerCase();
                        return txt === normalized || txt.replace(/\s+/g, "-") === normalized;
                    });
                    hit?.scrollIntoView({ behavior: "smooth", block: "start" });
                },
                clear: () => {
                    latestMdRef.current = "";
                    setLocalMd("");
                },
                startStreamText: () => "",
                appendStreamText: () => {},
                typeStreamText: async () => {},
                streamWords: async () => {},
                endStreamText: () => {},
                replaceStreamText: () => {},
                getStreamState: () => ({
                    isStreaming: false,
                    streamId: null,
                    startPosition: null,
                    accumulatedText: "",
                }),
                getDom: () => containerRef.current,
                getSelectedText: () => window.getSelection()?.toString() || "",
                setCursorPosition: () => {},
                insertMarkdownWithCursor: () => {},
                replaceSelectionWithMarkdown: () => {},
            }),
            [props.id],
        );

        return (
            <div
                ref={containerRef}
                className={cn(
                    "pkmer-editor-box pkmer-markdown-readonly max-w-none break-words",
                    props.className,
                    props.editorClassName,
                )}
                style={props.style}
                onDoubleClick={handleContainerDoubleClick}
                dangerouslySetInnerHTML={markup}
            />
        );
    },
);

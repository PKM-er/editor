import { Extension, StateEffect, StateField } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { htmlToMd as HtmlToMd } from "@pkmer/extension-html-to-md";
import { isEnglishLocale, showToast, ToastType } from "@pkmer/extension-core";

export interface UploadAndPasteCallbacks {
    uploadImage?: (file: File) => Promise<string>;
    uploadAudio?: (file: File) => Promise<string>;
    onFileUploadStart?: () => void;
    onFileUploadStop?: () => void;
    fetchlinkMetadata?: (url: string) => Promise<{
        url: string;
        title: string;
        desc: string;
        image: string;
        keywords: string[];
    }>;
    onUploadError?: (error: unknown) => void;
}

interface TrackedRange {
    id: string;
    from: number;
    to: number;
    placeholderText: string;
}

/** 上传失败：宿主提供了 onUploadError 就交给它，否则用编辑器轻提示报告。 */
function reportUploadError(view: EditorView, callbacks: UploadAndPasteCallbacks, error: unknown): void {
    if (callbacks.onUploadError) {
        callbacks.onUploadError(error);
        return;
    }
    const message = error instanceof Error ? error.message : "Image upload failed";
    showToast(view, message, ToastType.Error);
}

const addTrackedRange = StateEffect.define<TrackedRange>();
const removeTrackedRange = StateEffect.define<string>();

/**
 * 随文档变更动态 mapPos 跟踪异步上传图片 / 异步抓链接标题的区间，
 * 确保用户在异步等待期间继续在文档前后打字时，回填位置依然 100% 精准不错位。
 */
const trackedRangesField = StateField.define<TrackedRange[]>({
    create: () => [],
    update(ranges, tr) {
        let next = ranges.map((r) => ({
            ...r,
            from: tr.changes.mapPos(r.from, 1),
            to: tr.changes.mapPos(r.to, -1),
        }));
        for (const eff of tr.effects) {
            if (eff.is(addTrackedRange)) {
                next = [...next, eff.value];
            } else if (eff.is(removeTrackedRange)) {
                next = next.filter((r) => r.id !== eff.value);
            }
        }
        return next;
    },
});

const STRICT_URL_RE = /^https?:\/\/[^\s<>"{}|\\^`[\]]+$/i;

function isInsideCodeFence(view: EditorView, pos: number): boolean {
    const doc = view.state.doc;
    const targetLine = doc.lineAt(pos).number;
    let fenceChar: string | null = null;
    let fenceLen = 0;

    for (let l = 1; l <= targetLine; l++) {
        const trimmed = doc.line(l).text.trim();
        if (fenceChar === null) {
            const open = trimmed.match(/^([`~]{3,})([^\n]*)$/);
            if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
                fenceChar = open[1][0];
                fenceLen = open[1].length;
            }
        } else {
            const close = trimmed.match(/^([`~]{3,})$/);
            if (close && close[1][0] === fenceChar && close[1].length >= fenceLen) {
                fenceChar = null;
                fenceLen = 0;
            }
        }
    }
    return fenceChar !== null;
}

function isComplexHtml(html: string): boolean {
    return (
        html.includes("<table") ||
        html.includes("<img") ||
        html.includes("<h1") ||
        html.includes("<h2") ||
        html.includes("<h3") ||
        html.includes("<ul") ||
        html.includes("<ol") ||
        html.includes("<blockquote") ||
        html.includes("<pre") ||
        html.includes("<a ") ||
        html.includes("<strong") ||
        html.includes("<b") ||
        html.includes("<em")
    );
}

/**
 * 统一图片上传入口（供粘贴、拖拽、工具栏本地选图复用）：
 * - 绝不回退第三方公网临时站；
 * - 使用 trackedRangesField 动态跟踪占位符，上传完毕精准替换为永久 Markdown 图片并 revokeObjectURL；
 * - finally 保证 onFileUploadStop 必触发。
 */
export async function uploadAndInsertImageFile(
    view: EditorView,
    file: File,
    callbacks: UploadAndPasteCallbacks,
    insertAt?: { from: number; to: number },
): Promise<boolean> {
    if (!callbacks.uploadImage) {
        reportUploadError(
            view,
            callbacks,
            new Error(isEnglishLocale() ? "Image upload handler not configured" : "未配置图片上传服务"),
        );
        return false;
    }

    const blobUrl = URL.createObjectURL(file);
    const trackId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const uploadingAlt = isEnglishLocale() ? "Uploading..." : "上传中...";
    const placeholder = `![${uploadingAlt}](${blobUrl})`;
    // 工具栏默认在选区后追加。只有粘贴等显式指定范围的操作才可替换原文。
    const rangeTo = insertAt?.to ?? view.state.selection.main.to;
    const rangeFrom = insertAt?.from ?? rangeTo;
    const replacedText = view.state.doc.slice(rangeFrom, rangeTo);

    view.dispatch({
        changes: { from: rangeFrom, to: rangeTo, insert: placeholder },
        selection: { anchor: rangeFrom + placeholder.length },
        effects: addTrackedRange.of({
            id: trackId,
            from: rangeFrom,
            to: rangeFrom + placeholder.length,
            placeholderText: placeholder,
        }),
        scrollIntoView: true,
    });

    callbacks.onFileUploadStart?.();
    try {
        const finalUrl = await callbacks.uploadImage(file);
        if (!finalUrl || typeof finalUrl !== "string") {
            throw new Error("Empty upload URL");
        }
        if (view.dom.isConnected) {
            const tracked = view.state.field(trackedRangesField, false)?.find((r) => r.id === trackId);
            const finalMd = `![](${finalUrl})`;
            if (tracked && tracked.from >= 0 && tracked.to <= view.state.doc.length) {
                const currentSlice = view.state.doc.sliceString(tracked.from, tracked.to);
                if (currentSlice === placeholder) {
                    view.dispatch({
                        changes: { from: tracked.from, to: tracked.to, insert: finalMd },
                        effects: removeTrackedRange.of(trackId),
                    });
                } else {
                    view.dispatch({ effects: removeTrackedRange.of(trackId) });
                }
            }
        }
        return true;
    } catch (error) {
        reportUploadError(view, callbacks, error);
        // 仅回滚仍完整的占位符，保留异步上传期间的其他编辑。
        if (view.dom.isConnected) {
            const tracked = view.state.field(trackedRangesField, false)?.find((r) => r.id === trackId);
            if (tracked && tracked.from >= 0 && tracked.to <= view.state.doc.length) {
                const currentSlice = view.state.doc.sliceString(tracked.from, tracked.to);
                if (currentSlice === placeholder) {
                    view.dispatch({
                        changes: { from: tracked.from, to: tracked.to, insert: replacedText },
                        effects: removeTrackedRange.of(trackId),
                    });
                } else {
                    view.dispatch({ effects: removeTrackedRange.of(trackId) });
                }
            }
        }
        return false;
    } finally {
        URL.revokeObjectURL(blobUrl);
        callbacks.onFileUploadStop?.();
    }
}

// turndown 只在粘贴富文本时用到，不进首屏：编辑器获得焦点时预取，粘贴时多半已就绪。
let htmlToMd: typeof HtmlToMd | undefined;
let htmlToMdLoading: Promise<typeof HtmlToMd> | undefined;
function loadHtmlToMd() {
    return (htmlToMdLoading ??= import("@pkmer/extension-html-to-md").then(
        (mod) => (htmlToMd = mod.htmlToMd),
        (error) => {
            // 网络失败不缓存，下次聚焦或粘贴重试。
            htmlToMdLoading = undefined;
            throw error;
        },
    ));
}

function cleanPastedMarkdown(convert: typeof HtmlToMd, html: string) {
    return convert(html, true)
        .replace(/\r\n?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

export function createUploadAndPasteExtension(callbacksRef: { current: UploadAndPasteCallbacks }): Extension {
    const domHandlers = EditorView.domEventHandlers({
        focus() {
            void loadHtmlToMd().catch(() => undefined);
        },
        paste(event, view) {
            const clipboard = event.clipboardData;
            if (!clipboard) return false;

            const callbacks = callbacksRef.current;

            // 1. 优先处理粘贴的图片文件
            const imageFiles: File[] = [];
            for (const item of Array.from(clipboard.items || [])) {
                if (item.kind === "file" && item.type.startsWith("image/")) {
                    const file = item.getAsFile();
                    if (file) imageFiles.push(file);
                }
            }
            if (imageFiles.length > 0) {
                event.preventDefault();
                for (const file of imageFiles) {
                    void uploadAndInsertImageFile(view, file, callbacks, view.state.selection.main);
                }
                return true;
            }

            const plainText = clipboard.getData("text/plain") || "";
            const html = clipboard.getData("text/html") || "";
            const { from, to } = view.state.selection.main;

            // 2. 代码围栏内部粘贴一律走原生纯文本，绝不转换 HTML 或 URL
            if (isInsideCodeFence(view, from)) {
                return false;
            }

            // 3. 纯 HTTP(S) URL 粘贴：插入链接并异步抓取网页标题替换
            const trimmedPlain = plainText.trim();
            if (trimmedPlain && STRICT_URL_RE.test(trimmedPlain) && callbacks.fetchlinkMetadata) {
                event.preventDefault();
                const selectedLabel = from < to ? view.state.doc.sliceString(from, to).trim() : "";
                if (selectedLabel) {
                    // 已有选区：直接把选中文本包成 Markdown 链接 `[选中文字](url)`
                    const linked = `[${selectedLabel}](${trimmedPlain})`;
                    view.dispatch({
                        changes: { from, to, insert: linked },
                        selection: { anchor: from + linked.length },
                        scrollIntoView: true,
                    });
                    return true;
                }

                const trackId = `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                const initialMd = `[${trimmedPlain}](${trimmedPlain})`;
                view.dispatch({
                    changes: { from, to, insert: initialMd },
                    selection: { anchor: from + initialMd.length },
                    effects: addTrackedRange.of({
                        id: trackId,
                        from,
                        to: from + initialMd.length,
                        placeholderText: initialMd,
                    }),
                    scrollIntoView: true,
                });

                void callbacks
                    .fetchlinkMetadata(trimmedPlain)
                    .then((meta) => {
                        if (!meta?.title || !view.dom.isConnected) return;
                        const tracked = view.state.field(trackedRangesField, false)?.find((r) => r.id === trackId);
                        if (!tracked || tracked.from < 0 || tracked.to > view.state.doc.length) return;
                        if (view.state.doc.sliceString(tracked.from, tracked.to) !== initialMd) return;
                        const safeTitle = meta.title.replace(/[\[\]\r\n]/g, " ").trim();
                        if (!safeTitle) return;
                        const replaced = `[${safeTitle}](${trimmedPlain})`;
                        view.dispatch({
                            changes: { from: tracked.from, to: tracked.to, insert: replaced },
                            effects: removeTrackedRange.of(trackId),
                        });
                    })
                    .catch(() => {
                        if (view.dom.isConnected) {
                            view.dispatch({ effects: removeTrackedRange.of(trackId) });
                        }
                    });
                return true;
            }

            // 4. 外部富文本 HTML（不含显式 Callout 源码且确含结构标签）转清洁 Markdown
            const containsCallout = plainText.includes("> [!") && plainText.includes("]");
            if (html && !containsCallout && isComplexHtml(html)) {
                if (!htmlToMd) {
                    // 转换器还没加载完：先接管这次粘贴，加载后再插入；失败或转换为空时插入纯文本，与原生粘贴一致。
                    event.preventDefault();
                    const doc = view.state.doc;
                    void loadHtmlToMd()
                        .then(
                            (convert) => cleanPastedMarkdown(convert, html),
                            () => "",
                        )
                        .catch(() => "")
                        .then((md) => {
                            if (!view.dom.isConnected) return;
                            const insert = md || plainText;
                            if (!insert) return;
                            // 等待期间文档若已变化，原选区位置不再可靠，改为插在当前光标处。
                            const range = view.state.doc === doc ? { from, to } : view.state.selection.main;
                            view.dispatch({
                                changes: { from: range.from, to: range.to, insert },
                                selection: { anchor: range.from + insert.length },
                                scrollIntoView: true,
                                userEvent: "input.paste",
                            });
                        });
                    return true;
                }
                try {
                    const md = cleanPastedMarkdown(htmlToMd, html);
                    if (md) {
                        event.preventDefault();
                        view.dispatch({
                            changes: { from, to, insert: md },
                            selection: { anchor: from + md.length },
                            scrollIntoView: true,
                        });
                        return true;
                    }
                } catch {
                    // 回退原生纯文本粘贴
                }
            }

            return false;
        },

        drop(event, view) {
            const files = Array.from(event.dataTransfer?.files || []).filter((f) => f.type.startsWith("image/"));
            if (files.length === 0) return false;

            event.preventDefault();
            const dropPos = view.posAtCoords({ x: event.clientX, y: event.clientY });
            const pos = dropPos ?? view.state.selection.main.from;
            for (const file of files) {
                void uploadAndInsertImageFile(view, file, callbacksRef.current, { from: pos, to: pos });
            }
            return true;
        },
    });

    return [trackedRangesField, domHandlers];
}

import { EditorView, WidgetType } from "@codemirror/view";
import {
    getEditorHost,
    InternalBlockSync,
    isEnglishLocale,
    resolveLiveBlockRange,
    type ImagePreviewItem,
} from "@pkmer/extension-core";

export interface ParsedMarkdownImage {
    alt: string;
    src: string;
    title?: string;
    width: number | null;
    height: number | null;
}

/**
 * 解析 Obsidian / pkmer 图片语法：
 * `![alt|300x200](url)` / `![alt|300](url)` / `![alt|x200](url)` / `![300x200](url)` / `![alt](url)`
 */
export function parseMarkdownImageSyntax(raw: string): ParsedMarkdownImage | null {
    const match = raw.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (!match) return null;

    const rawAlt = match[1] || "";
    const src = match[2] || "";
    const title = match[3];
    if (!src) return null;

    let alt = rawAlt;
    let width: number | null = null;
    let height: number | null = null;

    const parseSizeToken = (token: string): boolean => {
        const trimmed = token.trim();
        const wh = trimmed.match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i);
        if (wh) {
            width = Math.min(1080, Math.round(Number(wh[1])));
            height = Math.min(1080, Math.round(Number(wh[2])));
            return true;
        }
        const wOnly = trimmed.match(/^(\d+(?:\.\d+)?)$/);
        if (wOnly) {
            width = Math.min(1080, Math.round(Number(wOnly[1])));
            return true;
        }
        const hOnly = trimmed.match(/^x(\d+(?:\.\d+)?)$/i);
        if (hOnly) {
            height = Math.min(1080, Math.round(Number(hOnly[1])));
            return true;
        }
        return false;
    };

    if (rawAlt.includes("|")) {
        const parts = rawAlt.split("|");
        const last = parts[parts.length - 1];
        if (parseSizeToken(last)) {
            alt = parts.slice(0, -1).join("|").trim();
        }
    } else if (parseSizeToken(rawAlt)) {
        alt = "";
    }

    return { alt, src, title, width, height };
}

export function serializeMarkdownImage(info: ParsedMarkdownImage): string {
    const w = info.width && info.width > 0 ? Math.round(info.width) : null;
    const h = info.height && info.height > 0 ? Math.round(info.height) : null;
    let sizeToken = "";
    if (w && h) sizeToken = `${w}x${h}`;
    else if (w) sizeToken = String(w);
    else if (h) sizeToken = `x${h}`;

    const altPart = sizeToken ? (info.alt ? `${info.alt}|${sizeToken}` : sizeToken) : info.alt;
    const titlePart = info.title ? ` "${info.title}"` : "";
    return `![${altPart}](${info.src}${titlePart})`;
}

/**
 * 收集当前 Markdown 文档中的全部图片并精准对齐当前图片索引，交给宿主打开预览（如灯箱）。
 */
function openLightboxForImage(view: EditorView, currentSrc: string, currentFrom: number) {
    const fullText = view.state.doc.toString();
    const imageRe = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
    const images: ImagePreviewItem[] = [];
    let currentIndex = 0;
    let found = false;

    for (const m of fullText.matchAll(imageRe)) {
        const parsed = parseMarkdownImageSyntax(m[0]);
        if (!parsed || isAudioMarkdownMedia(parsed) || isVideoMarkdownMedia(parsed)) continue;
        const pos = m.index ?? -1;
        if (!found && (pos === currentFrom || (Math.abs(pos - currentFrom) <= 2 && parsed.src === currentSrc))) {
            currentIndex = images.length;
            found = true;
        }
        images.push({ src: parsed.src, alt: parsed.alt, title: parsed.title });
    }

    if (!found) {
        const fallbackIdx = images.findIndex((i) => i.src === currentSrc);
        if (fallbackIdx >= 0) {
            currentIndex = fallbackIdx;
        } else {
            images.push({ src: currentSrc });
            currentIndex = images.length - 1;
        }
    }

    getEditorHost().previewImage({ images, currentIndex });
}

const AUDIO_SRC_RE = /\.(m4a|aac|mp3|wav|ogg|opus|caf)(?:$|[?#])/i;
const VIDEO_SRC_RE = /\.(mp4|m4v|mov)(?:$|[?#])/i;
const WEBM_SRC_RE = /\.webm(?:$|[?#])/i;
const VOICE_ALT_RE = /^(录音|録音|voice\b|audio\b|recording\b)/i;
const VIDEO_ALT_RE = /^(录屏|视频|video\b|screen\b)/i;

export function isAudioMarkdownMedia(parsed: ParsedMarkdownImage): boolean {
    const src = parsed.src;
    const lower = src.toLowerCase();
    const alt = parsed.alt.trim();
    if (lower.includes("/pkmer-audio/") || /^pkmer-media:rec_/i.test(lower)) return true;
    if (AUDIO_SRC_RE.test(lower)) return true;
    if (
        VOICE_ALT_RE.test(alt) &&
        (lower.includes("/pkmer-video/") || WEBM_SRC_RE.test(lower) || lower.endsWith(".mp4"))
    ) {
        return true;
    }
    if (
        WEBM_SRC_RE.test(lower) &&
        !lower.includes("/pkmer-video/") &&
        !/^pkmer-media:vid_/i.test(lower) &&
        !VIDEO_ALT_RE.test(alt)
    ) {
        return true;
    }
    if (lower.startsWith("blob:") && VOICE_ALT_RE.test(alt)) return true;
    return false;
}

export function isVideoMarkdownMedia(parsed: ParsedMarkdownImage): boolean {
    if (isAudioMarkdownMedia(parsed)) return false;
    const src = parsed.src;
    const lower = src.toLowerCase();
    const alt = parsed.alt.trim();
    if (VIDEO_SRC_RE.test(lower)) return true;
    if (lower.includes("/pkmer-video/")) return true;
    if (/^pkmer-media:vid_/i.test(lower)) return true;
    if (WEBM_SRC_RE.test(lower)) return true;
    if (lower.startsWith("blob:") && VIDEO_ALT_RE.test(alt)) return true;
    return false;
}

/**
 * 自研图片、语音与视频媒体 Live Preview Widget：
 * - 视频（`.mp4/.mov/.m4v/.webm` 及桌面端 `pkmer-media:VID_`）渲染为内联 `<video controls>` 卡片；
 * - 音频（`.m4a/.webm/.mp3/.wav/.ogg/.opus` 及移动端 `pkmer-media:REC_`）自动渲染为跨端统一暖墨内联音频播放器；
 * - 图片支持 `![alt|WxH](url)` 尺寸渲染、右下角拖拽缩放手柄与双击灯箱。
 */
export class ImageLiveWidget extends WidgetType {
    constructor(
        readonly parsed: ParsedMarkdownImage,
        readonly raw: string,
        readonly from: number,
        readonly to: number,
        readonly isBlock: boolean,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: ImageLiveWidget): boolean {
        return (
            other.raw === this.raw &&
            other.from === this.from &&
            other.to === this.to &&
            other.isBlock === this.isBlock &&
            other.readOnly === this.readOnly
        );
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();

        // 跨端录屏/视频内联播放器（与桌面端 `![录屏 0:12](url)` 100% 互通）
        if (isVideoMarkdownMedia(this.parsed)) {
            const wrapper = document.createElement("div");
            wrapper.className = "pkmer-cm-video-block my-2 flex items-start";
            const card = document.createElement("div");
            card.className =
                "group relative w-full max-w-lg overflow-hidden rounded-xl border border-border/75 bg-muted/30 shadow-2xs";

            const header = document.createElement("div");
            header.className =
                "flex items-center gap-2 border-b border-border/50 px-3 py-1.5 text-xs text-muted-foreground";
            header.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>';
            const title = document.createElement("span");
            title.className = "truncate font-medium text-foreground";
            title.textContent = this.parsed.alt || (isEn ? "Screen Recording" : "录屏视频");
            header.appendChild(title);
            card.appendChild(header);

            if (this.parsed.src.startsWith("pkmer-media:")) {
                const pending = document.createElement("div");
                pending.className = "px-3 py-4 text-xs text-muted-foreground";
                pending.textContent = isEn
                    ? "Saved locally · will upload when online"
                    : "已离线暂存本地，恢复网络后自动上传播放";
                card.appendChild(pending);
            } else {
                const video = document.createElement("video");
                video.controls = true;
                video.playsInline = true;
                video.preload = "metadata";
                video.src = this.parsed.src;
                video.className = "block max-h-[360px] w-full bg-black/90 object-contain";
                card.appendChild(video);
            }

            if (!this.readOnly) {
                const editVideoBtn = document.createElement("button");
                editVideoBtn.type = "button";
                editVideoBtn.textContent = isEn ? "Edit" : "编辑";
                editVideoBtn.className =
                    "absolute right-2 top-1.5 rounded bg-background/85 px-1.5 py-0.5 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-foreground border border-border/60";
                editVideoBtn.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const range = resolveLiveBlockRange(view, wrapper, this.raw, this.from, this.to);
                    const target = range ? range.from + 2 : this.from;
                    view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
                    view.focus();
                });
                card.appendChild(editVideoBtn);
            }

            wrapper.appendChild(card);
            return wrapper;
        }

        // 跨端语音/录音内联播放器（与 Android / iOS / Desktop `![录音 0:19](url)` 100% 互通）
        if (isAudioMarkdownMedia(this.parsed)) {
            const wrapper = document.createElement("div");
            wrapper.className = "pkmer-cm-audio-block flex items-center";
            const card = document.createElement("div");
            card.className =
                "group relative flex w-full max-w-md items-center gap-2.5 rounded-xl border border-border/75 bg-muted/35 px-3 py-2 shadow-2xs";

            const icon = document.createElement("span");
            icon.className =
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-muted/85 text-brand-ink dark:bg-brand/20 dark:text-brand";
            icon.innerHTML =
                '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';

            const body = document.createElement("div");
            body.className = "min-w-0 flex-1 space-y-1";

            const title = document.createElement("div");
            title.className = "truncate text-xs font-medium text-foreground";
            title.textContent = this.parsed.alt || (isEn ? "Voice Note" : "语音记录");

            if (this.parsed.src.startsWith("pkmer-media:")) {
                const pending = document.createElement("div");
                pending.className = "text-[11px] text-muted-foreground";
                pending.textContent = isEn
                    ? "Saved locally · will upload when online"
                    : "已离线暂存本地，恢复网络后自动上传播放";
                body.append(title, pending);
            } else {
                const audio = document.createElement("audio");
                audio.controls = true;
                audio.preload = "metadata";
                audio.src = this.parsed.src;
                audio.className = "h-8 w-full max-w-full";
                body.append(title, audio);
            }

            card.append(icon, body);

            if (!this.readOnly) {
                const editAudioBtn = document.createElement("button");
                editAudioBtn.type = "button";
                editAudioBtn.textContent = isEn ? "Edit" : "编辑";
                editAudioBtn.className =
                    "absolute right-2 top-2 rounded bg-background/85 px-1.5 py-0.5 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-foreground border border-border/60";
                editAudioBtn.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const range = resolveLiveBlockRange(view, wrapper, this.raw, this.from, this.to);
                    const target = range ? range.from + 2 : this.from;
                    view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
                    view.focus();
                });
                card.appendChild(editAudioBtn);
            }

            wrapper.appendChild(card);
            return wrapper;
        }

        const wrapper = document.createElement(this.isBlock ? "div" : "span");
        wrapper.className = this.isBlock
            ? "pkmer-cm-image-block my-2 flex items-start"
            : "pkmer-cm-image-inline inline-flex align-middle my-1";

        const frame = document.createElement("div");
        frame.className =
            "group relative inline-flex max-w-full items-center justify-center overflow-hidden rounded-lg border border-border/50 bg-muted/20";
        // 虚拟列表在图片下载前就会测量卡片。让外框独立于图片自然尺寸，避免回滚时跳动。
        const { width, height } = this.parsed;
        const frameWidth = width || (height ? Math.round((height * 4) / 3) : this.isBlock ? 400 : 160);
        frame.style.width = `${frameWidth}px`;
        frame.style.aspectRatio = width && height ? `${width} / ${height}` : "4 / 3";
        if (!width && height) frame.style.height = `${height}px`;
        if (!height) frame.style.maxHeight = "480px";
        if (!this.isBlock) wrapper.style.maxWidth = "100%";

        const img = document.createElement("img");
        img.alt = this.parsed.alt || "";
        if (this.parsed.title) img.title = this.parsed.title;
        img.referrerPolicy = "no-referrer";
        img.loading = "lazy";
        img.decoding = "async";
        if (width) img.width = width;
        if (height) img.height = height;
        img.className =
            "absolute inset-0 h-full w-full rounded-lg select-none cursor-zoom-in motion-safe:transition-opacity opacity-0";
        img.style.objectFit = width || height ? "contain" : "scale-down";

        const errorBox = document.createElement("button");
        errorBox.type = "button";
        errorBox.className =
            "absolute inset-0 hidden items-center justify-center text-xs text-muted-foreground hover:text-foreground";
        errorBox.textContent = isEn ? "Image failed to load · Retry" : "图片加载失败 · 重试";

        const load = () => {
            frame.setAttribute("aria-busy", "true");
            img.classList.add("opacity-0");
            errorBox.classList.add("hidden");
            errorBox.classList.remove("flex");
            img.src = this.parsed.src;
        };
        img.addEventListener("load", () => {
            frame.setAttribute("aria-busy", "false");
            img.classList.remove("opacity-0");
        });
        img.addEventListener("error", () => {
            frame.setAttribute("aria-busy", "false");
            errorBox.classList.remove("hidden");
            errorBox.classList.add("flex");
        });
        errorBox.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            load();
        });
        load();

        img.addEventListener("dblclick", (e) => {
            e.preventDefault();
            e.stopPropagation();
            openLightboxForImage(view, this.parsed.src, this.from);
        });

        // 右上角：点击进入该行编辑图片 Markdown
        const editSrcBtn = document.createElement("button");
        editSrcBtn.type = "button";
        editSrcBtn.textContent = isEn ? "Edit" : "编辑";
        editSrcBtn.className =
            "absolute right-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[11px] text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/75";
        editSrcBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const range = resolveLiveBlockRange(view, wrapper, this.raw, this.from, this.to);
            const target = range ? range.from + 2 : this.from;
            view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
            view.focus();
        });

        // 右下角：拖拽缩放手柄（实时调整宽高并写回 `![alt|WxH](url)`）
        const resizeHandle = document.createElement("div");
        resizeHandle.title = isEn ? "Drag to resize" : "拖拽缩放图片";
        resizeHandle.className =
            "absolute bottom-1 right-1 h-4 w-4 cursor-nwse-resize rounded bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center";
        resizeHandle.innerHTML =
            '<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M9 1L1 9M9 5L5 9" stroke="white" stroke-width="1.4" stroke-linecap="round"/></svg>';

        let currentRaw = this.raw;
        let currentFrom = this.from;
        let currentTo = this.to;

        resizeHandle.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();

            const startX = e.clientX;
            // 编辑器可能位于缩放容器中（如白板），屏幕像素与 CSS 像素之比即缩放倍数。
            // 宽高取 CSS 像素，拖动距离按倍数换算，图片才会跟住指针。
            const rect = frame.getBoundingClientRect();
            const scale = rect.width > 0 && frame.offsetWidth > 0 ? rect.width / frame.offsetWidth : 1;
            const startW = frame.offsetWidth || img.naturalWidth || 320;
            const startH = frame.offsetHeight || img.naturalHeight || 200;
            const ratio = startW > 0 && startH > 0 ? startH / startW : 0.75;

            let latestW = Math.round(startW);
            let latestH = Math.round(startH);

            const onMove = (moveEv: MouseEvent) => {
                const dx = (moveEv.clientX - startX) / scale;
                latestW = Math.max(60, Math.min(1080, Math.round(startW + dx)));
                latestH = Math.max(40, Math.min(1080, Math.round(latestW * ratio)));
                frame.style.width = `${latestW}px`;
                frame.style.height = `${latestH}px`;
                frame.style.removeProperty("max-height");
                img.style.objectFit = "contain";
            };

            const onUp = () => {
                window.removeEventListener("mousemove", onMove);
                window.removeEventListener("mouseup", onUp);
                const nextRaw = serializeMarkdownImage({
                    ...this.parsed,
                    width: latestW,
                    height: latestH,
                });
                if (nextRaw === currentRaw) return;
                const range = resolveLiveBlockRange(view, wrapper, currentRaw, currentFrom, currentTo);
                if (!range) return;
                currentRaw = nextRaw;
                currentFrom = range.from;
                currentTo = range.from + nextRaw.length;
                view.dispatch({
                    changes: { from: range.from, to: range.to, insert: nextRaw },
                    annotations: InternalBlockSync.of("image-resize"),
                });
            };

            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
        });

        if (this.readOnly) {
            frame.append(img, errorBox);
        } else {
            frame.append(img, errorBox, editSrcBtn, resizeHandle);
        }
        wrapper.appendChild(frame);
        return wrapper;
    }

    ignoreEvent(event: Event): boolean {
        return event.type !== "dragstart";
    }
}

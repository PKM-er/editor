import type { Image, Root } from "mdast";
import { visit } from "unist-util-visit";

/**
 * 解析维度字符串，支持以下格式：
 * - "w x h" (如 "300 x 200", "300x200")
 * - "w" (如 "300")
 * - "x h" (如 "x 200", "x200")
 *
 * @param str 维度字符串
 * @returns 解析结果，包含 width 和/或 height；无法解析返回 null
 */
function parseDimensions(str: string): { width?: string; height?: string } | null {
    const trimmed = str.trim();

    // "w x h" 格式
    let match = trimmed.match(/^(\d+)\s*x\s*(\d+)$/);
    if (match) return { width: match[1], height: match[2] };

    // "x h" 格式（仅高度）
    match = trimmed.match(/^x\s*(\d+)$/);
    if (match) return { height: match[1] };

    // "w" 格式（仅宽度，必须是纯数字）
    match = trimmed.match(/^(\d+)$/);
    if (match) return { width: match[1] };

    return null;
}

/**
 * 解析图片 alt 文本，提取 alt 文本和维度信息。
 *
 * 支持的格式：
 * - "alt"                → alt="alt"
 * - "w x h"              → alt="", width=w, height=h
 * - "w"                  → alt="", width=w（仅当 w 为纯数字时）
 * - "x h"                → alt="", height=h
 * - "alt|w x h"          → alt="alt", width=w, height=h
 * - "alt|w"              → alt="alt", width=w
 * - "alt|x h"            → alt="alt", height=h
 *
 * @param alt 原始 alt 文本
 * @returns 解析结果
 */
export function parseImageAlt(alt: string): {
    alt: string;
    width?: string;
    height?: string;
} {
    const pipeIndex = alt.indexOf("|");

    if (pipeIndex !== -1) {
        const altText = alt.substring(0, pipeIndex);
        const dimStr = alt.substring(pipeIndex + 1);
        const dims = parseDimensions(dimStr);
        if (dims) {
            return { alt: altText, ...dims };
        }
        // 管道符后面不是合法的维度，保留完整 alt
        return { alt };
    }

    // 没有管道符，检查整个 alt 是否为维度
    const dims = parseDimensions(alt);
    if (dims) {
        return { alt: "", ...dims };
    }

    return { alt };
}

const VIDEO_URL_RE = /\.(mp4|m4v|mov)(?:$|[?#])/i;
const AUDIO_URL_RE = /\.(m4a|aac|mp3|wav|ogg|opus|caf)(?:$|[?#])/i;
const WEBM_URL_RE = /\.webm(?:$|[?#])/i;
const VOICE_ALT_RE = /^(录音|録音|voice\b|audio\b|recording\b)/i;
const VIDEO_ALT_RE = /^(录屏|视频|video\b|screen\b)/i;

function isAudioNode(url: string, alt: string): boolean {
    const lower = url.toLowerCase();
    const trimmedAlt = alt.trim();
    if (lower.includes("/pkmer-audio/") || AUDIO_URL_RE.test(lower)) {
        return true;
    }
    if (
        VOICE_ALT_RE.test(trimmedAlt) &&
        (lower.includes("/pkmer-video/") ||
            WEBM_URL_RE.test(lower) ||
            lower.endsWith(".mp4") ||
            lower.startsWith("blob:"))
    ) {
        return true;
    }
    if (WEBM_URL_RE.test(lower) && !lower.includes("/pkmer-video/") && !VIDEO_ALT_RE.test(trimmedAlt)) {
        return true;
    }
    return false;
}

function isVideoNode(url: string, alt: string): boolean {
    if (isAudioNode(url, alt)) return false;
    const lower = url.toLowerCase();
    const trimmedAlt = alt.trim();
    if (lower.includes("/pkmer-video/") || VIDEO_URL_RE.test(lower) || WEBM_URL_RE.test(lower)) {
        return true;
    }
    return lower.startsWith("blob:") && VIDEO_ALT_RE.test(trimmedAlt);
}

/**
 * 遍历 mdast 树，处理所有 image 节点：
 * - 音频/视频附件转换为原生 `<audio>` / `<video>` 标签以便静态 HTML 渲染可播放；
 * - 图片节点将 alt 中的维度信息提取到 hProperties。
 */
export function transformImages(tree: Root): void {
    visit(tree, "image", (node: Image) => {
        const url = node.url || "";
        const alt = node.alt || "";
        const lower = url.toLowerCase();
        if (!lower.startsWith("pkmer-media:")) {
            if (isAudioNode(url, alt)) {
                if (!node.data) node.data = {};
                node.data.hName = "audio";
                node.data.hProperties = {
                    src: url,
                    controls: true,
                    preload: "metadata",
                    "aria-label": alt || "Audio",
                    className: ["pkmer-md-audio", "max-w-full"],
                };
                return;
            }
            if (isVideoNode(url, alt)) {
                if (!node.data) node.data = {};
                node.data.hName = "video";
                node.data.hProperties = {
                    src: url,
                    controls: true,
                    playsInline: true,
                    preload: "metadata",
                    className: ["pkmer-md-video", "max-w-full", "rounded-lg"],
                };
                return;
            }
        }

        if (!node.alt) return;

        const parsed = parseImageAlt(node.alt);

        // 没有解析出维度信息，无需处理
        if (!parsed.width && !parsed.height) return;

        // 更新 alt 文本
        node.alt = parsed.alt;

        // 将维度注入 hProperties，以便 remark-rehype 转换为 HTML 属性
        if (!node.data) node.data = {};
        if (!node.data.hProperties) node.data.hProperties = {};

        const hProps = node.data.hProperties as Record<string, string>;
        if (parsed.width) hProps.width = parsed.width;
        if (parsed.height) hProps.height = parsed.height;
    });
}

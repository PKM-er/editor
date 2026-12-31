import { TAG_PATTERN } from "../constants/tag";

export interface MarkdownMetadata {
    tags: string[];
    bookmarks: Array<{ url: string; title: string; image: string }>;
    images: Array<{ url: string; title: string; id: string }>;
    tasks: number;
}

/**
 * 去除 Markdown 代码围栏与行内代码段，避免将代码里的 #tag / [ ] / ![](url) 误计入元数据。
 */
function stripCodeRegions(markdown: string): string {
    const lines = (markdown || "").replace(/\r\n?/g, "\n").split("\n");
    let fenceChar: string | null = null;
    let fenceLen = 0;
    const kept: string[] = [];

    for (const line of lines) {
        const trimmed = line.trim();
        if (fenceChar === null) {
            const open = trimmed.match(/^([`~]{3,})([^\n]*)$/);
            if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
                fenceChar = open[1][0];
                fenceLen = open[1].length;
                kept.push("");
                continue;
            }
            // 移除行内代码片段
            kept.push(line.replace(/`+[^`]*`+/g, ""));
        } else {
            const close = trimmed.match(/^([`~]{3,})$/);
            if (close && close[1][0] === fenceChar && close[1].length >= fenceLen) {
                fenceChar = null;
                fenceLen = 0;
            }
            kept.push("");
        }
    }
    return kept.join("\n");
}

/**
 * 直接从纯 Markdown 字符串提取标签、图片、链接书签与待办数量（零 ProseMirror 依赖）。
 */
export function extractMarkdownMetadata(markdown: string): MarkdownMetadata {
    const clean = stripCodeRegions(markdown || "");

    const tagSet = new Set<string>();
    TAG_PATTERN.lastIndex = 0;
    for (const match of clean.matchAll(TAG_PATTERN)) {
        const tag = match[0].slice(1).trim();
        if (tag) tagSet.add(tag);
    }

    const images: Array<{ url: string; title: string; id: string }> = [];
    const seenImages = new Set<string>();
    const nonImageMediaRe = /\.(m4a|aac|mp3|wav|ogg|opus|webm|caf|mp4|m4v|mov)(?:$|[?#])/i;
    const mediaAltRe = /^(录音|録音|录屏|视频|voice\b|audio\b|recording\b|video\b|screen\b)/i;
    const imageRe = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
    for (const match of clean.matchAll(imageRe)) {
        const alt = match[1] || "";
        const url = match[2] || "";
        const title = match[3] || alt;
        const lower = url.toLowerCase();
        const isMedia =
            lower.includes("/pkmer-audio/") ||
            lower.includes("/pkmer-video/") ||
            lower.startsWith("pkmer-media:rec_") ||
            lower.startsWith("pkmer-media:vid_") ||
            nonImageMediaRe.test(lower) ||
            (lower.startsWith("blob:") && mediaAltRe.test(alt.trim()));
        if (url && !isMedia && !seenImages.has(url)) {
            seenImages.add(url);
            images.push({ url, title, id: "" });
        }
    }

    const bookmarks: Array<{ url: string; title: string; image: string }> = [];
    const seenLinks = new Set<string>();
    const linkRe = /(?<!!)\[([^\]]*)\]\((https?:\/\/[^)\s]+)(?:\s+"([^"]*)")?\)/g;
    for (const match of clean.matchAll(linkRe)) {
        const label = match[1] || "";
        const url = match[2] || "";
        const title = match[3] || label || url;
        if (url && !seenLinks.has(url)) {
            seenLinks.add(url);
            bookmarks.push({ url, title, image: "" });
        }
    }

    const taskMatches = clean.match(/^\s*(?:>\s*)*[-*+]\s+\[[ xX]\]/gm);

    return {
        tags: Array.from(tagSet),
        bookmarks,
        images,
        tasks: taskMatches ? taskMatches.length : 0,
    };
}

/**
 * 统计中英文混排字数（剥离基础 Markdown 标记符号，中文逐字计数、英文按词计数）。
 */
export function countMarkdownWords(markdown: string): number {
    if (!markdown) return 0;
    const plain = markdown
        .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|\n?```/g, ""))
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/[#>*_`~=-]/g, " ");

    const cjkMatches = plain.match(/[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/g);
    const cjkCount = cjkMatches ? cjkMatches.length : 0;
    const withoutCjk = plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/g, " ");
    const nonCjkWords = withoutCjk
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0).length;

    return cjkCount + nonCjkWords;
}

/**
 * 按文档中非代码块的 task checkbox 序号（0-based）精准翻转 `[ ]` ↔ `[x]`，
 * 返回翻转后的全新 Markdown 字符串，100% 保持原文档其余字符一字不变。
 */
export function toggleMarkdownTaskAtIndex(markdown: string, targetIndex: number): string {
    if (!markdown || targetIndex < 0) return markdown;
    const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
    const lines = markdown.split(/\r?\n/);

    let fenceChar: string | null = null;
    let fenceLen = 0;
    let taskCounter = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (fenceChar === null) {
            const open = trimmed.match(/^([`~]{3,})([^\n]*)$/);
            if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
                fenceChar = open[1][0];
                fenceLen = open[1].length;
                continue;
            }
        } else {
            const close = trimmed.match(/^([`~]{3,})$/);
            if (close && close[1][0] === fenceChar && close[1].length >= fenceLen) {
                fenceChar = null;
                fenceLen = 0;
            }
            continue;
        }

        const taskMatch = line.match(/^(\s*(?:>\s*)*(?:[-*+]|\d+\.)\s+\[)([ xX])(\](?:\s|$).*)$/);
        if (taskMatch) {
            if (taskCounter === targetIndex) {
                const nextMark = taskMatch[2] === " " ? "x" : " ";
                lines[i] = `${taskMatch[1]}${nextMark}${taskMatch[3]}`;
                return lines.join(eol);
            }
            taskCounter++;
        }
    }

    return markdown;
}

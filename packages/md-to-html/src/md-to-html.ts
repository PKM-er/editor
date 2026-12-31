import { unified } from "unified";

import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkMath from "remark-math";
import rehypeStringify from "rehype-stringify";
import remarkRehype from "remark-rehype";
import remarkCallout from "@r4ai/remark-callout";
import { remarkMark } from "./plugins/mark";
import { remarkImage } from "./plugins/image";
// import rehypeUnwrapImages from "rehype-unwrap-images";
import remarkBreaks from "remark-breaks";
import remarkEmoji from "remark-emoji";
import rehypeMath from "./plugins/rehype-math";
import { removeBlankLinesOutsideFences } from "./markdown-helper";
import { normalizeCalloutHTML } from "./html-helper";
import remarkTag from "./plugins/remark-tag";

const TAGNAMES = [
    ...(defaultSchema.tagNames ?? []),
    "iframe",
    "video",
    "audio",
    "source",
    "canvas",
    "embed",
    "object",
    "svg",
    "form",
    "input",
    "select",
    "textarea",
    "button",
    // 其他常见标签
    "div",
    "span",
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "br",
    "hr",
    "a",
    "img",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "math-inline",
    "math-display",
    "code",
    "pre",
    "ul",
    "ol",
    "li",
    "blockquote",
    "strong",
    "em",
    "mark",
];

const SANITIZE_OPTIONS = {
    tagNames: TAGNAMES,
    attributes: {
        ...defaultSchema.attributes,
        "*": ["className", "data*", "aria*"],
        a: ["href", "title", "target", "rel"],
        img: ["src", "alt", "title", "width", "height"],
        video: ["src", "controls", "playsInline", "preload", "poster", "width", "height", "muted"],
        audio: ["src", "controls", "preload"],
        source: ["src", "type"],
        th: [...(defaultSchema.attributes?.th ?? []), "align"],
        td: [...(defaultSchema.attributes?.td ?? []), "align"],
        iframe: ["src", "width", "height", "frameBorder", "allowFullScreen"],
        input: ["type", "name", "value", "checked", "disabled"],
        div: [
            ...(defaultSchema.attributes?.div ?? []),
            "dataCallout",
            "dataCalloutType",
            "dataCalloutTitle",
            "dataCalloutBody",
        ],
    },
};

// 冻结复用 unified 管线单例，避免每张卡片渲染重复组装 14 个 remark/rehype 插件
const baseProcessor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMark)
    .use(remarkImage)
    .use(remarkMath)
    .use(remarkBreaks)
    .use(remarkCallout)
    .use(remarkEmoji)
    .use(remarkRehype, { allowDangerousHtml: true, passThrough: [] })
    .use(rehypeMath)
    .use(rehypeRaw)
    .use(rehypeSanitize, SANITIZE_OPTIONS)
    .use(rehypeStringify)
    .freeze();

const tagProcessor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMark)
    .use(remarkImage)
    .use(remarkMath)
    .use(remarkBreaks)
    .use(remarkCallout)
    .use(remarkEmoji)
    .use(remarkTag)
    .use(remarkRehype, { allowDangerousHtml: true, passThrough: [] })
    .use(rehypeMath)
    .use(rehypeRaw)
    .use(rehypeSanitize, SANITIZE_OPTIONS)
    .use(rehypeStringify)
    .freeze();

const HTML_CACHE_MAX = 500;
const HTML_CACHE_MAX_INPUT_LEN = 20_000;
const baseHtmlCache = new Map<string, string>();
const tagHtmlCache = new Map<string, string>();

function getCachedHtml(cache: Map<string, string>, key: string): string | undefined {
    const hit = cache.get(key);
    if (hit !== undefined) {
        // 刷新 LRU 热度
        cache.delete(key);
        cache.set(key, hit);
    }
    return hit;
}

function setCachedHtml(cache: Map<string, string>, key: string, value: string): void {
    if (key.length > HTML_CACHE_MAX_INPUT_LEN) return;
    if (cache.size >= HTML_CACHE_MAX) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) {
            cache.delete(oldestKey);
        }
    }
    cache.set(key, value);
}

function mdToHTML(markdown: string): string {
    if (!markdown) return "";
    const cached = getCachedHtml(baseHtmlCache, markdown);
    if (cached !== undefined) return cached;

    const preprocessed = removeBlankLinesOutsideFences(markdown);
    const result = normalizeCalloutHTML(baseProcessor.processSync(preprocessed).toString());
    setCachedHtml(baseHtmlCache, markdown, result);
    return result;
}

function mdToHTMLWithTag(markdown: string): string {
    if (!markdown) return "";
    const cached = getCachedHtml(tagHtmlCache, markdown);
    if (cached !== undefined) return cached;

    const preprocessed = removeBlankLinesOutsideFences(markdown);
    const result = normalizeCalloutHTML(tagProcessor.processSync(preprocessed).toString());
    setCachedHtml(tagHtmlCache, markdown, result);
    return result;
}

export { mdToHTML, mdToHTMLWithTag };

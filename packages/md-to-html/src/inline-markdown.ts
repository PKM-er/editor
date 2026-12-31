import type { Root } from "mdast";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkEmoji from "remark-emoji";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { remarkMark } from "./plugins/mark";

const INLINE_PREFIX = "x ";

const inlineProcessor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMark)
    .use(remarkEmoji)
    .use(() => (tree: Root) => {
        const paragraph = tree.children[0];
        if (paragraph?.type !== "paragraph") return;
        const prefix = paragraph.children[0];
        if (prefix?.type !== "text") return;
        prefix.value = prefix.value.slice(INLINE_PREFIX.length);
        if (!prefix.value) paragraph.children.shift();
    })
    .use(remarkRehype, {
        handlers: {
            highlight: (state, node) => ({
                type: "element",
                tagName: "mark",
                properties: {},
                children: state.all(node),
            }),
            html: (_state, node) => ({ type: "text", value: node.value }),
            image: (_state, node) => ({ type: "text", value: node.alt || "" }),
        },
    })
    // The single paragraph wrapper is unwrapped by the inline-only allowlist.
    .use(rehypeSanitize, {
        tagNames: ["strong", "em", "del", "code", "mark", "a"],
        attributes: { a: ["href", "title"] },
        protocols: { href: ["http", "https", "mailto"] },
    })
    .use(rehypeStringify)
    .freeze();

/** Render a single line as Markdown phrasing content, never as a block or raw HTML. */
export function inlineMarkdownToHTML(markdown: string): string {
    const line = markdown.replace(/[\r\n]+/g, " ").trim();
    // The neutral prefix forces a paragraph even when the title starts with `#`, `>` or `-`.
    return line ? inlineProcessor.processSync(INLINE_PREFIX + line).toString() : "";
}

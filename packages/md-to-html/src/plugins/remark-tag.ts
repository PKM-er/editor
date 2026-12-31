import { visit } from "unist-util-visit";
import type { Transformer } from "unified";
import type { Node } from "unist";
// 与 @pkmer/extension-core 的 constants/tag 保持一致；本包是纯 Markdown 工具，不依赖编辑器核心。
const TAG_PATTERN = /(?<=^|\s)#[^\u2000-\u206F\u2E00-\u2E7F'!"#$%&()*+,.:;<=>?@^`{|}~\[\]\\\s]+/g;

interface RehypeLiteral extends Node {
    tagName: string;
    type: "element" | "html" | "text" | "math" | "link";
    properties: object;
    value: string;
    children?: RehypeLiteral[];
}

function escapeHtmlText(str: string): string {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeHtmlAttr(str: string): string {
    return escapeHtmlText(str).replace(/"/g, "&quot;");
}

/**
 * 解析文本中的 #tag 标签，并将其转换为带有 data-mention 属性的 span 元素
 * 不需要使用了，直接在编辑器里面用装饰器识别和渲染 tag 了
 * @returns
 */
export default function remarkTag(): Transformer {
    return (tree) => {
        visit(tree, "text", (node: RehypeLiteral, _index?: number, parent?: RehypeLiteral) => {
            // Skip if inside code, pre, or math blocks
            if (
                parent &&
                (parent.tagName === "code" ||
                    parent.tagName === "pre" ||
                    parent.type === "math" ||
                    parent.type === "link")
            ) {
                return;
            }
            // Match #tag pattern
            if (TAG_PATTERN.test(node.value)) {
                TAG_PATTERN.lastIndex = 0;
                const raw = node.value;
                let html = "";
                let lastIndex = 0;
                for (const match of raw.matchAll(TAG_PATTERN)) {
                    const idx = match.index ?? 0;
                    if (idx > lastIndex) {
                        html += escapeHtmlText(raw.slice(lastIndex, idx));
                    }
                    const full = match[0];
                    const tag = full.slice(1); // Remove the # prefix
                    const kind = "tag";
                    html += `<span data-mention="${kind}" data-id="${escapeHtmlAttr(tag)}">${escapeHtmlText(`#${tag}`)}</span>`;
                    lastIndex = idx + full.length;
                }
                if (lastIndex < raw.length) {
                    html += escapeHtmlText(raw.slice(lastIndex));
                }
                node.type = "html";
                node.value = html;
            }
        });
    };
}

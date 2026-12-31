import TurndownService from "turndown";

declare global {
    interface Window {
        TurndownService: typeof TurndownService;
    }
}

interface TableAlignments {
    left: string;
    right: string;
    center: string;
}

// Initialize TurndownService with configuration
const turndownService = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    // 确保换行末尾不会转换出两个空格，靠下面的 blankReplacement 换行
    br: "",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    fence: "```",
    linkStyle: "inlined",
    // 保留空内容的元素，改自 https://github.com/mixmark-io/turndown/issues/212
    // 但是最后一行空行会在最终被 turndown trim 掉，发生在最后，无法通过下面的 replacement 拦截
    // 需要在导出时特殊处理
    blankReplacement: function (_, node: any) {
        const types = ["SCRIPT", "IFRAME"];
        if (types.indexOf(node.nodeName) !== -1) {
            return `\n\n${node.outerHTML}\n\n`;
        } else {
            const output: any[] = [];
            node.childNodes.forEach((child: any) => {
                if (types.indexOf(child.nodeName) !== -1) {
                    output.push(child.outerHTML);
                }
            });
            if (output.length) {
                return "\n\n" + output.join("\n\n") + "\n\n";
            } else {
                return node.isBlock &&
                    node.nextSibling?.className !== "prosekit-horizontal-rule" &&
                    node.previousSibling?.className !== "prosekit-horizontal-rule"
                    ? // 原来用 \r，但是不统一会导致一些导入导出不一致问题，通不过测试，改成 \n\n
                      "\n\n"
                    : "";
            }
        }
    },
});

// Remove unnecessary elements
turndownService.remove(["script", "style", "title"]);

// Custom rule definitions
// const CODEBLOCK_LANG_REGEX = /language-([a-z0-9]+)/;
const HIGHLIGHT_LANG_REGEX = /highlight-(?:text|source)-([a-z0-9]+)/;
const TABLE_ALIGNMENTS = {
    left: ":--",
    right: "--:",
    center: ":-:",
};

// Helper functions
const getColspanCount = (element: HTMLElement): number => {
    const colspan = element.getAttribute("colspan");
    if (!colspan) return 0;

    const count = parseInt(colspan);
    return isNaN(count) ? 0 : Math.max(0, count - 1);
};

const repeatString = (element: HTMLElement, str: string): string => {
    return str.repeat(getColspanCount(element));
};

const isHeaderRow = (element: HTMLElement): boolean => {
    if (!element) return false;

    const parent = element.parentNode;
    if (!parent) return false;

    const isDirectHeaderRow = parent.nodeName === "THEAD";
    if (isDirectHeaderRow) return true;

    const isFirstRow = parent.firstChild === element;
    if (!isFirstRow) return false;

    const isTableFirstRow = parent.nodeName === "TABLE";
    if (isTableFirstRow) return true;

    const isValidBodyFirstRow =
        parent.nodeName === "TBODY" &&
        (!parent.previousSibling ||
            (parent.previousSibling.nodeName === "THEAD" &&
                parent.previousSibling.textContent &&
                /^\s*$/i.test(parent.previousSibling.textContent)));

    const hasOnlyThCells = Array.prototype.every.call(element.childNodes, (cell: Node) => cell.nodeName === "TH");

    return Boolean(isValidBodyFirstRow && hasOnlyThCells);
};

// 块级特殊 HTML 元素列表
// const BLOCK_SPECIAL_HTML_ELEMENTS = [
//     "video",
//     "audio",
//     "canvas",
//     "embed",
//     "object",
//     "svg",
//     "form",
// ];

// // 行内特殊 HTML 元素列表
// const INLINE_SPECIAL_HTML_ELEMENTS = ["input", "select", "textarea", "button"];

// // 所有特殊 HTML 元素
// const SPECIAL_HTML_ELEMENTS = [
//     ...BLOCK_SPECIAL_HTML_ELEMENTS,
//     ...INLINE_SPECIAL_HTML_ELEMENTS,
// ];

// // 将无法处理的特殊 HTML 元素包裹在代码中
// // 块级元素放在 ```html 代码块中，行内元素放在行内代码中
// turndownService.addRule("preserveSpecialHtml", {
//     filter: (node: Node): boolean => {
//         const element = node as HTMLElement;
//         const tagName = element.nodeName.toLowerCase();
//         return SPECIAL_HTML_ELEMENTS.includes(tagName);
//     },
//     replacement: (_: string, node: Node) => {
//         const element = node as HTMLElement;
//         const outerHTML = element.outerHTML || "";
//         if (!outerHTML.trim()) return "";

//         const tagName = element.nodeName.toLowerCase();

//         if (BLOCK_SPECIAL_HTML_ELEMENTS.includes(tagName)) {
//             // 块级元素：使用 html 代码块包裹
//             return `\n\n\`\`\`html\n${outerHTML}\n\`\`\`\n\n`;
//         } else {
//             // 行内元素：使用行内代码包裹
//             return `\`${outerHTML}\``;
//         }
//     },
// });

// Add custom rules
turndownService.addRule("strikethrough", {
    filter: ["del", "s"],
    replacement: (content: string) => `~~${content}~~`,
});

turndownService.addRule("highlight", {
    filter: ["mark"],
    replacement: (content: string) => `==${content}==`,
});

turndownService.addRule("preWithLang", {
    filter: (element: Node): boolean => {
        const htmlElement = element as HTMLElement;
        return htmlElement.nodeName === "PRE" && htmlElement.hasAttribute("data-language");
    },
    replacement: (content: string, node: Node, options: any) => {
        if (!(node instanceof HTMLElement)) return content;
        const element = node as HTMLElement;
        const codeElement = node.querySelector("code");
        const language = element.getAttribute("data-language") || codeElement?.getAttribute("data-lang") || "";
        const codeText =
            codeElement?.textContent ??
            (element.firstChild as HTMLElement | null)?.textContent ??
            element.textContent ??
            "";
        return `${options.fence}${language}\n${codeText}\n${options.fence}\n`;
    },
});

turndownService.addRule("preWithoutCodeTag", {
    filter: (element: Node): boolean => {
        const htmlElement = element as HTMLElement;
        return (
            htmlElement.nodeName === "PRE" &&
            htmlElement.childNodes.length > 0 &&
            htmlElement.firstChild?.nodeName !== "CODE"
        );
    },
    replacement: (content: string, node: Node) => {
        if (!(node instanceof HTMLElement)) return content;

        const codeElement = node.querySelector("code");
        if (!codeElement) return `\n\`\`\`\n${content}\n\`\`\`\n`;

        const language = codeElement.getAttribute("data-lang") || "";
        const code = (codeElement.textContent || "").replace(/\n$/, "");
        // 动态计算不冲突的围栏长度，绝不破坏代码内的反引号
        const maxBacktickRun = Math.max(0, ...(code.match(/`+/g) || []).map((run) => run.length));
        const fence = "`".repeat(Math.max(3, maxBacktickRun + 1));

        return `\n${fence}${language}\n${code}\n${fence}\n`;
    },
});

turndownService.addRule("highlightedCodeBlock", {
    filter: (element: Node): boolean => {
        const htmlElement = element as HTMLElement;
        const firstChild = htmlElement.firstChild;
        return (
            htmlElement.nodeName === "DIV" &&
            HIGHLIGHT_LANG_REGEX.test(htmlElement.className) &&
            firstChild !== null &&
            firstChild.nodeName === "PRE"
        );
    },
    replacement: (_: string, node: Node, options: any) => {
        const element = node as HTMLElement;
        const languageMatch = (element.className || "").match(HIGHLIGHT_LANG_REGEX) || [null, ""];
        const language = languageMatch[1];
        return `\n\n${options.fence}${language}\n${(element.firstChild as HTMLElement).textContent}\n${options.fence}\n\n`;
    },
});

turndownService.addRule("callout", {
    filter: (node: Node) => {
        const element = node as HTMLElement;
        return (
            element.nodeName === "DIV" &&
            (element.hasAttribute("data-callout") || element.hasAttribute("data-callout-type"))
        );
    },
    replacement: (content: string, _node: Node) => {
        const element = _node as HTMLElement;
        const typeAttrType = (element.getAttribute("data-callout-type") || "").trim();
        const typeAttr = (element.getAttribute("data-callout") || "").trim();
        const type = typeAttrType || typeAttr || "note";
        const metadata = element.getAttribute("data-callout-metadata") || "";
        const foldRaw = element.getAttribute("data-callout-fold");
        // 优先从明确的 title / body 容器解析，防止无标题 callout 把首行正文吞成标题
        const titleEl = element.querySelector(":scope > [data-callout-title], :scope > .callout-title");
        const bodyEl = element.querySelector(":scope > [data-callout-body], :scope > .callout-content");

        let title = "";
        let bodyMarkdown = "";

        if (titleEl || bodyEl) {
            title = (titleEl?.textContent || "").trim();
            if (bodyEl) {
                const bodyRaw = turndownService.turndown(bodyEl.innerHTML || "");
                const bodyLines = trimNewlines(bodyRaw).split("\n");
                while (bodyLines.length && bodyLines[0].trim() === "") bodyLines.shift();
                while (bodyLines.length && bodyLines[bodyLines.length - 1].trim() === "") bodyLines.pop();
                bodyMarkdown = bodyLines.join("\n");
            }
        } else {
            // 回退到旧结构：第一条非空行作为 title，其余作为正文
            const all = trimNewlines(content);
            const linesAll = all.split("\n");
            const titleIndex = linesAll.findIndex((l) => l.trim().length > 0);
            if (titleIndex >= 0) {
                title = linesAll[titleIndex].trim();
            }
            const bodyLines = titleIndex >= 0 ? linesAll.slice(titleIndex + 1) : [];
            while (bodyLines.length && bodyLines[0].trim() === "") bodyLines.shift();
            while (bodyLines.length && bodyLines[bodyLines.length - 1].trim() === "") bodyLines.pop();
            bodyMarkdown = bodyLines.join("\n");
        }

        const processedContent = bodyMarkdown
            ? bodyMarkdown
                  .split("\n")
                  .map((line) => (line.length > 0 ? `> ${line}` : ">"))
                  .join("\n")
            : "";

        // 折叠标记兼容旧值与新值
        let foldMark = "";
        if (foldRaw === "+" || foldRaw === "unfolded") foldMark = "+";
        else if (foldRaw === "-" || foldRaw === "folded") foldMark = "-";

        // 组装 callout 头行
        let calloutHeader = `> [!${type}`;
        if (metadata) {
            calloutHeader += `|${metadata}`;
        }
        calloutHeader += `]`;
        if (foldMark) calloutHeader += foldMark;
        if (title) calloutHeader += ` ${title}`;

        return `${calloutHeader}${processedContent ? `\n${processedContent}` : ""}\n\n`;
    },
});

turndownService.addRule("listItem", {
    filter: "li",
    replacement: (content: string, node: Node, options: any) => {
        const element = node as HTMLElement;

        // 1. 首先处理缩进级别
        const level = getListLevel(element);
        // 这里的 repeat 和后面的 map 会导致多余的缩进，只需要给除了 1 级以外的列表项添加缩进即可
        // 剩下的每有一次缩进就在 map 多加一个 indent
        // const indent = "_".repeat(level - 1);
        const indent = level > 1 ? "    " : "";

        // 2. 处理内容，保持原有空白与多级子列表缩进
        // 先过滤空行再处理真正的首行（因为 tightParagraphs 会在 <p> 前加 \n\n）
        const isUnorderedItem = element.parentNode?.nodeName === "UL";
        const cleanContent = content
            .split("\n")
            .filter((line) => line.length > 0)
            .map((line, index) => {
                // 只移除首行开头和结尾的空白；无序列表首行若以 "123. " 开头则转义点号，避免重新解析成子有序列表
                if (index === 0) {
                    const trimmedFirst = line.replace(/^\s+|\s+$/g, "");
                    if (isUnorderedItem && !/^\[[ xX]\]\s/.test(trimmedFirst)) {
                        return trimmedFirst.replace(/^(\d+)\. /, "$1\\. ");
                    }
                    return trimmedFirst;
                }
                return line;
            })
            .join("\n" + indent); // 使用正确的缩进重新组合

        // 3. 构建列表标记
        let prefix = `${indent}${options.bulletListMarker} `;
        if (element.parentNode?.nodeName === "OL") {
            const start = (element.parentNode as HTMLOListElement).getAttribute("start");
            const index = Array.prototype.indexOf.call(element.parentNode.children, element);
            const number = start ? Number(start) + index : index + 1;
            prefix = `${indent}${number}. `;
        }

        // 4. 只在必要时添加换行
        const needsNewline = element.nextSibling ? "\n" : "";

        return `${prefix}${cleanContent}${needsNewline}`;
    },
});

// 标题导出不要在前后追加一个空行
turndownService.addRule("heading", {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    replacement: (content: string, _node: Node) => {
        const element = _node as HTMLElement;
        const hLevel = parseInt(element.nodeName.charAt(1));
        const prefix = "#".repeat(hLevel);
        return `\n${prefix} ${content}\n`;
    },
});

// 列表导出
// 不要在前后追加一个空行
turndownService.addRule("list", {
    filter: ["ul", "ol"],
    replacement: (content: string, _node: Node) => {
        // const isInBlockquote =
        //     node.parentNode && node.parentNode.nodeName === "BLOCKQUOTE";
        // if (isInBlockquote) {
        //     return content
        //         .split("\n")
        //         .map((line) => `\n${line}`)
        //         .join("\n");
        // }
        return `\n${content}\n`;
    },
});

// 辅助函数：获取列表项的层级
function getListLevel(element: HTMLElement): number {
    let level = 1;
    let parent = element.parentElement;

    while (parent && parent.nodeName !== "X-TURNDOWN") {
        if (parent.nodeName === "UL" || parent.nodeName === "OL") {
            level++;
        }
        parent = parent.parentElement;
    }

    return level - 1; // 减去最外层计数
}

// 这里会把 task 前面多添加了一个 [x] 或 [ ]，所以注释掉
// turndownService.addRule("taskListItems", {
//     filter: (node: Node): boolean => {
//         const element = node as HTMLElement;
//         if (
//             !(
//                 element instanceof HTMLInputElement &&
//                 element.type === "checkbox"
//             )
//         ) {
//             return false;
//         }

//         // 检查父节点或祖父节点是否是 LI
//         // 处理直接在 <li> 下的情况: <li><input></li>
//         if (element.parentNode?.nodeName === "LI") {
//             return true;
//         }

//         // 处理嵌套在 <p> 或其他元素中的情况: <li><p><input></p></li>
//         if (element.parentNode?.parentNode?.nodeName === "LI") {
//             return true;
//         }

//         return false;
//     },
//     replacement: (_: string, _node: Node) =>
//         (_node as HTMLInputElement).checked ? "[x] " : "[ ] ",
// });

turndownService.addRule("tableCell", {
    filter: ["th", "td"],
    replacement: (content: string, _node: Node) => {
        const element = _node as HTMLElement;
        const parent = element.parentNode;
        if (!parent) return content;

        const isFirstCell = Array.prototype.indexOf.call(parent.childNodes, element) === 0;
        const formattedContent = content.trim().replace(/\|+/g, "\\|").replace(/\n\r?/g, "<br>");

        return `${isFirstCell ? "|" : ""}${formattedContent}|${repeatString(element, "   |")}`;
    },
});

turndownService.addRule("tableRow", {
    filter: "tr",
    replacement: (content: string, _node: Node) => {
        const element = _node as HTMLTableRowElement;
        let alignmentRow = "";

        if (isHeaderRow(element)) {
            alignmentRow = Array.from(element.cells)
                .map((cell: HTMLTableCellElement, index) => {
                    const alignment = (cell.getAttribute("align") || "").toLowerCase() as keyof TableAlignments;
                    const alignmentMarker = TABLE_ALIGNMENTS[alignment] || "---";
                    return `${index === 0 ? "|" : ""}${alignmentMarker}|${repeatString(cell, alignmentMarker + "|")}`;
                })
                .join("");
        }

        return `\n${content}${alignmentRow ? "\n" + alignmentRow : ""}`;
    },
});

turndownService.addRule("table", {
    filter: "table",
    replacement: (content: string, _node: Node) => {
        const element = _node as HTMLTableElement;
        const firstRow = element.rows[0];
        if (!firstRow) return content;

        if (!isHeaderRow(firstRow)) {
            let totalColumns = firstRow.cells.length;

            // Add colspan to total columns count
            Array.from(firstRow.cells).forEach((cell: HTMLTableCellElement) => {
                totalColumns += getColspanCount(cell);
            });

            // Create default header and alignment rows
            const headerRow = "|" + "   |".repeat(totalColumns);
            const alignmentRow = "|" + "---|".repeat(totalColumns);

            content = `${headerRow}\n${alignmentRow}\n${content.replace(/^[\r\n]+/, "")}`;
        }

        // Clean up newlines
        content = content.replace(/[\r\n]+/g, "\n");
        return content + "\n";
    },
});

turndownService.addRule("tableSection", {
    filter: ["thead", "tbody", "tfoot"],
    replacement: (content: string) => content,
});

// Math: custom elements -> Markdown ($ ... $ / $$ ... $$)
turndownService.addRule("mathInline", {
    filter: (node: Node) =>
        (node as HTMLElement).nodeName === "MATH-INLINE" ||
        (node as HTMLElement).tagName?.toLowerCase() === "math-inline",
    replacement: (_content: string, node: Node) => {
        const tex = (node as HTMLElement).textContent || "";
        // 保留行内：$...$
        return `$${tex}$`;
    },
});

turndownService.addRule("mathDisplay", {
    filter: (node: Node) =>
        (node as HTMLElement).nodeName === "MATH-DISPLAY" ||
        (node as HTMLElement).tagName?.toLowerCase() === "math-display",
    replacement: (_content: string, node: Node) => {
        const tex = (node as HTMLElement).textContent || "";
        // 保留块级：用空行包裹 $$...$$，避免与其前后文本粘连
        return `\n$$\n${tex}\n$$\n`;
    },
});

// Add custom blockquote rule
// turndownService.addRule("blockquote", {
//     filter: "blockquote",
//     replacement: (content: string) => {
//         // Remove extra newlines and add '> ' prefix to each line
//         const onlyQuote = content
//             .trim()
//             .split("\n")
//             .every((line) => line.trim() === ">");
//         let processedContent = "";
//         if (onlyQuote) {
//             processedContent = content
//                 .trim()
//                 .split("\n")
//                 .map((line) => `> ${line}`)
//                 .join("\n");

//             return processedContent ? `${processedContent}\n\n` : "";
//         }
//         processedContent = content
//             .trim()
//             .split("\n")
//             .filter((line) => line.length > 0 && line.trim() !== ">")
//             .map((line) => `> ${line}`)
//             .join("\n");
//         return processedContent ? `${processedContent}\n` : "";
//     },
// });

// 去除开头多余的换行
export function trimLeadingNewlines(string: string) {
    return string.replace(/^\n*/, "");
}

// 去除 blockquote 结尾多余的换行
export function trimTrailingNewlines(string: string) {
    // avoid match-at-end regexp bottleneck, see #370
    var indexEnd = string.length;
    while (indexEnd > 0 && string[indexEnd - 1] === "\n") indexEnd--;
    return string.substring(0, indexEnd);
}

export function trimNewlines(string: string) {
    return trimTrailingNewlines(trimLeadingNewlines(string));
}

turndownService.addRule("blockquote", {
    filter: "blockquote",
    replacement: function (content) {
        // 去掉开头和结尾的多余换行
        let result = trimNewlines(content);
        const array = trimNewlines(result)
            .split("\n")
            .map((line) => line.trimEnd());
        if (
            array.length > 1 &&
            !array[0].startsWith("> ") &&
            array[1].startsWith("> ") &&
            (array[1] + " ").split("> ").join("").trim() !== ""
        ) {
            // 有缩进的情况下，补充一行空行（markdown 语法）
            result = array[0] + "\n\n" + array.slice(1).join("\n");
        }
        result = result.replace(/^/gm, "> ");
        return "\n" + result + "\n";
    },
});

turndownService.addRule("image", {
    filter: "img",
    replacement: (_: string, node: Node) => {
        const element = node as HTMLImageElement;
        const src = element.getAttribute("src") || "";
        const alt = element.getAttribute("alt") || "";
        const rawWidth = element.getAttribute("width");
        const rawHeight = element.getAttribute("height");
        const width =
            rawWidth && Number.isFinite(Number(rawWidth)) && Number(rawWidth) > 0
                ? String(Math.round(Number(rawWidth)))
                : "";
        const height =
            rawHeight && Number.isFinite(Number(rawHeight)) && Number(rawHeight) > 0
                ? String(Math.round(Number(rawHeight)))
                : "";

        // 支持双边 (WxH) 与单边 (W / xH) 尺寸往返，并与 remarkImage 语法对称
        let sizeToken = "";
        if (width && height) {
            sizeToken = `${width}x${height}`;
        } else if (width) {
            sizeToken = width;
        } else if (height) {
            sizeToken = `x${height}`;
        }

        const sizeAttrs = sizeToken ? (alt ? `|${sizeToken}` : sizeToken) : "";

        // Return markdown image format with optional size
        return `![${alt}${sizeAttrs}](${src})`;
    },
});

// 让 blockquote 内部换行前加一行 `\n> `
// turndownService.addRule("blockquoteBackspace", {
//     filter: (node: Node) => {
//         return (
//             !!node.previousSibling &&
//             node.parentElement?.nodeName === "BLOCKQUOTE"
//         );
//     },
//     replacement: function (content, node) {
//         const isFirst = !node.previousSibling;
//         const isLast = !node.nextSibling;
//         const suffix = isLast ? "\n\n" : "\n";

//         // return `\n> ${content}`;
//         return "\n> " + content + suffix;
//     },
// });

turndownService.addRule("removeHiddenElements", {
    filter: function (node) {
        return node.style.display === "none";
    },
    replacement: function () {
        return "";
    },
});

// 让 p 标签紧凑一些，不要前后都有空行
turndownService.addRule("tightParagraphs", {
    filter: "p",
    replacement: function (content, node) {
        const isFirst = !node.previousSibling;
        const isLast = !node.nextSibling;
        let isInBlockquote = false;
        let parentNode = node?.parentElement as HTMLElement | null;
        while (parentNode) {
            if (parentNode.nodeName === "BLOCKQUOTE") {
                isInBlockquote = true;
                break;
            }
            parentNode = parentNode.parentElement;
        }
        // const isInBlockquote =
        //     node.parentNode && node.parentNode.nodeName === "BLOCKQUOTE";

        // 检查前一个兄弟是否是块级元素（非 P 标签）
        const prevIsNonParagraphBlock =
            node.previousSibling &&
            node.previousSibling.nodeName !== "P" &&
            ["DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "BLOCKQUOTE"].includes(
                node.previousSibling.nodeName,
            );

        // 只有在是第一个元素或前面是非段落的块级元素时才添加双换行
        const prefix = isFirst || prevIsNonParagraphBlock || isInBlockquote ? "\n\n" : "\n";
        const suffix = isLast ? "\n\n" : "\n";

        return prefix + content + suffix;
    },
});

// 有序数字点转义已合并进上方 listItem 规则，确保多级无序列表与嵌套子任务缩进完整保留。

// Override escape method
// turndownService.escape = (content: string) => content;
turndownService.escape = function (string) {
    // console.log(string);
    const newString = string.replace(/\\/g, "\\");
    // TODO: 调用这个处理的话，会把 - [x] 处理成 - \[x\]，后续要考虑怎么处理
    // return TurndownService.prototype.escape.call(this, newString);
    return newString;
};

function getLastMeaningfulTextNode(node: Node | null): Text | null {
    if (!node) return null;

    if (node.nodeType === Node.TEXT_NODE) {
        const textNode = node as Text;
        return /[^\s\u00A0]/.test(textNode.data) ? textNode : null;
    }

    const childNodes = Array.from(node.childNodes);
    for (let index = childNodes.length - 1; index >= 0; index--) {
        const found = getLastMeaningfulTextNode(childNodes[index]);
        if (found) return found;
    }

    return null;
}

function getTrailingWhitespaceCountFromHTML(html: string): number {
    if (typeof DOMParser === "undefined") {
        return 0;
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const lastTextNode = getLastMeaningfulTextNode(doc.body);
    if (!lastTextNode) {
        return 0;
    }

    const trailingWhitespace = lastTextNode.data.match(/[ \u00A0]+$/);
    return trailingWhitespace ? trailingWhitespace[0].length : 0;
}

// Export the service
export const htmlToMd = (html: string, preserveTrailingSpaces: boolean = false): string => {
    // 获取 html 末尾空行行数，手动在 turndown 转换后补充
    // 空行是 <p></p> 转换的，所以只需要统计末尾在 </div> 之前连续的 <p></p> 数量即可
    let trailingEmptyLineCount = 0;
    const divCloseIndex = html.lastIndexOf("</div>");
    if (divCloseIndex >= 0) {
        const htmlBeforeDivClose = html.slice(0, divCloseIndex);
        const emptyPRegex = /<p>\s*<\/p>\s*$/;
        let match;
        let tempHtml = htmlBeforeDivClose;
        while ((match = tempHtml.match(emptyPRegex))) {
            trailingEmptyLineCount++;
            tempHtml = tempHtml.slice(0, match.index);
        }
    }

    // Convert HTML to Markdown
    let markdown = turndownService.turndown(html);

    // 补充末尾空格：turndown 会清掉最后一个文本节点尾部的空白，需要在这里恢复
    const trailingWhitespaceCount = getTrailingWhitespaceCountFromHTML(html);
    if (trailingWhitespaceCount > 0) {
        markdown += preserveTrailingSpaces
            ? "\u00A0".repeat(trailingWhitespaceCount)
            : " ".repeat(trailingWhitespaceCount);
    }

    // 补充末尾空行
    if (trailingEmptyLineCount > 0) {
        markdown += "\n".repeat(trailingEmptyLineCount);
    }

    return markdown;
};

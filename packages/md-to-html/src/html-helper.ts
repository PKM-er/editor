/**
 * 将 prosemirror-flat-list 风格的 li 元素转换为 gfm 风格的 li 元素
 * @param html 包含 prosemirror-flat-list 的 HTML 字符串
 * @returns 转换后的 HTML 字符串，li 元素已转换为 gfm 风格
 */
export function handleHtml(html: string) {
    if (!html || !html.includes('data-list-kind="task"')) {
        return html;
    }

    // 浏览器环境优先使用 DOMParser 精确转换，完整支持嵌套子列表、折叠属性与多段落任务项
    if (typeof DOMParser !== "undefined") {
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, "text/html");
            const taskItems = doc.querySelectorAll('li[data-list-kind="task"]');

            taskItems.forEach((li) => {
                const isChecked =
                    li.hasAttribute("data-list-checked") && li.getAttribute("data-list-checked") !== "false";
                const prefix = isChecked ? "[x] " : "[ ] ";

                li.classList.add("task-list-item");
                li.removeAttribute("data-list-kind");
                li.removeAttribute("data-list-checked");

                const directParagraph = Array.from(li.children).find((child) => child.tagName.toLowerCase() === "p");

                if (directParagraph) {
                    const currentText = (directParagraph.textContent || "").trimStart();
                    if (!/^\[[ xX]\]\s/.test(currentText)) {
                        directParagraph.insertBefore(doc.createTextNode(prefix), directParagraph.firstChild);
                    }
                } else {
                    const firstChild = li.firstChild;
                    const leadingText = (firstChild?.textContent || "").trimStart();
                    if (!/^\[[ xX]\]\s/.test(leadingText)) {
                        const p = doc.createElement("p");
                        p.textContent = prefix;
                        li.insertBefore(p, firstChild);
                    }
                }
            });

            return doc.body.innerHTML;
        } catch {
            // 降级到稳健正则替换
        }
    }

    // 非浏览器环境降级正则：兼容任意属性顺序、折叠态、多段/嵌套子列表，且绝不漏写 </p>
    return html.replace(
        /<li\b([^>]*\bdata-list-kind="task"[^>]*)>(\s*<p\b[^>]*>)?/gi,
        (_match, attrs: string, openP?: string) => {
            const isChecked = /\bdata-list-checked(?:\s*=\s*"(?!false)[^"]*")?/i.test(attrs);
            const prefix = isChecked ? "[x] " : "[ ] ";
            return `<li class="prosemirror-flat-list task-list-item">${openP || "<p>"}${prefix}`;
        },
    );
}

/**
 * 格式化调用元素的 HTML
 * 清理从 Markdown 转换来的 HTML 中标题末尾的多余 <br> 标签
 * 修复了从 Markdown -> HTML 导入时标题中的多余空行。
 * @param html 包含 callout 的 HTML 字符串
 * @returns 格式化后的 html 字符串
 */
export function normalizeCalloutHTML(html: string): string {
    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const roots = doc.querySelectorAll(
            "div[data-callout-type], div[data-callout], details[data-callout-type], details[data-callout]",
        );
        roots.forEach((root) => {
            // Process data-callout attribute to extract metadata (e.g., "tip|icon" -> type="tip", metadata="icon")
            const calloutAttr = root.getAttribute("data-callout");
            const calloutTypeAttr = root.getAttribute("data-callout-type");

            // Check both attributes for metadata
            if (calloutAttr && calloutAttr.includes("|")) {
                const [type, ...metadataParts] = calloutAttr.split("|");
                const metadata = metadataParts.join("|");
                root.setAttribute("data-callout", type);
                root.setAttribute("data-callout-type", type);
                if (metadata) {
                    root.setAttribute("data-callout-metadata", metadata);
                }
            } else if (calloutTypeAttr && calloutTypeAttr.includes("|")) {
                const [type, ...metadataParts] = calloutTypeAttr.split("|");
                const metadata = metadataParts.join("|");
                root.setAttribute("data-callout-type", type);
                root.setAttribute("data-callout", type);
                if (metadata) {
                    root.setAttribute("data-callout-metadata", metadata);
                }
            }

            const title = root.querySelector("[data-callout-title], summary[data-callout-title], .callout-title");
            if (title) {
                // Remove trailing <br> and whitespace-only text nodes in title
                while (title.lastChild) {
                    const last = title.lastChild as ChildNode;
                    if (
                        last.nodeType === Node.ELEMENT_NODE &&
                        (last as Element).tagName.toLowerCase() === "br" &&
                        title.contains(last)
                    ) {
                        title.removeChild(last);
                        continue;
                    }
                    if (
                        last.nodeType === Node.TEXT_NODE &&
                        (last.textContent || "").trim() === "" &&
                        title.contains(last)
                    ) {
                        title.removeChild(last);
                        continue;
                    }
                    break;
                }
            }

            // Remove leading empty <p> elements in callout content
            const content = root.querySelector("[data-callout-body], .callout-content");
            if (content) {
                // Remove leading empty <p> elements
                while (content.firstChild) {
                    const first = content.firstChild as ChildNode;
                    if (
                        first.nodeType === Node.ELEMENT_NODE &&
                        (first as Element).tagName.toLowerCase() === "p" &&
                        ((first as Element).textContent || "").trim() === "" &&
                        (first as Element).childNodes.length === 0
                    ) {
                        content.removeChild(first);
                        continue;
                    }
                    // Also remove empty <p><br></p> at the start
                    if (first.nodeType === Node.ELEMENT_NODE && (first as Element).tagName.toLowerCase() === "p") {
                        const p = first as Element;
                        const children = Array.from(p.childNodes);
                        const isEmpty =
                            children.length === 0 ||
                            (children.length === 1 &&
                                children[0].nodeType === Node.ELEMENT_NODE &&
                                (children[0] as Element).tagName.toLowerCase() === "br");
                        if (isEmpty) {
                            content.removeChild(first);
                            continue;
                        }
                    }
                    // Remove leading whitespace-only text nodes
                    if (first.nodeType === Node.TEXT_NODE && (first.textContent || "").trim() === "") {
                        content.removeChild(first);
                        continue;
                    }
                    break;
                }
            }
        });
        return doc.body.innerHTML;
    } catch {
        // On any parsing error, return original HTML
        return html;
    }
}

import { visit } from "unist-util-visit";
import { Root, Element } from "hast";

/**
 * 将 remark-math 生成的 HTML 代码中的数学表达式标签
 * (<code class="math-inline"> 和 <pre><code class="math-display">)
 * 转换为自定义的 <math-inline> 和 <math-display> 标签。
 *
 * @returns
 */
function rehypeMath() {
    return (tree: Root) => {
        visit(tree, "element", (node) => {
            // remark-math 转换后会生成 <code> 或 <pre><code>
            if (
                node.tagName === "code" &&
                Array.isArray(node.properties?.className) &&
                node.properties?.className?.includes("math-inline")
            ) {
                node.tagName = "math-inline";
                node.properties = {};
            }
            const codeNode = (node.children?.[0] || []) as Element;
            if (
                node.type === "element" &&
                node.tagName === "pre" &&
                codeNode?.tagName === "code" &&
                Array.isArray(codeNode?.properties?.className) &&
                codeNode?.properties?.className?.includes("math-display")
            ) {
                const text = (codeNode.children?.[0] as { type: string; value: string })?.value || "";
                node.tagName = "math-display";
                node.properties = {};
                node.children = [{ type: "text", value: text }];
            }
        });
    };
}

export default rehypeMath;

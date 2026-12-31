/**
 * 移除 markdown 文本中的空行，替换为空的段落标签 `<p>\n</p>\n`
 * 不处理代码块内的内容，考虑了代码块嵌套的情况
 * @param md markdown 文本
 * @returns 去除了空行的 markdown 文本
 */
export function removeBlankLinesOutsideFences(md: string): string {
    const lines = md.split(/\r?\n/);

    let fenceMarker: string | null = null; // ` 或 ~
    let fenceLength = 0;
    let inMathBlock = false;

    const result = lines
        .map((line) => {
            const trimmed = line.trim();

            if (fenceMarker === null) {
                // 检测 $$ 块级公式围栏（单行 $$...$$ 不翻转状态）
                if (/^\$\$+\s*$/.test(trimmed)) {
                    inMathBlock = !inMathBlock;
                    return line;
                }

                if (!inMathBlock) {
                    // 匹配 CommonMark 开围栏：支持 c++ / c# / objective-c / tsx title="..." 等任意 info string
                    // 反引号围栏的 info string 不能包含反引号
                    const openMatch = trimmed.match(/^([`~]{3,})([^\n]*)$/);
                    if (openMatch) {
                        const marker = openMatch[1][0];
                        const length = openMatch[1].length;
                        const info = openMatch[2] || "";
                        if (!(marker === "`" && info.includes("`"))) {
                            fenceMarker = marker;
                            fenceLength = length;
                            return line;
                        }
                    }
                }
            } else {
                // 匹配 CommonMark 闭围栏：仅允许同字符、长度 >= 开围栏，且行尾只能有空白
                const closeMatch = trimmed.match(/^([`~]{3,})$/);
                if (closeMatch && closeMatch[1][0] === fenceMarker && closeMatch[1].length >= fenceLength) {
                    fenceMarker = null;
                    fenceLength = 0;
                }
                return line;
            }

            // fence 或块级数学公式内：原样返回，不注入占位 HTML
            if (fenceMarker !== null || inMathBlock) {
                return line;
            }

            // fence 外：处理空行
            if (line === "") {
                return '<p data-placeholder="true"></p>\n';
            }

            return line;
        })
        .join("\n");
    return result;
}

/**
 * 规范化换行符：仅在文本完全不含真实换行符却包含字面 `\n` 时才尝试安全还原，
 * 避免无条件 `replaceAll("\\n", "\n")` 破坏代码中的 `"\n"`、Windows 路径 `C:\new` 与 LaTeX `\neq`/`\nabla`/`\nu`。
 */
export function normalizeMarkdownNewlines(content: string): string {
    const normalized = (content || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!normalized.includes("\n") && normalized.includes("\\n")) {
        return normalized
            .replace(/(?<!\\)\\r\\n/g, "\n")
            .replace(
                /(?<!\\)\\n(?!(?:eq|e\b|abla|u\b|eg|otin|i\b|less|gtr|leq|geq|exists|mid|parallel|cong|sim|subset|supset|ewline|oindent|ormalsize|onumber|otag))/g,
                "\n",
            );
    }
    return normalized;
}

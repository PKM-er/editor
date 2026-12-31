// 从 thino-web 的 editor-roundtrip-and-guards.test.tsx 迁入：这些用例测的是编辑器自身的 Markdown 往返保真与容错。
import { describe, expect, it } from "vitest";
import { TAG_TRIGGER_REGEX } from "@pkmer/extension-core";
import { htmlToMd } from "@pkmer/extension-html-to-md";
import {
    handleHtml,
    mdToHTML,
    mdToHTMLWithTag,
    normalizeMarkdownNewlines,
    removeBlankLinesOutsideFences,
} from "@pkmer/extension-md-to-html";

describe("Editor Kernel Round-Trip Fidelity & Crash Guards (E1-E3)", () => {
    it("removeBlankLinesOutsideFences preserves blank lines inside c++/tsx fences and $$ math blocks", () => {
        const input = [
            "```c++",
            "int a = 1;",
            "",
            "int b = 2;",
            "```",
            "",
            '```tsx title="demo.tsx"',
            "const x = 1;",
            "",
            "export default x;",
            "```",
            "",
            "$$",
            "a = 1",
            "",
            "b = 2",
            "$$",
        ].join("\n");

        const output = removeBlankLinesOutsideFences(input);
        expect(output).toContain("int a = 1;\n\nint b = 2;");
        expect(output).toContain("const x = 1;\n\nexport default x;");
        expect(output).toContain("$$\na = 1\n\nb = 2\n$$");
        // 围栏外部的两个空行仍被替换为占位段落，但围栏内不得注入
        expect(output.match(/data-placeholder="true"/g)?.length).toBe(2);
    });

    it("normalizeMarkdownNewlines protects code \\n, Windows paths, LaTeX commands, and leading indentation", () => {
        const multiLine = [
            "    indented line",
            'const s = "hello\\nworld";',
            "path: C:\\new\\test",
            "$a \\neq b, \\nabla f, \\nu$",
        ].join("\n");

        expect(normalizeMarkdownNewlines(multiLine)).toBe(multiLine);

        // 单行转义换行仍可还原，但不破坏 LaTeX \neq
        const singleLineEscaped = "line1\\n$a \\neq b$\\nline3";
        expect(normalizeMarkdownNewlines(singleLineEscaped)).toBe("line1\n$a \\neq b$\nline3");
    });

    it("preserves multi-level unordered list indentation and escapes leading ordered numbers in UL", () => {
        const nestedHtml = [
            "<ul>",
            "<li><p>level 1</p>",
            "<ul>",
            "<li><p>level 2</p>",
            "<ul>",
            "<li><p>level 3</p></li>",
            "</ul>",
            "</li>",
            "</ul>",
            "</li>",
            "<li><p>1968. A great year!</p></li>",
            "</ul>",
        ].join("");

        const md = htmlToMd(nestedHtml);
        expect(md).toContain("- level 1");
        expect(md).toContain("    - level 2");
        expect(md).toContain("        - level 3");
        expect(md).toContain("- 1968\\. A great year!");
    });

    it("handleHtml converts nested, collapsed, and multi-paragraph flat-list tasks without losing checkboxes", () => {
        const prosekitTaskHtml = [
            "<ul>",
            '<li class="prosemirror-flat-list" data-list-kind="task" data-list-checked="" data-list-collapsable="" data-list-collapsed="">',
            "<p>Parent done</p>",
            "<p>Second paragraph</p>",
            "<ul>",
            '<li class="prosemirror-flat-list" data-list-kind="task"><p>Child todo</p></li>',
            "</ul>",
            "</li>",
            "</ul>",
        ].join("");

        const converted = handleHtml(prosekitTaskHtml);
        expect(converted).toContain("[x] Parent done</p>");
        expect(converted).toContain("<p>Second paragraph</p>");
        expect(converted).toContain("[ ] Child todo</p>");

        const md = htmlToMd(converted);
        expect(md).toContain("- [x] Parent done");
        expect(md).toContain("    - [ ] Child todo");
    });

    it("preserves table column alignment on Markdown -> HTML -> Markdown round-trip", () => {
        const tableMd = ["| Left | Center | Right |", "|:---|:---:|---:|", "| a | b | c |"].join("\n");

        const html = mdToHTML(tableMd);
        expect(html).toContain('align="left"');
        expect(html).toContain('align="center"');
        expect(html).toContain('align="right"');

        const roundTripped = htmlToMd(html);
        expect(roundTripped).toContain("|:--|:-:|--:|");
    });

    it("does not misparse === as highlight while keeping ==highlight== working", () => {
        const html = mdToHTML("Keep ==important== but not a === b or ===");
        expect(html).toContain('<span class="text-highlight">important</span>');
        expect(html).not.toContain('<span class="text-highlight">=</span>');
        expect(html).toContain("a === b");
    });

    it("round-trips single-dimension (width / height) and WxH image sizes cleanly", () => {
        const htmlWidthOnly = '<img src="https://example.com/a.png" alt="cover" width="300" />';
        expect(htmlToMd(htmlWidthOnly)).toBe("![cover|300](https://example.com/a.png)");

        const htmlHeightOnly = '<img src="https://example.com/a.png" height="200" />';
        expect(htmlToMd(htmlHeightOnly)).toBe("![x200](https://example.com/a.png)");

        const htmlBoth = '<img src="https://example.com/a.png" alt="pic" width="320.4" height="180.6" />';
        expect(htmlToMd(htmlBoth)).toBe("![pic|320x181](https://example.com/a.png)");
    });

    it("does not crash on empty <pre data-language> and does not escape backticks inside fenced code blocks", () => {
        expect(() => htmlToMd('<pre data-language="ts"></pre>')).not.toThrow();

        const preHtml = '<pre><div>toolbar</div><code data-lang="js">const s = `hi`;</code></pre>';
        const md = htmlToMd(preHtml);
        expect(md).toContain("const s = `hi`;");
        expect(md).not.toContain("\\`");
    });

    it("escapes < and > when remark-tag highlights hashtags in text with inequalities", () => {
        const html = mdToHTMLWithTag("Check a < b && c > d with #typescript");
        expect(html).toContain("a &lt; b &amp;&amp; c &gt; d");
        expect(html).toContain('data-mention="tag"');
        expect(html).toContain('data-id="typescript"');
    });

    it("exports callout with title and body cleanly without swallowing content", () => {
        const calloutHtml =
            '<div data-callout="tip"><div class="callout-title">Tips</div><div class="callout-content"><p>Line 1</p><p>Line 2</p></div></div>';
        const md = htmlToMd(calloutHtml);
        expect(md).toContain("> [!tip] Tips");
        expect(md).toContain("> Line 1");
        expect(md).toContain("> Line 2");
    });

    it("TAG_TRIGGER_REGEX accepts Chinese IME pinyin separator apostrophe", () => {
        expect(TAG_TRIGGER_REGEX.test("#工作")).toBe(true);
        expect(TAG_TRIGGER_REGEX.test("#xi'an")).toBe(true);
        expect(TAG_TRIGGER_REGEX.test("#plan/2026-q1")).toBe(true);
        expect(TAG_TRIGGER_REGEX.test("#tag with space")).toBe(false);
    });
});

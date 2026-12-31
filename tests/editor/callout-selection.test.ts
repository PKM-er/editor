import { history, redo, undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { insertCallout, parseMarkdownCallout } from "@pkmer/extension-callout";
import { insertCodeBlock } from "@pkmer/extension-code-block";
import { insertHorizontalRule } from "@pkmer/extension-horizontal-rule";
import { insertImageMarkdown } from "@pkmer/extension-image";
import { insertMathBlock } from "@pkmer/extension-math";
import { insertTable } from "@pkmer/extension-table";

describe("工具栏命令保留选区内容", () => {
    let view: EditorView;

    function mount(doc: string, anchor: number, head = anchor) {
        view = new EditorView({
            state: EditorState.create({ doc, selection: { anchor, head }, extensions: [history()] }),
            parent: document.body,
        });
    }

    afterEach(() => view.destroy());

    it("只转换所选文字，保留前后正文和 Markdown 格式，并支持一次撤销、重做", () => {
        const body = "**重点** 和 [参考](https://example.com)";
        const doc = "前文" + body + "后文";
        mount(doc, 2, 2 + body.length);
        insertCallout(view, { type: "success", title: "Success" });
        const result = "前文\n\n> [!success] Success\n> " + body + "\n后文";
        expect(view.state.doc.toString()).toBe(result);
        expect(view.state.selection.main.empty).toBe(true);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(redo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(result);
    });

    it("反向跨段选择保留空行、缩进、列表和嵌套引用", () => {
        const body = "第一段\n\n- 第二段\n  - 子项\n> 引用";
        mount(body, body.length, 0);
        insertCallout(view, { type: "tip", foldState: "+", title: "提示" });
        const raw = view.state.doc.toString().slice(0, -1);
        expect(parseMarkdownCallout(raw)).toMatchObject({ type: "tip", fold: "+", title: "提示", body });
        expect(raw.split("\n").every((line) => line.startsWith(">"))).toBe(true);
        expect(view.state.selection.main.head).toBe(raw.length);
    });

    it("空选区保留可输入的空白正文", () => {
        mount("", 0);
        insertCallout(view);
        expect(view.state.doc.toString()).toBe("> [!note]\n> \n");
    });

    it("撤销转换不会一并撤销刚输入的正文", () => {
        mount("", 0);
        view.dispatch({ changes: { from: 0, insert: "原文" }, selection: { anchor: 0, head: 2 } });
        insertCallout(view);
        undo(view);
        expect(view.state.doc.toString()).toBe("原文");
    });

    it.each([
        { name: "代码块", run: insertCodeBlock, expected: "```javascript\nx\ny\n```\n" },
        { name: "数学块", run: insertMathBlock, expected: "$$\nx\ny\n$$\n" },
    ])("$name 转换整个多行选区", ({ run, expected }) => {
        mount("x\ny", 0, 3);
        run(view);
        expect(view.state.doc.toString()).toBe(expected);
        undo(view);
        expect(view.state.doc.toString()).toBe("x\ny");
    });

    it.each([
        { name: "分隔线", run: insertHorizontalRule, snippet: "---" },
        {
            name: "表格",
            run: (v: EditorView) => insertTable(v, { row: 2, col: 1 }),
            snippet: "| Column 1 |\n| :--- |\n|     |",
        },
    ])("$name 追加在选区末行之后，保留整段文字", ({ run, snippet }) => {
        const doc = "第一行\n第二行\n第三行";
        mount(doc, 6, 0);
        run(view);
        expect(view.state.doc.toString()).toBe("第一行\n第二行\n\n" + snippet + "\n\n第三行");
        undo(view);
        expect(view.state.doc.toString()).toBe(doc);
    });

    it("图片插入到选区后方，保留原文和后续文本", () => {
        mount("前文选区后文", 2, 4);
        insertImageMarkdown(view, "image.png", "图片");
        expect(view.state.doc.toString()).toBe("前文选区![图片](image.png)后文");
        undo(view);
        expect(view.state.doc.toString()).toBe("前文选区后文");
    });
});

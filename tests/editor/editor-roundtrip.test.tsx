import { describe, expect, test } from "vitest";
import { act } from "react";
import { createTestEditor } from "./setup/createTestEditor";

import LineBreakText from "../fixtures/markdown/line-break.txt?raw";
import headingText from "../fixtures/markdown/heading.txt?raw";
import emphText from "../fixtures/markdown/emphasis.txt?raw";
import blockquoteText from "../fixtures/markdown/blockquote.txt?raw";
import linkText from "../fixtures/markdown/link.txt?raw";
import imageText from "../fixtures/markdown/image.txt?raw";
import listText from "../fixtures/markdown/list.txt?raw";
import mathText from "../fixtures/markdown/math.txt?raw";
import codeText from "../fixtures/markdown/code.txt?raw";

describe("测试编辑器输入输出一致", () => {
    test("验证软换行和硬换行", () => {
        const editorRef = createTestEditor();
        act(() => {
            editorRef.current?.setMarkdown(LineBreakText);
        });
        expect(editorRef.current?.getMarkdown()).toBe(LineBreakText);
    });

    // 标题的验证需要有一次传入传出才能保证正确性
    // 因为 markdown 的标题语法有多种写法
    // 编辑器会对内容进行规范化处理
    // 现在还没有做到区分不同写法的标题，暂时通过这种方式来验证
    test("验证六级标题输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(headingText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    // 加粗和斜体都有多种写法，需要传入传出一次来规范化
    test("验证强调语法", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(emphText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    // blockquote，传入传出规范化验证
    test("验证引用输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(blockquoteText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    test("验证链接输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(linkText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    test("验证图片输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(imageText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    // 列表的验证需要有一次传入传出才能保证正确性
    test("验证列表输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(listText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    // 数学公式的验证需要有一次传入传出才能保证正确性
    test("验证数学公式输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(mathText);
            md = editorRef.current?.getMarkdown() || "";
            editorRef.current?.setMarkdown(md);
        });
        const result = editorRef.current?.getMarkdown() || "";
        expect(result).toBe(md);
    });

    test("验证代码块输入", () => {
        const editorRef = createTestEditor();
        let md = "";
        act(() => {
            editorRef.current?.setMarkdown(codeText);
            md = editorRef.current?.getMarkdown() || "";
        });
        expect(md).toBe(codeText);
    });
});

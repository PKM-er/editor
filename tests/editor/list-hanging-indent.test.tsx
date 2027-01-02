import { EditorView } from "@codemirror/view";
import { CmMarkdownEditor } from "@pkmer/extension-core";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { markdownFeatures } from "../setup/test-features";

afterEach(cleanup);

/** 每行的 [文本, 悬挂缩进标记]；标记值是正文起点距行首的字符数 */
function hangingMarks(doc: string) {
    const { container } = render(<CmMarkdownEditor defaultValue={doc} extensions={markdownFeatures()} readonly={false} />);
    const view = EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
    return Array.from(view.contentDOM.querySelectorAll(".cm-line")).map((el) => [
        el.textContent,
        el.getAttribute("data-cm-md-hanging"),
    ]);
}

describe("hanging indent markers", () => {
    it("marks the content offset of bullet, ordered and task lines", () => {
        expect(
            hangingMarks(
                ["- item", "    - nested", "1. item", "10. item", "- [ ] task", "    - [x] done", "plain", "1) not a list"].join(
                    "\n",
                ),
            ),
        ).toEqual([
            ["•item", "2"],
            ["    •nested", "6"],
            ["1. item", "3"],
            ["10. item", "4"],
            ["task", "6"],
            ["    done", "10"],
            ["plain", null],
            ["1) not a list", null],
        ]);
    });

    it("leaves quote lines and code blocks alone", () => {
        const marks = hangingMarks("> - quoted\n> 1. quoted\n\n```\n- code\n1. code\n```");
        // 引用前缀被隐藏后 `- quoted` / `1. quoted` 仍是普通文本；代码块围栏行由顶栏 widget 渲染
        expect(marks.filter(([text]) => text?.startsWith("- ") || text?.startsWith("1. "))).toEqual([
            ["- quoted", null],
            ["1. quoted", null],
            ["- code", null],
            ["1. code", null],
        ]);
        expect(marks.every(([, mark]) => mark === null)).toBe(true);
    });

    it("follows the marker as the line is edited", () => {
        const { container } = render(
            <CmMarkdownEditor defaultValue={"- [ ] task"} extensions={markdownFeatures()} readonly={false} />,
        );
        const view = EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
        const line = () => view.contentDOM.querySelector(".cm-line")!;
        expect(line().getAttribute("data-cm-md-hanging")).toBe("6");
        // 把 `- [ ] task` 改成 `- task`
        act(() => view.dispatch({ changes: { from: 2, to: 6 } }));
        expect(line().getAttribute("data-cm-md-hanging")).toBe("2");
    });
});

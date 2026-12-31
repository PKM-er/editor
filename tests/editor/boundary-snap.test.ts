import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { createMarkdownLanguageExtension, pkmerCmTheme, pkmerSyntaxHighlighting } from "../markdown-syntax";
import { createLivePreviewExtension } from "../live-preview";

function mountTestView(doc: string): { view: EditorView; host: HTMLElement } {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const state = EditorState.create({
        doc,
        extensions: [
            createMarkdownLanguageExtension(),
            pkmerSyntaxHighlighting,
            pkmerCmTheme,
            createLivePreviewExtension(),
        ],
    });
    const view = new EditorView({ state, parent: host });
    return { view, host };
}

describe("WYSIWYG Inline Boundary Cursor Snapping", () => {
    it("snaps pointer clicks on left/right edges of hidden delimiters to the outside of Markdown symbols", () => {
        const doc = "A **123123** and ==hi== and `code` and [link](https://github.com/PKM-er/editor) and ==**nest**== B";
        const { view, host } = mountTestView(doc);

        try {
            const clickAt = (pos: number) => {
                view.dispatch({
                    selection: EditorSelection.cursor(pos),
                    annotations: Transaction.userEvent.of("select.pointer"),
                });
                return view.state.selection.main.head;
            };

            // **123123**: outer [2, 12], inner [4, 10]
            expect(doc.slice(2, 12)).toBe("**123123**");
            expect(clickAt(4)).toBe(2); // 点左边缘 -> 落到 ** 左边
            expect(clickAt(10)).toBe(12); // 点右边缘 -> 落到 ** 右边
            expect(clickAt(7)).toBe(7); // 点中间 -> 稳稳留在粗体内部

            // ==hi==
            const hiStart = doc.indexOf("==hi==");
            expect(clickAt(hiStart + 2)).toBe(hiStart);
            expect(clickAt(hiStart + 4)).toBe(hiStart + 6);
            expect(clickAt(hiStart + 3)).toBe(hiStart + 3);

            // `code`
            const codeStart = doc.indexOf("`code`");
            expect(clickAt(codeStart + 1)).toBe(codeStart);
            expect(clickAt(codeStart + 5)).toBe(codeStart + 6);
            expect(clickAt(codeStart + 3)).toBe(codeStart + 3);


            // [link](https://github.com/PKM-er/editor)
            const linkStart = doc.indexOf("[link](https://github.com/PKM-er/editor)");
            const linkEnd = linkStart + "[link](https://github.com/PKM-er/editor)".length;
            expect(clickAt(linkStart + 1)).toBe(linkStart);
            expect(clickAt(linkStart + 5)).toBe(linkEnd);
            expect(clickAt(linkStart + 3)).toBe(linkStart + 3);

            // 嵌套 ==**nest**==：一路吸附到最外层 == 的外围
            const nestStart = doc.indexOf("==**nest**==");
            expect(clickAt(nestStart + 4)).toBe(nestStart);
            expect(clickAt(nestStart + 8)).toBe(nestStart + 12);
            expect(clickAt(nestStart + 6)).toBe(nestStart + 6);

            // 实际在 **123123** 左边缘点击后打字 -> 写入 ** 外侧，不污染粗体！
            clickAt(4);
            const cur = view.state.selection.main.head;
            view.dispatch({ changes: { from: cur, to: cur, insert: "PRE" } });
            expect(view.state.doc.toString().startsWith("A PRE**123123**")).toBe(true);
        } finally {
            view.destroy();
            host.remove();
        }
    });

    it("keeps bare # or > visible until a trailing space is typed", () => {
        const { view, host } = mountTestView("#");
        try {
            expect(view.contentDOM.textContent).toBe("#");
            expect(view.contentDOM.querySelector(".cm-md-pending-hash")).not.toBeNull();

            // 键入空格后立即隐藏 `# ` 成型为标题
            view.dispatch({ changes: { from: 1, to: 1, insert: " Title" } });
            expect(view.contentDOM.textContent).toBe("Title");
            expect(view.contentDOM.querySelector(".cm-md-pending-hash")).toBeNull();

            // 单独 `>` 同样不提前隐藏，敲空格后隐藏进入引用态
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: ">" } });
            expect(view.contentDOM.textContent).toBe(">");

            view.dispatch({ changes: { from: 1, to: 1, insert: " Quote" } });
            expect(view.contentDOM.textContent).toBe("Quote");
            expect(view.contentDOM.querySelector(".cm-md-blockquote-line")).not.toBeNull();
        } finally {
            view.destroy();
            host.remove();
        }
    });
});

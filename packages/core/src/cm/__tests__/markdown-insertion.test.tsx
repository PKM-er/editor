import { createRef } from "react";
import { EditorView } from "@codemirror/view";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { PkmerEditorRef } from "../../types";
import { CmMarkdownEditor } from "../cm-editor";

afterEach(cleanup);

it("模板和追加内容保留反向选区，只有显式替换命令可以改写选区", () => {
    const ref = createRef<PkmerEditorRef>();
    const { container } = render(
        <CmMarkdownEditor ref={ref} defaultValue="甲原文乙" readonly={false} showToolbar={false} />,
    );
    const view = EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
    const select = () => view.dispatch({ selection: { anchor: 3, head: 1 } });
    act(() => {
        select();
        ref.current!.insertMarkdown("摘要");
    });
    expect(ref.current!.getMarkdown()).toBe("甲原文摘要乙");
    act(() => {
        select();
        ref.current!.insertMarkdownWithCursor("模板", 1);
    });
    expect(ref.current!.getSelectionRange?.()).toEqual({ from: 4, to: 4 });
    expect(ref.current!.getMarkdown()).toBe("甲原文模板摘要乙");
    act(() => {
        select();
        ref.current!.replaceSelectionWithMarkdown("**原文**");
    });
    expect(ref.current!.getMarkdown()).toBe("甲**原文**模板摘要乙");
});

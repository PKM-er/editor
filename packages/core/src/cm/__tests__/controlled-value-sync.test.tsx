import { createRef, useLayoutEffect, useState } from "react";
import { Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { PkmerEditorRef } from "../../types";
import { CmMarkdownEditor } from "../cm-editor";

afterEach(cleanup);

it("受控 value 的过期快照不会覆盖之后刚输入的文档", () => {
    const ref = createRef<PkmerEditorRef>();
    let view: EditorView;
    let injected = false;

    function Harness() {
        const [value, setValue] = useState("甲\n");
        // 模拟“提交之后、effect 执行之前”又来一笔按键事务：
        // 子级 effect 先于父级 layout effect 执行，父级此时再改文档，旧实现会在之后拿过期快照整篇覆盖
        useLayoutEffect(() => {
            if (injected || value !== "甲乙\n") return;
            injected = true;
            const at = value.length - 1;
            view.dispatch({
                changes: { from: at, insert: "丙" },
                selection: { anchor: at + 1 },
                annotations: Transaction.userEvent.of("input.type"),
            });
        });
        return <CmMarkdownEditor ref={ref} defaultValue="" value={value} readonly={false} onChange={() => setValue(ref.current!.getMarkdown())} />;
    }

    const { container } = render(<Harness />);
    view = EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;

    act(() => {
        view.dispatch({ changes: { from: 1, insert: "乙" } });
    });

    expect(ref.current!.getMarkdown()).toBe("甲乙丙\n");
    expect(view.state.selection.main.head).toBe(3);
    expect(EditorView.findFromDOM(container.querySelector(".cm-editor")!)).toBe(view);
});

it("外部 value 只替换首尾差异区间，差异之外的选区原地保留", () => {
    const ref = createRef<PkmerEditorRef>();
    const initial = "甲乙丙丁\n第二行";
    const { container, rerender } = render(<CmMarkdownEditor ref={ref} defaultValue="" value={initial} readonly={false} />);
    const view = EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
    // 光标落在第二行中间，远离即将插入差异的第一行
    const cursor = "甲乙丙丁\n第".length;
    act(() => {
        view.dispatch({ selection: { anchor: cursor } });
    });

    rerender(<CmMarkdownEditor ref={ref} defaultValue="" value={"甲乙X丙丁\n第二行"} readonly={false} />);

    expect(ref.current!.getMarkdown()).toBe("甲乙X丙丁\n第二行");
    expect(view.state.selection.main.head).toBe(cursor + 1);
    expect(EditorView.findFromDOM(container.querySelector(".cm-editor")!)).toBe(view);

    rerender(<CmMarkdownEditor ref={ref} defaultValue="" value={"完全不同的文档"} readonly={false} />);
    expect(ref.current!.getMarkdown()).toBe("完全不同的文档");
});

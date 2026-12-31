import { EditorView } from "@codemirror/view";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CmMarkdownEditor, createMarkdownLanguageExtension } from "@pkmer/extension-core";
import { task } from "@pkmer/extension-task";

afterEach(cleanup);

it("共享 Markdown 解析器，预览的正文、选区和待办回调各自独立", () => {
    expect(createMarkdownLanguageExtension()).toBe(createMarkdownLanguageExtension());
    const first = vi.fn();
    const second = vi.fn();
    const updated = vi.fn();
    const note = (toggle: () => void, readonly = true) => (
        <CmMarkdownEditor readonly={readonly} defaultValue="- [ ] task" extensions={[task({ onToggle: toggle })]} />
    );
    const a = render(note(first));
    const b = render(note(second));
    const viewOf = (root: HTMLElement) => EditorView.findFromDOM(root.querySelector(".cm-editor")!)!;
    const one = viewOf(a.container);
    const two = viewOf(b.container);
    one.dispatch({ selection: { anchor: 7 } });
    expect(two.state.selection.main.head).toBe(0);
    fireEvent.mouseDown(a.container.querySelector("input")!);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(one.state.doc.toString()).toBe("- [x] task");
    expect(two.state.doc.toString()).toBe("- [ ] task");
    a.unmount();
    b.rerender(note(updated));
    expect(viewOf(b.container)).toBe(two);
    expect(two.state.facet(EditorView.editable)).toBe(false);
    fireEvent.mouseDown(b.container.querySelector("input")!);
    expect(updated).toHaveBeenCalledTimes(1);
    b.rerender(note(updated, false));
    expect(viewOf(b.container)).toBe(two);
    expect(two.state.facet(EditorView.editable)).toBe(true);
    b.rerender(note(updated));
    expect(viewOf(b.container)).toBe(two);
    expect(two.state.facet(EditorView.editable)).toBe(false);
    fireEvent.mouseDown(b.container.querySelector("input")!);
    expect(updated).toHaveBeenCalledTimes(2);
    expect(second).not.toHaveBeenCalled();
});

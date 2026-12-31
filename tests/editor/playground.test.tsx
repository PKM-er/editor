import { Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../playground/App";
import lineBreak from "../../playground/docs/basic-syntax/line-break.md?raw";
import toMarkdown from "../../playground/docs/mixed-syntax/toMarkdown.md?raw";

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function setClipboard(clipboard: { writeText: (text: string) => Promise<void> } | undefined) {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: clipboard });
}

function renderPlayground() {
    const { container } = render(
        <StrictMode>
            <App />
        </StrictMode>,
    );
    const source = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Markdown 源码" });
    const editorElement = container.querySelector<HTMLElement>(".playground-editor .cm-editor")!;
    const editor = EditorView.findFromDOM(editorElement)!;
    return { source, editor, editorElement };
}

afterEach(() => {
    cleanup();
    if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
    } else {
        Reflect.deleteProperty(navigator, "clipboard");
    }
});

describe("Markdown playground", () => {
    it("keeps both editors in sync without remounting or changing Markdown whitespace", () => {
        const { source, editor, editorElement } = renderPlayground();
        expect(source.value).toContain("# Pkmer Markdown");
        expect(editor.state.doc.toString()).toBe(source.value);

        const sourceEdit = "# Heading\n\n**bold**  \n\n\nLast line\n";
        fireEvent.change(source, { target: { value: sourceEdit.replace(/\n/g, "\r\n") } });
        expect(source.value).toBe(sourceEdit);
        expect(editor.state.doc.toString()).toBe(sourceEdit);
        expect(EditorView.findFromDOM(editorElement)).toBe(editor);
        expect(screen.getByRole("textbox", { name: "所见即所得" }).contains(editor.contentDOM)).toBe(true);

        const pasted = "\n`code`  \n";
        const cursor = sourceEdit.length + pasted.length;
        act(() => {
            editor.dispatch({
                changes: { from: editor.state.doc.length, insert: pasted },
                selection: { anchor: cursor },
                annotations: Transaction.userEvent.of("input.paste"),
            });
        });
        expect(source.value).toBe(sourceEdit + pasted);
        expect(editor.state.selection.main.head).toBe(cursor);

        fireEvent.change(source, { target: { value: "" } });
        expect(editor.state.doc.toString()).toBe("");
        fireEvent.change(source, { target: { value: "second edit" } });
        act(() => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length } }));
        expect(source.value).toBe("");
    });

    it("reflects task toggles and continuation in the source field", () => {
        const { source, editor, editorElement } = renderPlayground();
        fireEvent.change(source, { target: { value: "- [ ] a task\n" } });
        fireEvent.mouseDown(editorElement.querySelector(".cm-md-task-checkbox input")!);
        expect(source.value).toBe("- [x] a task\n");
        fireEvent.mouseDown(editorElement.querySelector(".cm-md-task-checkbox input")!);
        expect(source.value).toBe("- [ ] a task\n");
        act(() => editor.dispatch({ selection: { anchor: editor.state.doc.line(1).to } }));
        fireEvent.keyDown(editor.contentDOM, { key: "Enter" });
        expect(source.value).toBe("- [ ] a task\n- [ ] \n");
    });

    it("toggles the narrow-layout sample disclosure", () => {
        renderPlayground();
        const toggle = screen.getByRole("button", { name: "测试样例" });
        const sidebar = screen.getByRole("complementary", { name: "测试样例" });
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        expect(sidebar.getAttribute("data-expanded")).toBe("false");
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        expect(sidebar.getAttribute("data-expanded")).toBe("true");
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
    });

    it("copies raw samples from each group without overwriting the current draft", async () => {
        const writeText = vi.fn(async (_text: string) => {});
        setClipboard({ writeText });
        const { source, editor } = renderPlayground();
        const draft = "Keep **this** draft  \n";
        fireEvent.change(source, { target: { value: draft } });
        const status = screen.getByRole("status");

        fireEvent.click(screen.getByRole("button", { name: "Line Break" }));
        await waitFor(() => expect(status.textContent).toContain("已复制 Line Break"));
        expect(writeText).toHaveBeenNthCalledWith(1, lineBreak);

        fireEvent.click(screen.getByRole("button", { name: "To Markdown" }));
        await waitFor(() => expect(status.textContent).toContain("已复制 To Markdown"));
        expect(writeText).toHaveBeenNthCalledWith(2, toMarkdown);
        expect(source.value).toBe(draft);
        expect(editor.state.doc.toString()).toBe(draft);
    });

    it.each([undefined, { writeText: vi.fn().mockRejectedValue(new Error("Access denied")) }])(
        "reports clipboard failure without changing the document (%s)",
        async (clipboard) => {
            setClipboard(clipboard);
            const { source, editor } = renderPlayground();
            const before = source.value;

            fireEvent.click(screen.getByRole("button", { name: "Heading" }));
            await waitFor(() => expect(screen.getByRole("status").textContent).toContain("无法复制 Heading"));
            expect(source.value).toBe(before);
            expect(editor.state.doc.toString()).toBe(before);
        },
    );
});

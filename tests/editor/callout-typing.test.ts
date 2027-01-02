import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { blockquote } from "@pkmer/extension-blockquote";
import { callout } from "@pkmer/extension-callout";
import { assembleFeatures, createLivePreviewExtension } from "@pkmer/extension-core";
import { afterEach, expect, it, vi } from "vitest";

let view: EditorView;

function mount(doc: string) {
    view = new EditorView({
        parent: document.body,
        state: EditorState.create({
            doc,
            extensions: [assembleFeatures([blockquote(), callout()]), createLivePreviewExtension()],
        }),
    });
    view.focus();
    return view;
}

afterEach(() => view.destroy());

it("focuses the new title as soon as the user finishes typing the callout header", () => {
    const doc = "> [!note]\n\n> [!note\n\nAfter";
    const view = mount(doc);
    const at = doc.lastIndexOf("note") + "note".length;
    view.dispatch({ selection: { anchor: at } });
    view.dispatch({ changes: { from: at, insert: "]" }, selection: { anchor: at + 1 }, userEvent: "input.type" });

    const titles = view.contentDOM.querySelectorAll<HTMLTextAreaElement>(".pkmer-callout-title-input");
    expect(titles).toHaveLength(2);
    expect(document.activeElement).toBe(titles[1]);
    expect(titles[1].value).toBe("");
    expect(titles[1].selectionStart).toBe(0);
    expect(view.state.doc.toString()).toBe(doc.slice(0, at) + "]" + doc.slice(at));

    titles[1].value = "New title";
    titles[1].dispatchEvent(new Event("input", { bubbles: true }));
    titles[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(view.contentDOM.querySelectorAll(".pkmer-callout-content .cm-content")[1]);
    expect(view.state.doc.toString()).toBe(doc.slice(0, at) + "] New title" + doc.slice(at));
});

it("hands off focus after a native text edit at the end of the document", async () => {
    const view = mount("> [!note");
    const at = view.state.doc.length;
    view.dispatch({ selection: { anchor: at } });
    const { node, offset } = view.domAtPos(at, -1);
    expect(node).toBeInstanceOf(Text);
    (node as Text).insertData(offset, "]");
    document.getSelection()!.collapse(node, offset + 1);
    view.contentDOM.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "]" }));

    await vi.waitFor(() => expect(view.state.doc.toString()).toBe("> [!note]"));
    expect(document.activeElement).toBe(view.contentDOM.querySelector(".pkmer-callout-title-input"));
});

it.each(["input.paste", undefined])("keeps focus in the parent editor on a non-typing update (%s)", (userEvent) => {
    const view = mount("> [!note");
    const at = view.state.doc.length;
    view.dispatch({ changes: { from: at, insert: "]" }, selection: { anchor: at + 1 }, userEvent });

    expect(view.contentDOM.querySelector(".pkmer-callout-title-preview")?.textContent).toBe("Note");
    expect(document.activeElement).toBe(view.contentDOM);
});

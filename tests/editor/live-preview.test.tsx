import { forceParsing, syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { assembleFeatures, createLivePreviewExtension } from "@pkmer/extension-core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import App from "../../playground/App";
import { markdownFeatures } from "../setup/test-features";

let view: EditorView | undefined;
afterEach(() => {
    view?.destroy();
    view = undefined;
    cleanup();
});

it("hides markers when the background parser reaches already visible lines", () => {
    // The long first paragraph extends beyond the initial parse window, but all lines are visible.
    const doc = `${"plain text ".repeat(370)}\n\n# Heading\n\n> > **text**\n`;
    view = new EditorView({
        state: EditorState.create({
            doc,
            extensions: [assembleFeatures(markdownFeatures()), createLivePreviewExtension()],
        }),
    });
    const { state, viewport } = view;
    expect(syntaxTree(state).length).toBeLessThan(doc.length);
    expect(view.contentDOM.textContent).toContain("# Heading");
    expect(view.contentDOM.textContent).toContain("> > **text**");

    expect(forceParsing(view, state.doc.length, 1000)).toBe(true);
    expect(syntaxTree(view.state)).not.toBe(syntaxTree(state));
    expect(view.state.doc).toBe(state.doc);
    expect(view.state.selection.eq(state.selection)).toBe(true);
    expect(view.viewport).toEqual(viewport);
    expect(view.contentDOM.textContent).not.toContain("# Heading");
    expect(view.contentDOM.querySelector('[data-cm-md-quote-depth="2"]')?.textContent).toBe("text");
});

it("preserves Markdown markers in the playground source pane but hides them in the rendered editor", () => {
    const { container } = render(<App />);
    const source = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Markdown 源码" });
    const draft = "# Heading\n\n**bold** and *italic*\n\n> > ## Nested **heading**";
    fireEvent.change(source, { target: { value: draft } });

    const lines = Array.from(container.querySelectorAll(".playground-editor .cm-line"), (line) => line.textContent);
    expect(lines.filter(Boolean)).toEqual(["Heading", "bold and italic", "Nested heading"]);
    expect(container.querySelector('[data-cm-md-quote-depth="2"]')?.textContent).toBe("Nested heading");
    expect(source.value).toBe(draft);
});

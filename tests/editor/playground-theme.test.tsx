import { EditorView } from "@codemirror/view";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it } from "vitest";
import App from "../../playground/App";

afterEach(cleanup);

it("switches between dark and light without remounting the playground editor or losing its draft", () => {
    const { container } = render(
        <StrictMode>
            <App />
        </StrictMode>,
    );
    const getEditor = () => EditorView.findFromDOM(container.querySelector(".playground-editor .cm-editor")!);
    const getSource = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Markdown 源码" });
    const editor = getEditor();
    const draft = "# Theme test\n\n**Draft**\n";
    fireEvent.change(getSource(), { target: { value: draft } });

    expect(document.body.classList.contains("dark")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "切换到亮色主题" }));
    expect(document.body.classList.contains("dark")).toBe(false);
    expect(document.body.classList.contains("light")).toBe(true);
    expect(getEditor()).toBe(editor);
    expect(getEditor()?.state.doc.toString()).toBe(draft);
    expect(getSource().value).toBe(draft);

    fireEvent.click(screen.getByRole("button", { name: "切换到暗色主题" }));
    expect(document.body.classList.contains("dark")).toBe(true);
    expect(document.body.classList.contains("light")).toBe(false);
    expect(getEditor()).toBe(editor);
    expect(getSource().value).toBe(draft);
});

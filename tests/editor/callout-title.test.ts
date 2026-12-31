import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { callout } from "@pkmer/extension-callout";
import { assembleFeatures, createLivePreviewExtension } from "@pkmer/extension-core";
import { afterEach, describe, expect, it, vi } from "vitest";

let host: HTMLElement;
let view: EditorView;

function mount(doc: string, readonly = false) {
    host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView({
        parent: host,
        state: EditorState.create({
            doc,
            extensions: [assembleFeatures([callout()]), createLivePreviewExtension({ readonly })],
        }),
    });
    return {
        preview: host.querySelector<HTMLElement>(".pkmer-callout-title-preview")!,
        input: host.querySelector<HTMLTextAreaElement>(".pkmer-callout-title-input"),
        editor: host.querySelector<HTMLElement>(".pkmer-callout-title-editor"),
        sizer: host.querySelector<HTMLElement>(".pkmer-callout-title-sizer"),
        body: host.querySelector<HTMLElement>(".pkmer-callout-content .cm-content")!,
    };
}

afterEach(() => {
    view.destroy();
    host.remove();
});

describe("Callout title preview", () => {
    it("renders inline Markdown, edits source, and rerenders on Enter to the body", () => {
        const { preview, input, editor, body } = mount("> [!tip] **重点** 与 *斜体*\n> 正文");
        expect(preview.querySelector("strong")?.textContent).toBe("重点");
        expect(preview.querySelector("em")?.textContent).toBe("斜体");
        expect(editor!.hidden).toBe(true);
        expect(host.querySelector(".pkmer-callout-title-edit-btn")).toBeNull();

        preview.click();
        expect(document.activeElement).toBe(input);
        expect(input!.value).toBe("**重点** 与 *斜体*");
        input!.value = "新标题：`code`";
        input!.dispatchEvent(new Event("input", { bubbles: true }));
        input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
        expect(document.activeElement).toBe(input);

        input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(body);
        expect(preview.hidden).toBe(false);
        expect(preview.querySelector("code")?.textContent).toBe("code");
        expect(view.state.doc.toString()).toBe("> [!tip] 新标题：`code`\n> 正文");

        body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(input);
        expect(input!.value).toBe("新标题：`code`");
    });

    it("keeps the default title out of the source and updates it when the type changes", () => {
        const { preview, input } = mount("> [!note]\n> 正文");
        expect(preview.textContent).toBe("Note");
        preview.focus();
        preview.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(input);
        expect(input!.value).toBe("");
        input!.blur();
        expect(preview.hidden).toBe(false);
        expect(view.state.doc.toString()).toBe("> [!note]\n> 正文");

        view.dispatch({ changes: { from: 4, to: 8, insert: "tip" } });
        expect(host.querySelector(".pkmer-callout-title-preview")?.textContent).toBe("Tip");
    });

    it("edits a long title with soft wraps and keeps pasted text on one Markdown line", () => {
        const title = "**" + "LongUnbrokenTitle".repeat(10) + "**";
        const { preview, input, sizer, editor, body } = mount(`> [!note] ${title}\n> Body`);
        preview.click();
        expect(input!.wrap).toBe("soft");
        expect(input!.value).toBe(title);
        expect(sizer!.textContent).toBe(title + "\u200b");
        expect(editor!.parentElement!.dataset.editing).toBe("true");

        // jsdom has no layout; simulate the mirror occupying several visual lines.
        input!.style.lineHeight = "20px";
        vi.spyOn(sizer!, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 120, 60));
        input!.setSelectionRange(5, 5);
        const arrow = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
        expect(input!.dispatchEvent(arrow)).toBe(true);
        expect(document.activeElement).toBe(input);

        input!.value = `${title}\n下一行\n第三行`;
        input!.dispatchEvent(new Event("input", { bubbles: true }));
        expect(sizer!.textContent).toBe(title + " 下一行 第三行\u200b");
        expect(input!.value).toBe(title + " 下一行 第三行");
        input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(body);
        expect(editor!.hidden).toBe(true);
        expect(editor!.parentElement!.dataset.editing).toBeUndefined();
        expect(view.state.doc.toString()).toBe(`> [!note] ${title} 下一行 第三行\n> Body`);
    });

    it("keeps links separate from the click-to-edit surface", () => {
        const { preview, editor } = mount("> [!note] Open [docs](https://example.com)");
        const link = preview.querySelector("a")!;
        link.addEventListener("click", (event) => event.preventDefault());
        link.click();
        expect(link.target).toBe("_blank");
        expect(editor!.hidden).toBe(true);
        expect(preview.hidden).toBe(false);
    });

    it("renders the same formatting in read-only mode without a title editor", () => {
        const { preview, input } = mount("> [!note] ~~旧~~ ==高亮== [链接](https://example.com)", true);
        expect(preview.querySelector("del")?.textContent).toBe("旧");
        expect(preview.querySelector("mark")?.textContent).toBe("高亮");
        expect(preview.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
        expect(input).toBeNull();
    });
});

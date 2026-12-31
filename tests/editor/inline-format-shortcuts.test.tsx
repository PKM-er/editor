import { EditorView } from "@codemirror/view";
import { CmMarkdownEditor, toggleInlineWrap } from "@pkmer/extension-core";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { markdownFeatures } from "../setup/test-features";

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

function mountEditor(text: string, extensions = markdownFeatures(), readonly = false) {
    const { container } = render(<CmMarkdownEditor defaultValue={text} extensions={extensions} readonly={readonly} />);
    return EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
}

function mountAtCursor(markdown: string) {
    const pos = markdown.indexOf("|");
    const view = mountEditor(markdown.replace("|", ""));
    act(() => view.dispatch({ selection: { anchor: pos } }));
    return view;
}

function press(view: EditorView, key: string, shiftKey = false) {
    const mac = /Mac/.test(navigator.platform);
    const letter = key.toUpperCase();
    return fireEvent.keyDown(view.contentDOM, {
        key,
        code: `Key${letter}`,
        keyCode: letter.charCodeAt(0),
        shiftKey,
        ctrlKey: !mac,
        metaKey: mac,
    });
}

function expectCursor(view: EditorView, markdown: string) {
    expect(view.state.doc.toString()).toBe(markdown.replace("|", ""));
    const { anchor, head } = view.state.selection.main;
    expect([anchor, head]).toEqual([markdown.indexOf("|"), markdown.indexOf("|")]);
}

const formats = [
    { name: "bold", key: "b", left: "**", right: "**" },
    { name: "italic", key: "i", left: "*", right: "*" },
    { name: "highlight", key: "h", left: "==", right: "==" },
    { name: "underline", key: "u", left: "<u>", right: "</u>" },
    { name: "strikethrough", key: "X", shift: true, left: "~~", right: "~~" },
];

describe.each(formats)("$name shortcut", ({ key, shift, left, right }) => {
    it("toggles the current word without moving the caret within it", () => {
        const view = mountAtCursor("Earlier\nA wo|rd, here.");
        expect(press(view, key, shift)).toBe(false);
        expectCursor(view, `Earlier\nA ${left}wo|rd${right}, here.`);
        press(view, key, shift);
        expectCursor(view, "Earlier\nA wo|rd, here.");
    });

    it("toggles a Chinese word inside an unspaced sentence", () => {
        const view = mountAtCursor("我爱北|京天安门。");
        press(view, key, shift);
        expectCursor(view, `我爱${left}北|京${right}天安门。`);
        press(view, key, shift);
        expectCursor(view, "我爱北|京天安门。");
    });

    it("removes an existing Chinese wrapper even if segmentation puts the caret at a word boundary", () => {
        const view = mountAtCursor(`来自${left}中华|人民共和国${right}。`);
        press(view, key, shift);
        expectCursor(view, "来自中华|人民共和国。");
    });

    it("toggles only the explicit selection, even inside a word", () => {
        const view = mountEditor("word");
        act(() => view.dispatch({ selection: { anchor: 1, head: 3 } }));
        press(view, key, shift);
        expect(view.state.doc.toString()).toBe(`w${left}or${right}d`);
        expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe("or");
        press(view, key, shift);
        expect(view.state.doc.toString()).toBe("word");
        expect(view.state.selection.main).toMatchObject({ anchor: 1, head: 3 });
    });

    it.each(["A |word", "word|,", "A | word", "word,|!", "A\n|"])("inserts empty markers at %j", (markdown) => {
        const view = mountAtCursor(markdown);
        press(view, key, shift);
        expectCursor(view, markdown.replace("|", `${left}|${right}`));
    });
});

it("uses Chinese word segmentation, distinguishing a word interior from a boundary", () => {
    const interior = mountAtCursor("我爱北|京天安门。");
    press(interior, "b");
    expectCursor(interior, "我爱**北|京**天安门。");

    const boundary = mountAtCursor("我爱北京|天安门。");
    press(boundary, "b");
    expectCursor(boundary, "我爱北京**|**天安门。");
});

it("falls back to CodeMirror word boundaries when Intl.Segmenter is unavailable", () => {
    vi.stubGlobal("Intl", Object.create(Intl, { Segmenter: { value: undefined } }));
    const view = mountAtCursor("我爱北|京天安门。");
    press(view, "b");
    expectCursor(view, "**我爱北|京天安门**。");
});

it.each([
    ["i", "**wo|rd**"],
    ["b", "*wo|rd*"],
])("toggles %s without losing the other star-delimited format", (key, markdown) => {
    const view = mountAtCursor(markdown);
    press(view, key);
    expectCursor(view, "***wo|rd***");
    press(view, key);
    expectCursor(view, markdown);
});

it("uses the editor's default selection undo only when the underline extension is absent", () => {
    const withUnderline = mountAtCursor("wo|rd");
    press(withUnderline, "u");
    expectCursor(withUnderline, "<u>wo|rd</u>");

    const withoutUnderline = mountEditor("word", []);
    act(() => withoutUnderline.dispatch({ selection: { anchor: 2 } }));
    press(withoutUnderline, "u");
    expectCursor(withoutUnderline, "|word");
});

it("undoes each word formatting operation separately", () => {
    const view = mountAtCursor("wo|rd");
    press(view, "b");
    press(view, "h");
    press(view, "z");
    expectCursor(view, "**wo|rd**");
    press(view, "z");
    expectCursor(view, "wo|rd");
});

it("leaves the selection-only command used by formatting buttons unchanged", () => {
    const view = mountAtCursor("wo|rd");
    act(() => toggleInlineWrap(view, "**"));
    expectCursor(view, "wo**|**rd");
});

it("does not run formatting shortcuts in a read-only editor", () => {
    const view = mountEditor("word", markdownFeatures(), true);
    act(() => view.dispatch({ selection: { anchor: 2 } }));
    press(view, "u");
    expectCursor(view, "wo|rd");
});

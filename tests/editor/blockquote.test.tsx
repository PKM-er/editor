import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { CmMarkdownEditor } from "@pkmer/extension-core";
import { toggleBlockquote } from "@pkmer/extension-blockquote";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { markdownFeatures } from "../setup/test-features";

afterEach(cleanup);

function mountEditor(text: string) {
    const { container } = render(
        <CmMarkdownEditor defaultValue={text} extensions={markdownFeatures()} readonly={false} />,
    );
    return EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
}

function mountAtCursor(markdown: string) {
    const pos = markdown.indexOf("|");
    const view = mountEditor(markdown.replace("|", ""));
    act(() => view.dispatch({ selection: { anchor: pos } }));
    return view;
}

function pressEnter(view: EditorView) {
    return fireEvent.keyDown(view.contentDOM, { key: "Enter", code: "Enter", keyCode: 13 });
}

function pressBackspace(view: EditorView) {
    return fireEvent.keyDown(view.contentDOM, { key: "Backspace", code: "Backspace", keyCode: 8 });
}

function expectCursor(view: EditorView, markdown: string) {
    expect(view.state.doc.toString()).toBe(markdown.replace("|", ""));
    const { anchor, head } = view.state.selection.main;
    expect([anchor, head]).toEqual([markdown.indexOf("|"), markdown.indexOf("|")]);
}

/**
 * 各行的 [可见文本, 引用层级]；层级为 null 表示该行不是引用行。
 * 只取这个编辑器自己的行，不含 Callout 正文这类嵌套子编辑器里的行。
 */
function quoteLines(view: EditorView) {
    return Array.from(view.contentDOM.querySelectorAll(".cm-line"))
        .filter((el) => el.closest(".cm-content") === view.contentDOM)
        .map((el) => [
            el.textContent ?? "",
            el.classList.contains("cm-md-blockquote-line") ? el.getAttribute("data-cm-md-quote-depth") : null,
        ]);
}

describe("nested blockquote rendering", () => {
    it("hides every level and marks each line with its depth", () => {
        const view = mountEditor("> line 1\n> > line 2\n> > > line 3");
        expect(quoteLines(view)).toEqual([
            ["line 1", "1"],
            ["line 2", "2"],
            ["line 3", "3"],
        ]);
    });

    it("renders bare `>` separator lines as empty quote lines at their depth", () => {
        const view = mountEditor(
            "> line 1\n>\n> > line 1.1\n> >\n> > > line 1.1.1\n> > line 1.2\n>\n> line 2",
        );
        expect(quoteLines(view)).toEqual([
            ["line 1", "1"],
            ["", "1"],
            ["line 1.1", "2"],
            ["", "2"],
            ["line 1.1.1", "3"],
            ["line 1.2", "2"],
            ["", "1"],
            ["line 2", "1"],
        ]);
    });

    it("recognizes compact and loosely spaced markers", () => {
        const view = mountEditor(">>b\n>   >   c\n  > d\n> >e\n");
        expect(quoteLines(view)).toEqual([
            ["b", "2"],
            ["  c", "2"],
            ["d", "1"],
            ["e", "2"],
            ["", null],
        ]);
    });

    it("clamps very deep quotes instead of losing the indentation", () => {
        const depth = 10;
        const view = mountEditor(`${"> ".repeat(depth)}text\n`);
        expect(quoteLines(view)).toEqual([["text", "8"], ["", null]]);
    });

    it("leaves a `>` that is still being typed at the end of the document", () => {
        expect(quoteLines(mountEditor(">"))).toEqual([[">", null]]);
        expect(quoteLines(mountEditor("> a\n>"))).toEqual([
            ["a", "1"],
            [">", null],
        ]);
        expect(quoteLines(mountEditor("> a\n> >"))).toEqual([
            ["a", "1"],
            [">", "1"],
        ]);
    });

    it("does not mistake code content inside a quote for a quote marker", () => {
        // 引用里的围栏代码块：第二行开头的 `>` 是代码内容，只有第一个 `>` 是引用标记
        const view = mountEditor("> ```\n> > code\n> ```");
        expect(quoteLines(view)).toEqual([
            ["```", "1"],
            ["> code", "1"],
            ["```", "1"],
        ]);
        // 缩进代码块与 HTML 块里的 `>` 同理
        expect(quoteLines(mountEditor(">     indented\n>     > x"))).toEqual([
            ["    indented", "1"],
            ["    > x", "1"],
        ]);
        expect(quoteLines(mountEditor("> <div>\n> > x"))).toEqual([
            ["<div>", "1"],
            ["> x", "1"],
        ]);
    });

    it("hides actual quote prefixes on fenced code lines inside a list", () => {
        const view = mountEditor("> - ```\n>   > code\n>   ```");
        expect(quoteLines(view)).toEqual([
            ["- ```", "1"],
            ["  > code", "1"],
            ["  ```", "1"],
        ]);
    });

    it("still renders ordinary nesting after an incomplete callout header", () => {
        const view = mountEditor("> [!incomplete\n> > **quoted**");
        expect(quoteLines(view)).toEqual([
            ["[!incomplete", "1"],
            ["quoted", "2"],
        ]);
    });

    it("leaves callouts to the callout feature but renders quotes inside their bodies", () => {
        const view = mountEditor("> [!note] Title\n> > quoted\n> body");
        expect(quoteLines(view)).toEqual([]);
        const child = EditorView.findFromDOM(view.dom.querySelector<HTMLElement>(".pkmer-callout-content .cm-content")!)!;
        expect(quoteLines(child)).toEqual([
            ["quoted", "1"],
            ["body", null],
        ]);
    });
});

describe("Enter on an empty quote line", () => {
    it("exits a top-level quote", () => {
        const view = mountAtCursor("> a\n> |");
        expect(pressEnter(view)).toBe(false);
        expectCursor(view, "> a\n|");
    });

    it("removes one level at a time when nested", () => {
        const view = mountAtCursor("> a\n> > |");
        pressEnter(view);
        expectCursor(view, "> a\n> |");
        pressEnter(view);
        expectCursor(view, "> a\n|");
    });

    it("exits a nested quote that has nothing above it", () => {
        const view = mountAtCursor("> > > |");
        pressEnter(view);
        expectCursor(view, "> > |");
        pressEnter(view);
        expectCursor(view, "> |");
        pressEnter(view);
        expectCursor(view, "|");
    });

    it("keeps the previous lines untouched", () => {
        // 自带续行会顺手删掉上一行标记后的空格，这里退出时上一行原样保留
        const view = mountAtCursor("> a\n> \n> > |");
        pressEnter(view);
        expectCursor(view, "> a\n> \n> |");
    });

    it("still continues a non-empty line at the same depth", () => {
        const view = mountAtCursor("> > a|");
        pressEnter(view);
        expectCursor(view, "> > a\n> > |");
    });

    it("lets an empty list item inside a quote leave the list first", () => {
        const view = mountAtCursor("> a\n> > - |");
        pressEnter(view);
        expectCursor(view, "> a\n> > |");
        pressEnter(view);
        expectCursor(view, "> a\n> |");
    });

    it("does not touch `>` characters inside code", () => {
        // 引用里的围栏代码：行尾的 `> >` 是代码内容，不能当成空引用行改写；换行交给默认处理
        const view = mountAtCursor("> ```\n> >|\n> ```");
        pressEnter(view);
        expect(view.state.doc.toString()).toMatch(/^> ```\n> >\n+> ```$/);
    });

    it("is undone in a single step", () => {
        const view = mountAtCursor("> a\n> > |");
        pressEnter(view);
        act(() => undo(view));
        expectCursor(view, "> a\n> > |");
    });

    it("also applies inside nested editors such as callout bodies", () => {
        const view = mountEditor("> [!note] Title\n> > a\n> > \n");
        const child = EditorView.findFromDOM(view.dom.querySelector<HTMLElement>(".pkmer-callout-content .cm-content")!)!;
        act(() => child.dispatch({ selection: { anchor: child.state.doc.length } }));
        pressEnter(child);
        expectCursor(child, "> a\n|");
    });
});

describe("other blockquote commands with nesting", () => {
    it("Backspace removes one level at a time", () => {
        const view = mountAtCursor("> > > |a");
        pressBackspace(view);
        expectCursor(view, "> > |a");
        pressBackspace(view);
        expectCursor(view, "> |a");
        pressBackspace(view);
        expectCursor(view, "|a");
    });

    it("turns off a quote without deleting a literal > in indented code", () => {
        const view = mountAtCursor(">     > code|");
        act(() => toggleBlockquote(view));
        expect(view.state.doc.toString()).toBe("    > code");
        act(() => toggleBlockquote(view));
        expect(view.state.doc.toString()).toBe("    > code");
    });

    it("toggleBlockquote removes every level when turning a quote off", () => {
        const view = mountEditor("x\n> > a\n> > > b\ny");
        act(() => view.dispatch({ selection: { anchor: 2, head: 15 } }));
        act(() => toggleBlockquote(view));
        expect(view.state.doc.toString()).toBe("x\na\nb\ny");
        act(() => toggleBlockquote(view));
        expect(view.state.doc.toString()).toBe("x\n> a\n> b\ny");
    });
});

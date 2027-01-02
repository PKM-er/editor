import { indentUnit, syntaxTree } from "@codemirror/language";
import { undo } from "@codemirror/commands";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { CmMarkdownEditor, indentSelectedLines, indentSettings } from "@pkmer/extension-core";
import { blockquote } from "@pkmer/extension-blockquote";
import { list } from "@pkmer/extension-list";
import { task } from "@pkmer/extension-task";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { markdownFeatures } from "../setup/test-features";

afterEach(cleanup);

type Options = { extensions?: readonly Extension[]; readonly?: boolean; tabSize?: number };

function mountEditor(text: string, { extensions = markdownFeatures(), readonly = false, tabSize }: Options = {}) {
    const { container } = render(
        <CmMarkdownEditor defaultValue={text} extensions={extensions} readonly={readonly} tabSize={tabSize} />,
    );
    return EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
}

function mountAtCursor(markdown: string, options: Options = {}) {
    const pos = markdown.indexOf("|");
    const view = mountEditor(markdown.replace("|", ""), options);
    act(() => view.dispatch({ selection: { anchor: pos } }));
    return view;
}

/** 返回 false 表示按键已被编辑器处理（阻止了浏览器默认行为） */
function pressTab(view: EditorView, shiftKey = false) {
    return fireEvent.keyDown(view.contentDOM, { key: "Tab", code: "Tab", keyCode: 9, shiftKey });
}

function pressEnter(view: EditorView) {
    return fireEvent.keyDown(view.contentDOM, { key: "Enter", code: "Enter", keyCode: 13 });
}

function pressIndentMore(view: EditorView) {
    const mac = /Mac/.test(navigator.platform);
    return fireEvent.keyDown(view.contentDOM, { key: "]", code: "BracketRight", keyCode: 221, ctrlKey: !mac, metaKey: mac });
}

function expectCursor(view: EditorView, markdown: string) {
    expect(view.state.doc.toString()).toBe(markdown.replace("|", ""));
    const { anchor, head } = view.state.selection.main;
    expect([anchor, head]).toEqual([markdown.indexOf("|"), markdown.indexOf("|")]);
}

describe("Tab / Shift-Tab on lists", () => {
    it.each([
        ["- a\n- b|", "- a\n    - b|"],
        ["* a\n* b|", "* a\n    * b|"],
        ["1. a\n2. b|", "1. a\n    2. b|"],
        ["- [ ] a\n- [ ] b|", "- [ ] a\n    - [ ] b|"],
        ["- [x] a\n- [ ] b|", "- [x] a\n    - [ ] b|"],
    ])("nests %j under the previous item", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressTab(view)).toBe(false);
        expectCursor(view, after);
    });

    it("nests an empty item right after Enter", () => {
        const view = mountAtCursor("- a|");
        pressEnter(view);
        expectCursor(view, "- a\n- |");
        pressTab(view);
        expectCursor(view, "- a\n    - |");
    });

    it("keeps the caret on the same character", () => {
        const view = mountAtCursor("- a\n- b|c");
        pressTab(view);
        expectCursor(view, "- a\n    - b|c");
    });

    it("nests at most one level deeper than the previous line", () => {
        const view = mountAtCursor("- a\n- b|");
        pressTab(view);
        expectCursor(view, "- a\n    - b|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "- a\n    - b|");
        pressTab(view);
        expectCursor(view, "- a\n    - b|");
    });

    it("nests under the previous line even when it is already deeper", () => {
        const view = mountAtCursor("- a\n    - b\n- c|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "- a\n    - b\n        - c|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "- a\n    - b\n        - c|");

        const sibling = mountAtCursor("- a\n    - b\n    - c|");
        pressTab(sibling);
        expectCursor(sibling, "- a\n    - b\n        - c|");
    });

    it("keeps the result a real nested list in Markdown", () => {
        // 子项只能缩进到父项正文列到正文列 + 3 之间，再深就成了列表项内的缩进代码块（语法树里只剩一个列表）
        const listCount = (view: EditorView, name: string) =>
            syntaxTree(view.state).toString().split(`${name}(`).length - 1;
        for (const [markdown, options, expected] of [
            ["- a\n- b|", {}, "- a\n    - b|"],
            ["- [ ] a\n- [ ] b|", {}, "- [ ] a\n    - [ ] b|"],
            ["- a\n- b|", { tabSize: 2 }, "- a\n  - b|"],
            ["- a\n- b|", { tabSize: 8 }, "- a\n     - b|"],
        ] as const) {
            const view = mountAtCursor(markdown, options);
            pressTab(view);
            expectCursor(view, expected);
            expect(listCount(view, "BulletList")).toBe(2);
        }

        const ordered = mountAtCursor("1. a\n2. b|", { tabSize: 2 });
        pressTab(ordered);
        expectCursor(ordered, "1. a\n   2. b|");
        expect(listCount(ordered, "OrderedList")).toBe(2);
    });

    it("still nests across a blank line or an indented continuation line", () => {
        const loose = mountAtCursor("- a\n\n- b|");
        pressTab(loose);
        expectCursor(loose, "- a\n\n    - b|");

        const continued = mountAtCursor("- a\n  more\n- b|");
        pressTab(continued);
        expectCursor(continued, "- a\n  more\n    - b|");
    });

    it.each(["- a|", "para\n- a|", "> - a|", ">> - a|"])("leaves %j alone when there is nothing to nest under", (markdown) => {
        const view = mountAtCursor(markdown);
        expect(pressTab(view)).toBe(false);
        expectCursor(view, markdown);
    });

    it.each([
        ["- a\n    - b|", "- a\n- b|"],
        ["- a\n  - b|", "- a\n- b|"],
        ["- a\n\t- b|", "- a\n- b|"],
        ["1. a\n    1. b|", "1. a\n1. b|"],
        ["- [ ] a\n    - [ ] b|", "- [ ] a\n- [ ] b|"],
    ])("outdents %j", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, after);
    });

    it("outdents to the parent's indentation, exactly undoing Tab", () => {
        // 缩进单位比父项标记窄时 Tab 会被抬到正文列，Shift-Tab 要一步退回而不是只减一个单位
        const ordered = mountAtCursor("1. a\n   2. b|", { tabSize: 2 });
        expect(pressTab(ordered, true)).toBe(false);
        expectCursor(ordered, "1. a\n2. b|");

        // 手写的不规则缩进：退到父项所在的缩进
        const irregular = mountAtCursor("- a\n  - b\n     - c|");
        expect(pressTab(irregular, true)).toBe(false);
        expectCursor(irregular, "- a\n  - b\n  - c|");

        const deep = mountAtCursor("- a\n    - b\n        - c|");
        expect(pressTab(deep, true)).toBe(false);
        expectCursor(deep, "- a\n    - b\n    - c|");
    });

    it("falls back to trimming stray leading whitespace on a top-level item", () => {
        const view = mountAtCursor(" - a|");
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "- a|");
    });

    it("swallows Shift-Tab on a top-level item without removing the marker", () => {
        const view = mountAtCursor("- a|");
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "- a|");
    });

    it("indents every selected line", () => {
        const view = mountEditor("- a\n- b\n- c");
        act(() => view.dispatch({ selection: { anchor: 4, head: 11 } }));
        expect(pressTab(view)).toBe(false);
        expect(view.state.doc.toString()).toBe("- a\n    - b\n    - c");
        expect(pressTab(view, true)).toBe(false);
        expect(view.state.doc.toString()).toBe("- a\n- b\n- c");
    });

    it("undoes one press at a time", () => {
        const view = mountAtCursor("- a\n- b|");
        pressTab(view);
        expectCursor(view, "- a\n    - b|");
        act(() => undo(view));
        expectCursor(view, "- a\n- b|");
    });
});

describe("Enter right after a list / quote marker", () => {
    it.each([
        ["- |linetwo", "- \n- |linetwo"],
        ["- lineone\n    - |linetwo", "- lineone\n    - \n    - |linetwo"],
        ["* |linetwo", "* \n* |linetwo"],
        ["1. |linetwo", "1. \n2. |linetwo"],
        ["- [ ] |linetwo", "- [ ] \n- [ ] |linetwo"],
        ["- [x] |linetwo", "- [x] \n- [ ] |linetwo"],
        ["> |quote", "> \n> |quote"],
        ["> - |item", "> - \n> - |item"],
    ])("keeps the space after the marker in %j", (before, after) => {
        const view = mountAtCursor(before);
        pressEnter(view);
        expectCursor(view, after);
    });

    it("still renders the emptied line as a list item", () => {
        const view = mountAtCursor("- lineone\n    - |linetwo");
        pressEnter(view);
        const lines = Array.from(view.contentDOM.querySelectorAll(".cm-line")).map((el) => el.textContent);
        expect(lines).toEqual(["•lineone", "    •", "    •linetwo"]);
    });

    it("collapses extra spacing after the marker to one space", () => {
        const view = mountAtCursor("-   |linetwo");
        pressEnter(view);
        expectCursor(view, "- \n-   |linetwo");
    });

    it("keeps the rest of the built-in continuation", () => {
        // 有序编号重排、松散列表的空行、引用层级都照旧
        const ordered = mountAtCursor("1. |a\n2. b");
        pressEnter(ordered);
        expectCursor(ordered, "1. \n2. |a\n3. b");

        const loose = mountAtCursor("- a\n\n- |b");
        pressEnter(loose);
        expectCursor(loose, "- a\n\n- \n\n- |b");

        const quoted = mountAtCursor("> > |quote");
        pressEnter(quoted);
        expectCursor(quoted, "> > \n> > |quote");
    });

    it("is undone in a single step", () => {
        const view = mountAtCursor("- lineone\n    - |linetwo");
        pressEnter(view);
        act(() => undo(view));
        expectCursor(view, "- lineone\n    - |linetwo");
    });

    it("also applies inside nested editors such as callout bodies", () => {
        const view = mountEditor("> [!note] Title\n> - a\n> - b\n");
        const child = EditorView.findFromDOM(view.dom.querySelector<HTMLElement>(".pkmer-callout-content .cm-content")!)!;
        act(() => child.dispatch({ selection: { anchor: 2 } }));
        pressEnter(child);
        expectCursor(child, "- \n- |a\n- b");
    });

    it.each([
        // 行尾、正文中间、只有标记的空项：不走补丁，行为不变
        ["- a|", "- a\n- |"],
        ["- li|netwo", "- li\n- |netwo"],
        ["- |", "|"],
        ["- |\n- b", "|\n- b"],
    ])("leaves %j to the default handling", (before, after) => {
        const view = mountAtCursor(before);
        pressEnter(view);
        expectCursor(view, after);
    });

    it("leaves code blocks to the default newline", () => {
        const view = mountAtCursor("```\n- |x\n```");
        pressEnter(view);
        expect(view.state.doc.toString()).toBe("```\n- \nx\n```");
        expect(view.state.selection.main.head).toBe(7);
    });
});

describe("Enter on an empty list item", () => {
    it.each([
        // 第一项与非第一项一致：空项回车直接退出列表，不在上方补空行把紧凑列表撑成松散列表
        ["- a\n- |", "- a\n|"],
        ["* a\n* |", "* a\n|"],
        ["1. a\n2. |", "1. a\n|"],
        ["- [ ] a\n- [ ] |", "- [ ] a\n|"],
        ["- [x] a\n- [ ] |", "- [x] a\n|"],
        ["> - a\n> - |", "> - a\n> |"],
    ])("exits the list from the empty item in %j", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressEnter(view)).toBe(false);
        expectCursor(view, after);
    });

    it("does not insert an extra line when leaving the list", () => {
        // 续行后再回车：空项退出列表，光标停在原行的位置，不会多出一行
        const view = mountAtCursor("- a|");
        pressEnter(view);
        expectCursor(view, "- a\n- |");
        pressEnter(view);
        expectCursor(view, "- a\n|");
    });

    it.each([
        ["- a\n- |\n- b", "- a\n|\n- b"],
        ["1. a\n2. |\n3. b", "1. a\n|\n2. b"],
    ])("exits the list in the middle of %j", (before, after) => {
        const view = mountAtCursor(before);
        pressEnter(view);
        expectCursor(view, after);
    });

    it("keeps the following paragraph out of the list", () => {
        const view = mountAtCursor("- a\n- |\npara");
        pressEnter(view);
        expectCursor(view, "- a\n|\npara");
    });

    it("still dedents an indented empty item one level at a time", () => {
        const view = mountAtCursor("- a\n    - b\n    - |");
        pressEnter(view);
        expectCursor(view, "- a\n    - b\n- |");
        pressEnter(view);
        expectCursor(view, "- a\n    - b\n|");
    });

    it.each([["- |", "|"], ["- |\n- b", "|\n- b"]])("still clears the empty first item in %j", (before, after) => {
        const view = mountAtCursor(before);
        pressEnter(view);
        expectCursor(view, after);
    });

    it("is undone in a single step", () => {
        const view = mountAtCursor("- a\n- |");
        pressEnter(view);
        expectCursor(view, "- a\n|");
        act(() => undo(view));
        expectCursor(view, "- a\n- |");
    });

    it("also applies inside nested editors such as callout bodies", () => {
        const view = mountEditor("> [!note] Title\n> - a\n> - b\n");
        const child = EditorView.findFromDOM(view.dom.querySelector<HTMLElement>(".pkmer-callout-content .cm-content")!)!;
        act(() => child.dispatch({ selection: { anchor: child.state.doc.length } }));
        pressEnter(child);
        expectCursor(child, "- a\n- b\n- |");
        pressEnter(child);
        expectCursor(child, "- a\n- b\n|");
    });
});

describe("Tab / Shift-Tab on blockquotes", () => {
    it("adds one nesting level and removes it again", () => {
        const view = mountAtCursor("> a|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "> > a|");
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "> a|");
    });

    it.each([
        ["> a|", "a|"],
        [">a|", "a|"],
        [">|", "|"],
        [">> a|", "> a|"],
        ["> > a|", "> a|"],
        ["  > a|", "  a|"],
    ])("removes the outer level from %j", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, after);
    });

    it.each([
        ["> a|", "> > a|"],
        [">a|", "> >a|"],
        [">>|", "> >>|"],
        ["  > a|", "  > > a|"],
        ["para\n> a|", "para\n> > a|"],
    ])("adds a level to %j", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressTab(view)).toBe(false);
        expectCursor(view, after);
    });
});

describe("Tab / Shift-Tab on lists inside blockquotes", () => {
    it("indents the list rather than nesting the quote", () => {
        const view = mountAtCursor("> - a\n> - b|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "> - a\n>     - b|");
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "> - a\n> - b|");
    });

    it("treats the innermost list as the one to change for tasks too", () => {
        const view = mountAtCursor("> - [ ] a\n> - [ ] b|");
        pressTab(view);
        expectCursor(view, "> - [ ] a\n>     - [ ] b|");
    });

    it("does not nest under an item in a different quote level", () => {
        const view = mountAtCursor(">> - a\n> - b|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, ">> - a\n> - b|");
    });
});

describe("Tab / Shift-Tab scope", () => {
    it.each(["plain text|", "# heading|", "---|", "1) not a list|"])("leaves %j to the browser", (markdown) => {
        const view = mountAtCursor(markdown);
        expect(pressTab(view)).toBe(true);
        expectCursor(view, markdown);
    });

    it.each(["<div>\n- x|", "<!--\n- x|\n-->"])("leaves HTML blocks and comments alone: %j", (markdown) => {
        const view = mountAtCursor(markdown);
        expect(pressTab(view)).toBe(true);
        expect(pressTab(view, true)).toBe(true);
        expectCursor(view, markdown);
    });

    it("does nothing in a read-only editor", () => {
        const view = mountAtCursor("- a\n- b|", { readonly: true });
        expect(pressTab(view)).toBe(true);
        expectCursor(view, "- a\n- b|");
    });

    it("works with only the task feature installed", () => {
        const view = mountAtCursor("- [ ] a\n- [ ] b|", { extensions: [task()] });
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "- [ ] a\n    - [ ] b|");
    });

    it("is independent of the order the features are installed in", () => {
        const quoted = mountAtCursor("> - a\n> - b|", { extensions: [blockquote(), list(), task()] });
        expect(pressTab(quoted)).toBe(false);
        expectCursor(quoted, "> - a\n>     - b|");

        const bare = mountAtCursor("> a|", { extensions: [blockquote()] });
        expect(pressTab(bare)).toBe(false);
        expectCursor(bare, "> > a|");
    });
});

describe("Tab / Shift-Tab inside code blocks", () => {
    it("inserts an indent unit at the caret like a code editor", () => {
        const view = mountAtCursor("```\nfoo|bar\n```");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "```\nfoo    |bar\n```");
    });

    it.each([
        ["```\n- x|\n```", "```\n- x    |\n```"],
        ["~~~\n> x|\n~~~", "~~~\n> x    |\n~~~"],
        ["```\n|\n```", "```\n    |\n```"],
        ["```\nfoo\n|\n```", "```\nfoo\n    |\n```"],
        ["```\nfoo\n|\nbar\n```", "```\nfoo\n    |\nbar\n```"],
        ["para\n\n    fo|o", "para\n\n    fo    |o"],
    ])("indents at the caret instead of nesting list / quote syntax: %j", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressTab(view)).toBe(false);
        expectCursor(view, after);
    });

    it.each([
        ["```\n    foo|\n```", "```\nfoo|\n```"],
        ["```\n  foo|\n```", "```\nfoo|\n```"],
        ["```\n\tfoo|\n```", "```\nfoo|\n```"],
        ["```\n        foo|\n```", "```\n    foo|\n```"],
        ["para\n\n    foo|", "para\n\nfoo|"],
    ])("removes one indent unit from the line start: %j", (before, after) => {
        const view = mountAtCursor(before);
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, after);
    });

    it("swallows Shift-Tab when there is nothing to dedent", () => {
        const view = mountAtCursor("```\nfoo|\n```");
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "```\nfoo|\n```");
    });

    it("indents and dedents every selected line", () => {
        const view = mountEditor("```\nfoo\nbar\n```");
        act(() => view.dispatch({ selection: { anchor: 4, head: 11 } }));
        expect(pressTab(view)).toBe(false);
        expect(view.state.doc.toString()).toBe("```\n    foo\n    bar\n```");
        expect(pressTab(view, true)).toBe(false);
        expect(view.state.doc.toString()).toBe("```\nfoo\nbar\n```");
    });

    it("indents the line for a selection inside one line instead of replacing it", () => {
        const view = mountEditor("```\nfoobar\n```");
        act(() => view.dispatch({ selection: { anchor: 5, head: 8 } }));
        expect(pressTab(view)).toBe(false);
        expect(view.state.doc.toString()).toBe("```\n    foobar\n```");
        expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe("oob");
    });

    it.each(["``|`\nfoo\n```", "```\nfoo\n``|`"])("leaves fence lines alone: %j", (markdown) => {
        const view = mountAtCursor(markdown);
        expect(pressTab(view)).toBe(true);
        expectCursor(view, markdown);
    });

    it("does nothing in a read-only editor", () => {
        const view = mountAtCursor("```\nfoo|\n```", { readonly: true });
        expect(pressTab(view)).toBe(true);
        expectCursor(view, "```\nfoo|\n```");
    });

    it("is built into the editor, not the code block feature", () => {
        const view = mountAtCursor("```\nfoo|bar\n```", { extensions: [list()] });
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "```\nfoo    |bar\n```");
    });
});

describe("tabSize", () => {
    it("controls the list indent unit", () => {
        const view = mountAtCursor("- a\n- b|", { tabSize: 2 });
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "- a\n  - b|");
        expect(pressTab(view)).toBe(false);
        expectCursor(view, "- a\n  - b|");
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "- a\n- b|");

        const deeper = mountAtCursor("- a\n  - b\n  - c|", { tabSize: 2 });
        pressTab(deeper);
        expectCursor(deeper, "- a\n  - b\n    - c|");
    });

    it("indents an ordered item at least to the previous item's content column", () => {
        // `1. ` 的正文从第 3 列开始，2 空格的子项只是惰性续行，不构成嵌套
        const ordered = mountAtCursor("1. a\n2. b|", { tabSize: 2 });
        pressTab(ordered);
        expectCursor(ordered, "1. a\n   2. b|");

        // 任务项的 `[ ] ` 属于正文，父项只需要 2 格
        const taskItem = mountAtCursor("- [ ] a\n- [ ] b|", { tabSize: 2 });
        pressTab(taskItem);
        expectCursor(taskItem, "- [ ] a\n  - [ ] b|");
    });

    it("controls the indent inserted inside code blocks", () => {
        const view = mountAtCursor("```\nfoo|bar\n```", { tabSize: 2 });
        pressTab(view);
        expectCursor(view, "```\nfoo  |bar\n```");

        // Shift-Tab 只退行首缩进，不动光标处刚插入的空格
        expect(pressTab(view, true)).toBe(false);
        expectCursor(view, "```\nfoo  |bar\n```");

        const indented = mountAtCursor("```\n  foo|\n```", { tabSize: 2 });
        expect(pressTab(indented, true)).toBe(false);
        expectCursor(indented, "```\nfoo|\n```");
    });

    it("is followed by the toolbar indent buttons and Mod-]", () => {
        const view = mountAtCursor("foo|", { tabSize: 2 });
        act(() => indentSelectedLines(view, true));
        expectCursor(view, "  foo|");
        act(() => indentSelectedLines(view, false));
        expectCursor(view, "foo|");
        expect(pressIndentMore(view)).toBe(false);
        expectCursor(view, "  foo|");
    });

    it("falls back to 4 for values that are not positive integers", () => {
        const view = mountAtCursor("foo|", { tabSize: 0 });
        expect(view.state.facet(indentUnit)).toBe("    ");
        const negative = mountAtCursor("foo|", { tabSize: -2 });
        expect(negative.state.facet(indentUnit)).toBe("    ");
        const fractional = mountAtCursor("foo|", { tabSize: 2.9 });
        expect(fractional.state.facet(indentUnit)).toBe("  ");
    });

    it("applies at runtime without remounting the editor", () => {
        const props = { defaultValue: "- a\n- b", readonly: false, extensions: markdownFeatures() };
        const { container, rerender } = render(<CmMarkdownEditor {...props} />);
        const view = EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
        expect(view.state.facet(indentUnit)).toBe("    ");

        rerender(<CmMarkdownEditor {...props} tabSize={2} />);
        expect(EditorView.findFromDOM(container.querySelector(".cm-editor")!)).toBe(view);
        expect(view.state.facet(indentUnit)).toBe("  ");
        act(() => view.dispatch({ selection: { anchor: view.state.doc.length } }));
        pressTab(view);
        expectCursor(view, "- a\n  - b|");
    });

    it("is inherited by nested editors such as callout bodies", () => {
        const view = mountEditor("> [!note] Title\n> - a\n> - b\n", { tabSize: 2 });
        const body = view.dom.querySelector<HTMLElement>(".pkmer-callout-content .cm-content")!;
        const child = EditorView.findFromDOM(body)!;
        expect(child.state.doc.toString()).toBe("- a\n- b");
        expect(child.state.facet(indentUnit)).toBe("  ");
        act(() => child.dispatch({ selection: { anchor: child.state.doc.length } }));
        pressTab(child);
        expect(child.state.doc.toString()).toBe("- a\n  - b");
    });

    it("can be set on a bare CodeMirror state through indentSettings", () => {
        const state = EditorState.create({ extensions: [indentSettings(3)] });
        expect(state.facet(indentUnit)).toBe("   ");
        expect(state.tabSize).toBe(3);
        const fallback = EditorState.create({ extensions: [indentSettings()] });
        expect(fallback.facet(indentUnit)).toBe("    ");
    });
});

import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownReadonlyView } from "@pkmer/extension-readonly-view";
import type { PkmerEditorRef } from "@pkmer/extension-core";
import { paintFormula } from "@pkmer/extension-math";

// KaTeX 渲染模块按需加载，这里直接盯住它的源文件，断言它只在真正需要时才被请求。
const loaded = vi.hoisted(() => vi.fn());
vi.mock("../../../packages/extension-math/src/katex-renderer", async (original) => {
    loaded();
    return original();
});

afterEach(cleanup);

describe("按需加载 KaTeX", () => {
    it("纯文本、反引号内的公式及空输入不请求渲染模块", async () => {
        render(<MarkdownReadonlyView defaultValue="日常笔记 `$x$`" />);
        const empty = document.createElement("span");
        paintFormula(empty, "  ", false);
        await vi.dynamicImportSettled();
        expect(loaded).not.toHaveBeenCalled();
        expect(empty.textContent).toBeTruthy();
    });

    it("冷加载显示安全的文本，同时编辑后只渲染最新一版", async () => {
        const box = document.createElement("span");
        const mirror = document.createElement("span");
        const error = document.createElement("span");
        const source = "<img src=x onerror=alert(1)>";
        paintFormula(box, source, false, error, mirror);
        expect(box.textContent).toBe(source);
        expect(mirror.querySelector("img")).toBeNull();
        paintFormula(box, "x^2", true, error, mirror);
        await vi.dynamicImportSettled();
        expect(loaded).toHaveBeenCalledTimes(1);
        expect(box.querySelector(".katex-display annotation")?.textContent).toBe("x^2");
        expect(mirror.innerHTML).toBe(box.innerHTML);
        expect(error.style.display).toBe("none");
    });

    it("只读行内和块级公式在重渲染时保留排版和 Markdown 原文", async () => {
        const props = { defaultValue: "行内 $a<b$\n\n$$\nc^2\n$$" };
        const ref = React.createRef<PkmerEditorRef>();
        const { container, rerender } = render(<MarkdownReadonlyView {...props} ref={ref} />);
        await waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(2));
        rerender(<MarkdownReadonlyView {...props} ref={ref} className="other" />);
        expect(ref.current?.getDom()?.querySelector(".katex-display")).toBeTruthy();
        expect(ref.current?.getMarkdown()).toBe(props.defaultValue);
        expect(container.querySelector(".pkmer-readonly-math-inline annotation")?.textContent).toBe("a<b");
        expect(container.querySelector(".pkmer-readonly-math-block annotation")?.textContent).toBe("c^2");
    });

    it("非法公式仍可编辑，不允许不可信链接", async () => {
        const box = document.createElement("span");
        const error = document.createElement("span");
        paintFormula(box, "\\frac{", false, error);
        await vi.dynamicImportSettled();
        expect(error.textContent).toBeTruthy();
        paintFormula(box, "\\href{javascript:alert(1)}{x}", false);
        expect(box.querySelector("a")).toBeNull();
    });

    it("离线模块请求失败保留源码，后续可再次加载", async () => {
        vi.resetModules();
        vi.doMock("../../../packages/extension-math/src/katex-renderer", () => {
            throw new Error("offline");
        });
        const box = document.createElement("span");
        const { paintFormula: paint } = await import("../../../packages/extension-math/src/lazy-math");
        try {
            paint(box, "<img src=x>", false);
            await vi.dynamicImportSettled();
            expect(box.textContent).toBe("<img src=x>");
            expect(box.querySelector("img")).toBeNull();
        } finally {
            vi.doUnmock("../../../packages/extension-math/src/katex-renderer");
        }
        paint(box, "x", false);
        await vi.dynamicImportSettled();
        expect(box.querySelector(".katex")).not.toBeNull();
    });
});

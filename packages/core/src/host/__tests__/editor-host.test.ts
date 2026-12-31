import { afterEach, describe, expect, it, vi } from "vitest";
import { configureEditorHost, getEditorHost } from "../editor-host";
import { isEnglishLocale } from "../../utils/editor-i18n";

const restoreStack: Array<() => void> = [];
function host(adapter: Parameters<typeof configureEditorHost>[0]) {
    restoreStack.push(configureEditorHost(adapter));
    return getEditorHost();
}
afterEach(() => {
    while (restoreStack.length) restoreStack.pop()!();
});

describe("默认宿主行为（未接入任何宿主）", () => {
    it("只接受 Markdown 字符串与 Markdown 快照，其余内容归一化为空串", () => {
        const { toMarkdown } = getEditorHost();
        expect(toMarkdown("# 标题\n正文")).toBe("# 标题\n正文");
        expect(toMarkdown({ format: "markdown", version: 1, markdown: "快照" })).toBe("快照");
        expect(toMarkdown({ type: "doc", content: [] })).toBe("");
        expect(toMarkdown(42)).toBe("");
        expect(toMarkdown(null)).toBe("");
        expect(toMarkdown(undefined)).toBe("");
    });

    it("把 Markdown 序列化为 Markdown 快照", () => {
        expect(getEditorHost().fromMarkdown("**粗体**")).toEqual({
            format: "markdown",
            version: 1,
            markdown: "**粗体**",
        });
    });

    it("语言回退到 <html lang>，其次 navigator.language", () => {
        const lang = document.documentElement.lang;
        try {
            document.documentElement.lang = "en";
            expect(isEnglishLocale()).toBe(true);
            document.documentElement.lang = "zh-CN";
            expect(isEnglishLocale()).toBe(false);
        } finally {
            document.documentElement.lang = lang;
        }
    });
});

describe("configureEditorHost", () => {
    it("宿主注入的能力覆盖默认行为，并可多次合并", () => {
        host({ toMarkdown: (value) => `first:${String(value)}` });
        const current = host({ fromMarkdown: () => ({ custom: true }) });
        expect(current.toMarkdown("a")).toBe("first:a");
        expect(current.fromMarkdown("a")).toEqual({ custom: true });
        // 未覆盖的能力保持默认
        expect(current.previewImage).toBeTypeOf("function");
    });

    it("撤销函数恢复到注入前的状态", () => {
        const original = getEditorHost();
        const restore = configureEditorHost({ toMarkdown: () => "overridden" });
        expect(getEditorHost().toMarkdown("x")).toBe("overridden");
        restore();
        expect(getEditorHost()).toBe(original);
    });

    it("图片预览与语言由宿主决定", () => {
        const previewImage = vi.fn();
        host({
            previewImage,
            resolveLocale: () => "en-US",
        });
        getEditorHost().previewImage({ images: [{ src: "/a.png" }], currentIndex: 0 });
        expect(previewImage).toHaveBeenCalledWith({ images: [{ src: "/a.png" }], currentIndex: 0 });
        expect(isEnglishLocale()).toBe(true);
    });
});

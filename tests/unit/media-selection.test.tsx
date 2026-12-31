import { EditorView } from "@codemirror/view";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUploadAndPasteExtension, uploadAndInsertImageFile } from "@pkmer/extension-paste";
import { CmVoiceInputButton } from "@pkmer/extension-voice-input";

describe("媒体插入时保护选区", () => {
    const file = new File(["test"], "test.png", { type: "image/png" });
    const uploadImage = vi.fn(async () => "/test.png");
    let view: EditorView;

    beforeEach(() => {
        vi.stubGlobal(
            "URL",
            class extends URL {
                static createObjectURL = () => "blob:test";
                static revokeObjectURL = vi.fn();
            },
        );
        view = new EditorView({
            doc: "前原文后",
            selection: { anchor: 3, head: 1 },
            parent: globalThis.document.body,
            extensions: createUploadAndPasteExtension({ current: { uploadImage } }),
        });
    });

    afterEach(() => {
        cleanup();
        view.destroy();
        vi.unstubAllGlobals();
    });

    it("工具栏上传在反向选区末尾插入，不替换原文", async () => {
        await uploadAndInsertImageFile(view, file, { uploadImage });
        expect(view.state.doc.toString()).toBe("前原文![](/test.png)后");
    });

    it("工具栏上传失败只移除占位符", async () => {
        uploadImage.mockRejectedValueOnce(new Error("offline"));
        expect(await uploadAndInsertImageFile(view, file, { uploadImage })).toBe(false);
        expect(view.state.doc.toString()).toBe("前原文后");
    });

    function pasteImage() {
        fireEvent.paste(view.contentDOM, {
            clipboardData: { items: [{ kind: "file", type: file.type, getAsFile: () => file }] },
        });
    }

    it("主动粘贴成功仍替换选区", async () => {
        pasteImage();
        await Promise.resolve();
        expect(view.state.doc.toString()).toBe("前![](/test.png)后");
    });

    it("粘贴失败恢复原文，保留上传期间的新编辑", async () => {
        uploadImage.mockRejectedValueOnce(new Error("offline"));
        pasteImage();
        view.dispatch({ changes: { from: 0, insert: "新增" } });
        await Promise.resolve();
        expect(view.state.doc.toString()).toBe("新增前原文后");
    });

    it("语音转文字追加在选区之后", () => {
        vi.stubGlobal(
            "SpeechRecognition",
            class {
                onresult = vi.fn();
                start() {
                    this.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "听写" } }] });
                }
                stop() {}
            },
        );
        const { container } = render(<CmVoiceInputButton view={view} />);
        fireEvent.click(container.querySelector("[data-voice-trigger]")!);
        fireEvent.click(container.querySelector('[data-voice-mode="dictate"]')!);
        expect(view.state.doc.toString()).toBe("前原文听写后");
    });
});

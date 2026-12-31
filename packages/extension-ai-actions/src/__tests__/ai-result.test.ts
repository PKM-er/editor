import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { applyAiResult } from "../ai-result";

describe("异步 AI 写入", () => {
    const state = EditorState.create({ doc: "abcdefgh", selection: { anchor: 2, head: 5 } });

    it("保留明确替换或另起段落两种操作", () => {
        for (const below of [false, true]) {
            const view = new EditorView({ state });
            expect(applyAiResult(view, state, "结果", below)).toBe(true);
            expect(view.state.doc.toString()).toBe(below ? "abcdefgh\n\n结果" : "ab结果fgh");
            view.destroy();
        }
    });

    it("相同位置被改写或选区移动时均不覆盖当前内容", () => {
        for (const next of [
            state.update({ changes: { from: 2, to: 5, insert: "XYZ" }, selection: state.selection }),
            state.update({ selection: { anchor: 4, head: 7 } }),
        ]) {
            const view = new EditorView({ state: next.state });
            expect(applyAiResult(view, state, "结果")).toBe(false);
            expect(view.state).toBe(next.state);
            view.destroy();
        }
    });
});

import { describe, expect, it } from "vitest";
import { runScopeHandlers } from "@codemirror/view";
import { markdownFeatures, mountFeatureView } from "../setup/test-features";

describe("deletion at hidden inline delimiters", () => {
    it.each(["Backspace", "Delete"])("%s clears both markers around the last grapheme from inside", (key) => {
        const { view, host } = mountFeatureView("**😀**", markdownFeatures());
        try {
            view.dispatch({ selection: { anchor: key === "Backspace" ? 4 : 2 } });
            expect(runScopeHandlers(view, new KeyboardEvent("keydown", { key }), "editor")).toBe(true);
            expect(view.state.doc.toString()).toBe("");
            expect(view.state.selection.main.head).toBe(0);
        } finally {
            view.destroy();
            host.remove();
        }
    });

    it.each([
        ["Backspace", "**a😀**", "**a**"],
        ["Delete", "**😀a**", "**a**"],
        ["Backspace", "==e\u0301==", ""],
        ["Delete", "==👩‍💻==", ""],
        ["Backspace", "**汉字**", "**汉**"],
        ["Delete", "**汉字**", "**字**"],
    ])("%s at the outer edge of %s removes one grapheme", (key, doc, expected) => {
        const { view, host } = mountFeatureView(doc, markdownFeatures());
        try {
            view.dispatch({ selection: { anchor: key === "Backspace" ? doc.length : 0 } });
            expect(runScopeHandlers(view, new KeyboardEvent("keydown", { key }), "editor")).toBe(true);
            expect(view.state.doc.toString()).toBe(expected);
            expect(view.state.selection.main.head).toBe(key === "Backspace" && expected ? expected.length - 2 : 0);
        } finally {
            view.destroy();
            host.remove();
        }
    });
});

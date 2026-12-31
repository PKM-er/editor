import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

/** AI 等待期间用户可能继续输入或切换选区，旧位置不能用于新文档。 */
export function applyAiResult(view: EditorView, snapshot: EditorState, result: string, below = false) {
    const state = view.state;
    if (
        !state.facet(EditorView.editable) ||
        state.readOnly ||
        state.doc !== snapshot.doc ||
        !state.selection.eq(snapshot.selection)
    )
        return false;

    const { from, to } = snapshot.selection.main;
    const start = below ? snapshot.doc.lineAt(to).to : from;
    const insert = below ? `\n\n${result}` : result;
    view.dispatch({
        changes: { from: start, to: below ? start : to, insert },
        selection: { anchor: start + insert.length },
        scrollIntoView: view.hasFocus,
    });
    return true;
}

import { Extension } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { EditorView, keymap } from "@codemirror/view";
import { snapNodes } from "./feature/live-preview-facets";

/**
 * 行内格式的成对退格 / 删除守卫。
 *
 * 标记被隐藏后，直接退格会留下孤立的 `**` / `==` / `` ` ``。这里在光标紧贴标记边缘时改为：
 * 删掉内容里的第一个或最后一个字符，或只剩一个字符时整组清掉，或成对剥离格式只留纯文本。
 * 参与守卫的节点来自各功能通过 `snapNodes` 声明的行内格式。
 */
export function createInlinePairGuardKeymap(): Extension {
    // 守卫只针对"首尾是标记、中间是内容"的包裹节点，用第一个和最后一个子节点定位内容区间。
    const innerBounds = (node: SyntaxNode) => {
        const first = node.firstChild;
        const last = node.lastChild;
        if (!first || !last || last === first || last.from <= first.to) return null;
        return { innerFrom: first.to, innerTo: last.from };
    };

    const guardedNodeAt = (view: EditorView, pos: number, side: -1 | 1): SyntaxNode | null => {
        const guarded = new Set<string>();
        for (const spec of view.state.facet(snapNodes)) {
            if (spec.pairGuard !== false) guarded.add(spec.node);
        }
        if (guarded.size === 0) return null;
        let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, side);
        while (node) {
            // 停在第一个参与守卫的节点上；结构不完整（找不到首尾标记）时继续向外找
            if (guarded.has(node.name) && innerBounds(node)) return node;
            node = node.parent;
        }
        return null;
    };

    return keymap.of([
        {
            key: "Backspace",
            run: (view) => {
                if (view.composing) return false;
                const sel = view.state.selection.main;
                if (!sel.empty) return false;

                const pos = sel.head;
                const node = guardedNodeAt(view, pos, -1);
                if (!node) return false;
                const { innerFrom, innerTo } = innerBounds(node)!;

                // 光标在闭标记外右侧（例如 `**123**|`）按退格：删掉内部最后一个字符，不毁坏隐藏闭标记
                if (pos === node.to) {
                    if (innerTo - innerFrom <= 1) {
                        view.dispatch({
                            changes: { from: node.from, to: node.to, insert: "" },
                            selection: { anchor: node.from },
                        });
                    } else {
                        view.dispatch({
                            changes: { from: innerTo - 1, to: innerTo, insert: "" },
                            selection: { anchor: innerTo - 1 },
                        });
                    }
                    return true;
                }
                // 光标在节点内容开头前按退格：成对剥离格式，保留纯文本
                if (pos === innerFrom) {
                    const innerText = view.state.doc.sliceString(innerFrom, innerTo);
                    view.dispatch({
                        changes: { from: node.from, to: node.to, insert: innerText },
                        selection: { anchor: node.from },
                    });
                    return true;
                }
                // 节点只剩 1 个字符且光标在其后按退格：整组清干净不留空 `****`
                if (innerTo - innerFrom === 1 && pos === innerTo) {
                    view.dispatch({
                        changes: { from: node.from, to: node.to, insert: "" },
                        selection: { anchor: node.from },
                    });
                    return true;
                }
                return false;
            },
        },
        {
            key: "Delete",
            run: (view) => {
                if (view.composing) return false;
                const sel = view.state.selection.main;
                if (!sel.empty) return false;

                const pos = sel.head;
                const node = guardedNodeAt(view, pos, 1);
                if (!node) return false;
                const { innerFrom, innerTo } = innerBounds(node)!;

                // 光标在开标记外左侧（例如 `|**123**`）按 Delete：删内部首字符，不毁坏开标记
                if (pos === node.from) {
                    if (innerTo - innerFrom <= 1) {
                        view.dispatch({
                            changes: { from: node.from, to: node.to, insert: "" },
                            selection: { anchor: node.from },
                        });
                    } else {
                        view.dispatch({
                            changes: { from: innerFrom, to: innerFrom + 1, insert: "" },
                            selection: { anchor: node.from },
                        });
                    }
                    return true;
                }
                // 节点只剩 1 个字符且光标在其前按 Delete：整组清干净
                if (innerTo - innerFrom === 1 && pos === innerFrom) {
                    view.dispatch({
                        changes: { from: node.from, to: node.to, insert: "" },
                        selection: { anchor: node.from },
                    });
                    return true;
                }
                return false;
            },
        },
    ]);
}

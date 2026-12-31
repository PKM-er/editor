import { Annotation, EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

/**
 * 标记来自自研块内编辑器（Table / Callout / Math / Image Resize）的同步写回事务。
 * 配合 WidgetType.updateDOM() 原位复用 DOM，避免输入时重建节点导致光标与中文 IME 丢失。
 */
export const InternalBlockSync = Annotation.define<string>();

/**
 * 判断主编辑器选区是否与目标区间 [from, to] 相交（用于行内 Live Preview 语法符号显隐）。
 */
export function selectionOverlapsRange(state: EditorState, from: number, to: number): boolean {
    for (const range of state.selection.ranges) {
        if (range.from <= to && range.to >= from) {
            return true;
        }
    }
    return false;
}

/**
 * 判断主编辑器选区是否落在目标行区间内。
 */
export function selectionOnLines(state: EditorState, fromLine: number, toLine: number): boolean {
    for (const range of state.selection.ranges) {
        const startLine = state.doc.lineAt(range.from).number;
        const endLine = state.doc.lineAt(range.to).number;
        if (startLine <= toLine && endLine >= fromLine) {
            return true;
        }
    }
    return false;
}

/**
 * 将焦点从块内编辑器优雅交还给主 CodeMirror 编辑器（向上或向下落到相邻行）。
 */
export function exitBlockToEditor(
    view: EditorView,
    blockFrom: number,
    blockTo: number,
    direction: "before" | "after",
): void {
    const docLen = view.state.doc.length;
    let targetPos: number;
    if (direction === "before") {
        targetPos = Math.max(0, blockFrom - 1);
    } else {
        targetPos = Math.min(docLen, blockTo + 1);
        // 如果块位于文档最末尾且后面没有空行，自动补一行便于继续输入
        if (blockTo >= docLen) {
            view.dispatch({
                changes: { from: docLen, to: docLen, insert: "\n" },
                selection: { anchor: docLen + 1 },
                scrollIntoView: true,
            });
            view.focus();
            return;
        }
    }
    view.dispatch({
        selection: { anchor: targetPos },
        scrollIntoView: true,
    });
    view.focus();
}

/**
 * 通过块内 DOM 反查该块在主文档中的实时起始位置（结合传入的 fallback），
 * 防止多次编辑或流式写入后静态偏移过期。
 */
export function resolveLiveBlockRange(
    view: EditorView,
    dom: HTMLElement,
    expectedRaw: string,
    fallbackFrom: number,
    fallbackTo: number,
): { from: number; to: number } | null {
    const doc = view.state.doc;
    const clampedFrom = Math.max(0, Math.min(fallbackFrom, doc.length));
    const clampedTo = Math.max(clampedFrom, Math.min(fallbackTo, doc.length));
    if (doc.sliceString(clampedFrom, clampedTo) === expectedRaw) {
        return { from: clampedFrom, to: clampedTo };
    }

    try {
        const pos = view.posAtDOM(dom);
        if (typeof pos === "number" && pos >= 0 && pos <= doc.length) {
            const candidateTo = Math.min(doc.length, pos + expectedRaw.length);
            if (doc.sliceString(pos, candidateTo) === expectedRaw) {
                return { from: pos, to: candidateTo };
            }
            const lineStart = doc.lineAt(pos).from;
            const lineCandidateTo = Math.min(doc.length, lineStart + expectedRaw.length);
            if (doc.sliceString(lineStart, lineCandidateTo) === expectedRaw) {
                return { from: lineStart, to: lineCandidateTo };
            }
        }
    } catch {
        // posAtDOM 可能在节点尚未挂载时抛错，回退全局近邻匹配
    }

    const fullText = doc.toString();
    const idx = fullText.indexOf(expectedRaw, Math.max(0, clampedFrom - 64));
    if (idx !== -1) {
        return { from: idx, to: idx + expectedRaw.length };
    }
    const globalIdx = fullText.indexOf(expectedRaw);
    if (globalIdx !== -1) {
        return { from: globalIdx, to: globalIdx + expectedRaw.length };
    }
    return null;
}

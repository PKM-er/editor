import { EditorView } from "@codemirror/view";
import { Facet } from "@codemirror/state";

/**
 * 当前选区的格式激活态。键由各功能自己声明（粗体用 `bold`、标题用 `headingLevel`……），
 * 工具栏、气泡菜单等只负责把合并后的结果交给各功能的渲染函数。
 */
export interface ActiveFormatState {
    [key: string]: boolean | number | string | object | null | undefined;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    highlight?: boolean;
    code?: boolean;
    link?: boolean;
    headingLevel?: number;
    listKind?: "bullet" | "ordered" | "task" | null;
    blockquote?: boolean;
    codeBlock?: boolean;
    currentLink?: { href: string; title: string; from: number; to: number } | null;
}

export type FormatStateContributor = (view: EditorView) => Partial<ActiveFormatState>;

export const formatStateContributors = Facet.define<
    readonly FormatStateContributor[],
    readonly FormatStateContributor[]
>({
    combine: (contributors) => contributors.flat(),
});

/** 合并全部功能报告的格式激活态 */
export function computeActiveFormatState(view: EditorView): ActiveFormatState {
    const result: ActiveFormatState = {};
    for (const contribute of view.state.facet(formatStateContributors)) {
        Object.assign(result, contribute(view));
    }
    return result;
}

/** 选区是否已被 `left` / `right` 包裹（选区自身带标记，或紧邻位置就是标记） */
export function selectionHasWrap(view: EditorView, left: string, right: string = left): boolean {
    const { from, to } = view.state.selection.main;
    const doc = view.state.doc;
    const selected = doc.sliceString(from, to);
    if (selected.startsWith(left) && selected.endsWith(right) && selected.length >= left.length + right.length) {
        return true;
    }
    const before = from >= left.length ? doc.sliceString(from - left.length, from) : "";
    const after = to + right.length <= doc.length ? doc.sliceString(to, to + right.length) : "";
    return before === left && after === right;
}

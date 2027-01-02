import { EditorState, Facet, type Line } from "@codemirror/state";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";
import { Decoration, EditorView } from "@codemirror/view";

/**
 * 所见即所得装饰的贡献点。
 *
 * 编排层（live-preview）负责遍历语法树、按行扫描、合并与去重；
 * 每个功能只通过下面的 Facet 声明"我认识哪种节点 / 哪种行 / 哪种块，以及对应的装饰"。
 */

export interface InlineDecoEntry {
    from: number;
    to: number;
    deco: Decoration;
}

/* -------------------------------------------------------------------------- */
/* 第一遍：Lezer 语法树节点                                                    */
/* -------------------------------------------------------------------------- */

export interface InlineNodeContext {
    readonly view: EditorView;
    readonly state: EditorState;
    readonly readOnly: boolean;
    /** 当前进入的语法节点 */
    readonly node: SyntaxNodeRef;
    /** 把装饰 push 进来 */
    readonly entries: InlineDecoEntry[];
}

/**
 * 返回 `false` 表示不再深入该节点的子节点（例如代码块内部不应再做行内渲染）。
 * 同一种节点可以有多个功能处理：全部执行，只要有任一个返回 `false` 就不深入。
 */
export type InlineNodeHandler = (ctx: InlineNodeContext) => boolean | void;

export interface InlineNodeSpec {
    /** Lezer 节点名，例如 `StrongEmphasis`、`HeaderMark` */
    readonly node: string;
    readonly handle: InlineNodeHandler;
}

export const inlineNodeHandlers = Facet.define<readonly InlineNodeSpec[], readonly InlineNodeSpec[]>({
    combine: (specs) => specs.flat(),
});

/* -------------------------------------------------------------------------- */
/* 第二遍：可见行的文本扫描                                                    */
/* -------------------------------------------------------------------------- */

export interface LineScanContext {
    readonly view: EditorView;
    readonly state: EditorState;
    readonly readOnly: boolean;
    readonly line: Line;
    readonly text: string;
    readonly trimmed: string;
    /** 引用行（以 `>` 开头） */
    readonly isQuoteLine: boolean;
    /** 把装饰 push 进来 */
    readonly entries: InlineDecoEntry[];
}

export type LineScanHandler = (ctx: LineScanContext) => void;

export const lineScanHandlers = Facet.define<readonly LineScanHandler[], readonly LineScanHandler[]>({
    combine: (handlers) => handlers.flat(),
});

/**
 * 悬挂缩进的行标记：`offset` 是正文起点距行首的字符数（如列表标记 `1. ` 之后）。
 * 折行后的各行会与这个起点对齐，而不是顶到标记下方；实际像素距离由 Live Preview 编排层在测量阶段量出。
 */
export const HANGING_INDENT_ATTR = "data-cm-md-hanging";

export function hangingIndentLine(offset: number): Decoration {
    return Decoration.line({ attributes: { [HANGING_INDENT_ATTR]: String(offset) } });
}

/* -------------------------------------------------------------------------- */
/* 跨行块级元素（整体替换为一个 widget）                                       */
/* -------------------------------------------------------------------------- */

export interface BlockMatchContext {
    readonly state: EditorState;
    /** 嵌套深度，顶层为 0 */
    readonly depth: number;
    readonly readOnly: boolean;
    /** 当前扫描到的行号（从 1 开始） */
    readonly lineNo: number;
    readonly line: Line;
    readonly trimmed: string;
    readonly totalLines: number;
}

export interface BlockMatch {
    /** 块结束的行号（含） */
    readonly endLine: number;
    /** 整块替换成的装饰，必须是 `Decoration.replace({ block: true, widget })` */
    readonly decoration: Decoration;
}

/** 返回 `null` 表示当前行不是该功能的块 */
export type BlockMatcher = (ctx: BlockMatchContext) => BlockMatch | null;

/** 按注册顺序依次询问，第一个命中的生效。代码围栏由编排层先行跳过。 */
export const blockMatchers = Facet.define<readonly BlockMatcher[], readonly BlockMatcher[]>({
    combine: (matchers) => matchers.flat(),
});

/* -------------------------------------------------------------------------- */
/* 行内节点的边界吸附与成对守卫                                               */
/* -------------------------------------------------------------------------- */

export interface InlineNodeBounds {
    innerFrom: number;
    innerTo: number;
}

export interface SnapNodeSpec {
    /** Lezer 节点名 */
    readonly node: string;
    /**
     * 内容区间（去掉首尾标记后的范围）。默认取第一个与最后一个子节点之间；
     * 结构特殊的节点（如链接）需要自己提供。
     */
    readonly innerBounds?: (state: EditorState, node: SyntaxNode) => InlineNodeBounds | null;
    /**
     * Backspace / Delete 的成对守卫：光标紧贴隐藏标记外侧时不会删掉半个标记。
     * 链接这类"标记整体隐藏、内容不要求成对"的节点应设为 `false`。默认 `true`。
     */
    readonly pairGuard?: boolean;
}

export const snapNodes = Facet.define<readonly SnapNodeSpec[], readonly SnapNodeSpec[]>({
    combine: (specs) => specs.flat(),
});

/** 默认的内容区间：第一个子节点结束处到最后一个子节点开始处。 */
export function defaultInnerBounds(_state: EditorState, node: SyntaxNode): InlineNodeBounds | null {
    const first = node.firstChild;
    const last = node.lastChild;
    if (!first || !last || last === first || last.from <= first.to) return null;
    return { innerFrom: first.to, innerTo: last.from };
}

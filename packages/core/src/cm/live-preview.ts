import { EditorSelection, EditorState, Extension, RangeSetBuilder, StateField, Transaction } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { Decoration, DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import {
    HANGING_INDENT_ATTR,
    blockMatchers,
    defaultInnerBounds,
    inlineNodeHandlers,
    lineScanHandlers,
    snapNodes,
    type InlineDecoEntry,
    type InlineNodeBounds,
    type InlineNodeHandler,
} from "./feature/live-preview-facets";
import { inheritedExtensions } from "./feature/feature";
import { createInlinePairGuardKeymap } from "./inline-pair-guard";

export interface LivePreviewCallbacks {
    /** 只读模式：复用同一套 Live Preview 视觉，隐藏编辑态控件 */
    readonly?: boolean;
}

/**
 * 跨行块级元素（表格 / Callout / 块级公式……）整体替换为一个 widget。
 * 按行游标从上往下扫描，依次询问各功能的块匹配器，第一个命中的整块替换并把游标跳到块后。
 */
function buildBlockDecorations(state: EditorState, depth: number, readOnly: boolean): DecorationSet {
    const doc = state.doc;
    const totalLines = doc.lines;
    const matchers = state.facet(blockMatchers);
    const blocks: Array<{ from: number; to: number; decoration: Decoration }> = [];

    let lineNo = 1;
    while (lineNo <= totalLines) {
        const line = doc.line(lineNo);
        const trimmed = line.text.trim();

        // 代码围栏内部一律跳过：绝不把代码里的表格、公式、Callout 误判为富块
        const fenceOpen = trimmed.match(/^([`~]{3,})([^\n]*)$/);
        if (fenceOpen && !(fenceOpen[1][0] === "`" && fenceOpen[2].includes("`"))) {
            const fenceChar = fenceOpen[1][0];
            const fenceLen = fenceOpen[1].length;
            lineNo++;
            while (lineNo <= totalLines) {
                const closeTrim = doc.line(lineNo).text.trim();
                const closeMatch = closeTrim.match(/^([`~]{3,})$/);
                lineNo++;
                if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
                    break;
                }
            }
            continue;
        }

        let matched = false;
        for (const matcher of matchers) {
            const match = matcher({ state, depth, readOnly, lineNo, line, trimmed, totalLines });
            if (match) {
                blocks.push({ from: line.from, to: doc.line(match.endLine).to, decoration: match.decoration });
                lineNo = match.endLine + 1;
                matched = true;
                break;
            }
        }
        if (!matched) lineNo++;
    }

    const builder = new RangeSetBuilder<Decoration>();
    for (const block of blocks) {
        builder.add(block.from, block.to, block.decoration);
    }
    return builder.finish();
}

// 跨行块替换必须由 StateField 统一提供（CodeMirror 的要求）。
function createBlockWidgetsField(depth: number, readOnly: boolean) {
    return StateField.define<DecorationSet>({
        create(state) {
            return buildBlockDecorations(state, depth, readOnly);
        },
        update(decorations, tr) {
            if (
                tr.docChanged ||
                (!readOnly && tr.selection) ||
                tr.startState.facet(blockMatchers) !== tr.state.facet(blockMatchers) ||
                tr.startState.facet(inheritedExtensions) !== tr.state.facet(inheritedExtensions)
            ) {
                return buildBlockDecorations(tr.state, depth, readOnly);
            }
            return decorations;
        },
        provide: (field) => EditorView.decorations.from(field),
    });
}

interface BuiltInlineDecorations {
    decorations: DecorationSet;
    atomicRanges: DecorationSet;
}

/**
 * 行内与单行级的所见即所得装饰，分两遍收集各功能的贡献后统一合并：
 * - 第一遍沿 Lezer 语法树按节点名分派（`inlineNodeHandlers`）；
 * - 第二遍对可见行做文本扫描（`lineScanHandlers`），用于正则才能识别的行内元素。
 * 代码围栏内的行只记录行号并跳过第二遍，避免把代码里的内容当 Markdown 渲染。
 */
function buildInlineDecorations(view: EditorView, readOnly: boolean): BuiltInlineDecorations {
    const state = view.state;
    const doc = state.doc;
    const entries: InlineDecoEntry[] = [];
    const codeLineNumbers = new Set<number>();

    const handlersByNode = new Map<string, InlineNodeHandler[]>();
    for (const spec of state.facet(inlineNodeHandlers)) {
        const list = handlersByNode.get(spec.node);
        if (list) list.push(spec.handle);
        else handlersByNode.set(spec.node, [spec.handle]);
    }

    for (const { from, to } of view.visibleRanges) {
        syntaxTree(state).iterate({
            from,
            to,
            enter(node) {
                const isFencedCode = node.name === "FencedCode";
                if (isFencedCode) {
                    const startLine = doc.lineAt(node.from).number;
                    const endLine = doc.lineAt(node.to).number;
                    for (let l = startLine; l <= endLine; l++) codeLineNumbers.add(l);
                }

                const handlers = handlersByNode.get(node.name);
                if (handlers) {
                    // 多个功能可能认识同一种节点：全部执行，任一返回 false 才不深入其子节点
                    const ctx = { view, state, readOnly, node, entries };
                    let descend = true;
                    for (const handle of handlers) {
                        if (handle(ctx) === false) descend = false;
                    }
                    if (!descend) return false;
                }
                // 代码块内部的 `**`、`- [ ]` 等都是普通字符，不再深入做行内渲染
                return isFencedCode ? false : undefined;
            },
        });
    }

    const lineHandlers = state.facet(lineScanHandlers);
    if (lineHandlers.length > 0) {
        const visitedLines = new Set<number>();
        for (const { from, to } of view.visibleRanges) {
            const startLine = doc.lineAt(from).number;
            const endLine = doc.lineAt(to).number;

            for (let lineNo = startLine; lineNo <= endLine; lineNo++) {
                if (visitedLines.has(lineNo) || codeLineNumbers.has(lineNo)) continue;
                visitedLines.add(lineNo);

                const line = doc.line(lineNo);
                const text = line.text;
                const trimmed = text.trim();
                // `$$` 开头的行属于块级公式，由块匹配器处理
                if (!trimmed || trimmed.startsWith("$$")) continue;

                const ctx = {
                    view,
                    state,
                    readOnly,
                    line,
                    text,
                    trimmed,
                    isQuoteLine: trimmed.startsWith(">"),
                    entries,
                };
                for (const handle of lineHandlers) handle(ctx);
            }
        }
    }

    // 按 (from, to) 稳定排序，过滤与已添加 replace 重叠的装饰，确保 RangeSetBuilder 永不抛错
    entries.sort((a, b) => a.from - b.from || a.to - b.to);

    const builder = new RangeSetBuilder<Decoration>();
    const atomicBuilder = new RangeSetBuilder<Decoration>();
    let lastReplaceEnd = -1;
    for (const item of entries) {
        if (item.from < 0 || item.to > doc.length || item.from > item.to) continue;
        const isReplace =
            item.deco.spec.widget !== undefined ||
            item.deco.spec.inclusive === false ||
            (item.from < item.to && !item.deco.spec.class && !item.deco.spec.attributes);
        if (isReplace && item.from < lastReplaceEnd) continue;
        try {
            builder.add(item.from, item.to, item.deco);
            if (isReplace) {
                if (item.from < item.to) {
                    atomicBuilder.add(item.from, item.to, item.deco);
                }
                if (item.to > lastReplaceEnd) {
                    lastReplaceEnd = item.to;
                }
            }
        } catch {
            // 防御性跳过冲突区间
        }
    }
    return {
        decorations: builder.finish(),
        atomicRanges: atomicBuilder.finish(),
    };
}

function createInlineLivePlugin(readOnly: boolean) {
    const plugin = ViewPlugin.fromClass(
        class {
            decorations: DecorationSet;
            atomicRanges: DecorationSet;
            constructor(view: EditorView) {
                const built = buildInlineDecorations(view, readOnly);
                this.decorations = built.decorations;
                this.atomicRanges = built.atomicRanges;
            }
            update(update: ViewUpdate) {
                if (
                    update.docChanged ||
                    update.selectionSet ||
                    update.viewportChanged ||
                    // The background parser can publish a new tree without any document or viewport change.
                    syntaxTree(update.startState) !== syntaxTree(update.state) ||
                    update.startState.facet(inlineNodeHandlers) !== update.state.facet(inlineNodeHandlers) ||
                    update.startState.facet(lineScanHandlers) !== update.state.facet(lineScanHandlers)
                ) {
                    const built = buildInlineDecorations(update.view, readOnly);
                    this.decorations = built.decorations;
                    this.atomicRanges = built.atomicRanges;
                }
            }
        },
        {
            decorations: (v) => v.decorations,
        },
    );

    return [plugin, EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomicRanges ?? Decoration.none)];
}

function nodeInnerBounds(state: EditorState, node: SyntaxNode): InlineNodeBounds | null {
    for (const spec of state.facet(snapNodes)) {
        if (spec.node !== node.name) continue;
        return spec.innerBounds ? spec.innerBounds(state, node) : defaultInnerBounds(state, node);
    }
    return null;
}

/**
 * 鼠标单击行内格式（粗体 / 高亮 / 行内代码 / 链接等，含嵌套）边缘时，
 * 自动把光标吸附到最外层 Markdown 符号的外围（点 `**123**` 左边缘落到 `**` 左边，右边缘落到 `**` 右边），
 * 避免打字被意外吞进隐藏的标记内部；点击文字内部仍保持在格式内正常编辑。
 * 参与吸附的节点由各功能通过 `snapNodes` 声明。
 */
function createInlineBoundarySnapExtension(): Extension {
    return EditorState.transactionFilter.of((tr) => {
        if (tr.docChanged || !tr.selection || !tr.isUserEvent("select.pointer")) {
            return tr;
        }
        const sel = tr.selection;
        if (sel.ranges.length !== 1 || !sel.main.empty) {
            return tr;
        }

        const snapNodeNames = new Set<string>();
        for (const spec of tr.startState.facet(snapNodes)) snapNodeNames.add(spec.node);
        if (snapNodeNames.size === 0) return tr;

        const pos = sel.main.head;
        const tree = syntaxTree(tr.startState);

        // 同时向左右两侧解析，确保紧贴隐藏标记边缘时必定命中对应包裹节点
        const candidates = [tree.resolveInner(pos, 1), tree.resolveInner(pos, -1)];
        let snapped = pos;

        for (const startNode of candidates) {
            let cur: SyntaxNode | null = startNode;
            while (cur) {
                if (snapNodeNames.has(cur.name)) {
                    const bounds = nodeInnerBounds(tr.startState, cur);
                    if (bounds) {
                        if (snapped === bounds.innerFrom) {
                            snapped = cur.from;
                        } else if (snapped === bounds.innerTo) {
                            snapped = cur.to;
                        }
                    }
                }
                cur = cur.parent;
            }
            if (snapped !== pos) break;
        }

        if (snapped === pos) return tr;
        const assoc = snapped < pos ? -1 : 1;
        return [
            tr,
            {
                selection: EditorSelection.cursor(snapped, assoc),
                annotations: Transaction.userEvent.of("select.pointer"),
            },
        ];
    });
}

/**
 * 悬挂缩进：带标记的行（列表、任务……）折行后与正文对齐，而不是顶到标记下方。
 *
 * 各功能通过 `hangingIndentLine` 标出正文起点；正文到行首的实际距离取决于前导空格、标记 widget
 * 的宽度和序号位数，纯 CSS 猜不准，所以这里在测量阶段用 `coordsAtPos` 量出来，
 * 再以 `padding-left` + 负 `text-indent` 实现悬挂。量出的值只在该行首次出现或变化时写回 DOM；
 * 写回若改变了折行数和行高，CodeMirror 会通过 DOM 观察器自行重新测量。
 */
function createHangingIndentExtension(): Extension {
    return [
        // text-indent 会被继承，行内的 inline-block（圆点、复选框、行内公式等 widget）要重置掉
        EditorView.theme({ [`[${HANGING_INDENT_ATTR}] *`]: { textIndent: "0" } }),
        ViewPlugin.fromClass(
            class {
                constructor(view: EditorView) {
                    this.measure(view, true);
                }
                update(update: ViewUpdate) {
                    if (!update.docChanged && !update.viewportChanged && update.transactions.length === 0) return;
                    // 文档、可视区或尺寸变化时 DOM 行可能被复用或标记变化，需要重量全部；否则只补新渲染出来的行
                    this.measure(update.view, update.docChanged || update.viewportChanged || update.geometryChanged);
                }
                measure(view: EditorView, all: boolean) {
                    view.requestMeasure({
                        read(v) {
                            const edits: Array<{ line: HTMLElement; indent: number }> = [];
                            for (const line of v.contentDOM.querySelectorAll<HTMLElement>(`[${HANGING_INDENT_ATTR}]`)) {
                                if (!all && line.style.paddingLeft) continue;
                                const from = v.posAtDOM(line);
                                const offset = Math.min(
                                    v.state.doc.lineAt(from).to - from,
                                    Math.max(0, Number(line.getAttribute(HANGING_INDENT_ATTR)) || 0),
                                );
                                const start = v.coordsAtPos(from);
                                const content = v.coordsAtPos(from + offset);
                                if (!start || !content) continue;
                                const indent = Math.round(content.left - start.left);
                                if (line.style.paddingLeft !== `${indent}px`) edits.push({ line, indent });
                            }
                            return edits;
                        },
                        write(edits) {
                            for (const { line, indent } of edits) {
                                line.style.paddingLeft = `${indent}px`;
                                line.style.textIndent = `-${indent}px`;
                            }
                        },
                    });
                }
            },
        ),
    ];
}

/**
 * 所见即所得 Live Preview 编排层：块级 widget、行内装饰、边界吸附、成对守卫与悬挂缩进。
 * 具体渲染哪些 Markdown 语法由当前状态里安装的功能决定，这里不含任何具体语法。
 * `depth` 是嵌套深度，顶层为 0。
 */
export function createLivePreviewExtension(callbacks: LivePreviewCallbacks = {}, depth = 0): Extension {
    const readOnly = Boolean(callbacks.readonly);
    return [
        createBlockWidgetsField(depth, readOnly),
        createInlineLivePlugin(readOnly),
        createInlineBoundarySnapExtension(),
        createInlinePairGuardKeymap(),
        createHangingIndentExtension(),
    ];
}

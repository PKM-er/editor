import "./styles.css";
import { Decoration, EditorView, keymap } from "@codemirror/view";
import { Sigma } from "lucide-react";
import {
    blockMatchers,
    defineFeature,
    insertBlockSnippet,
    lineScanHandlers,
    selectionOverlapsRange,
    slashCommands,
    toolbarItems,
    type BlockMatcher,
    type EditorFeature,
    type LineScanContext,
} from "@pkmer/extension-core";
import {
    createInlineMathHoverPreviewExtension,
    INLINE_MATH_RE,
    InlineMathRenderWidget,
    MathBlockEditorWidget,
} from "./math-widget";

export { paintFormula } from "./lazy-math";
export {
    createInlineMathHoverPreviewExtension,
    findActiveInlineMathAtSelection,
    INLINE_MATH_RE,
    InlineMathRenderWidget,
    MathBlockEditorWidget,
} from "./math-widget";
export type { ActiveInlineMath } from "./math-widget";

const BLOCK_MATH_TOGGLE = /^\$\$+\s*$/;

/** 块级公式 `$$...$$`：单行 `$$x^2$$` 或多行 `$$` … `$$` */
const matchMathBlock: BlockMatcher = ({ state, lineNo, line, trimmed, totalLines, readOnly }) => {
    if (!trimmed.startsWith("$$")) return null;

    if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        const tex = trimmed.slice(2, -2).trim();
        return {
            endLine: lineNo,
            decoration: Decoration.replace({
                widget: new MathBlockEditorWidget(tex, line.text, true, line.from, line.to, readOnly),
                block: true,
            }),
        };
    }

    if (BLOCK_MATH_TOGGLE.test(trimmed)) {
        let endLine = lineNo + 1;
        while (endLine <= totalLines && !BLOCK_MATH_TOGGLE.test(state.doc.line(endLine).text.trim())) {
            endLine++;
        }
        if (endLine > totalLines) return null;
        const blockFrom = line.from;
        const blockTo = state.doc.line(endLine).to;
        const raw = state.doc.sliceString(blockFrom, blockTo);
        const innerLines: string[] = [];
        for (let k = lineNo + 1; k < endLine; k++) {
            innerLines.push(state.doc.line(k).text);
        }
        return {
            endLine,
            decoration: Decoration.replace({
                widget: new MathBlockEditorWidget(innerLines.join("\n"), raw, true, blockFrom, blockTo, readOnly),
                block: true,
            }),
        };
    }

    return null;
};

/**
 * 行内公式 `$...$`：光标移出渲染为 KaTeX，移入则原地等宽编辑并在正上方悬浮实时预览。
 */
function renderInlineMath({ state, line, text, readOnly, entries }: LineScanContext): void {
    if (!text.includes("$")) return;
    for (const m of text.matchAll(INLINE_MATH_RE)) {
        const mFrom = line.from + (m.index ?? 0);
        const mTo = mFrom + m[0].length;
        if (!readOnly && selectionOverlapsRange(state, mFrom, mTo)) {
            entries.push({ from: mFrom, to: mTo, deco: Decoration.mark({ class: "cm-md-inline-math-editing" }) });
            continue;
        }
        entries.push({
            from: mFrom,
            to: mTo,
            deco: Decoration.replace({
                widget: new InlineMathRenderWidget(m[1], m[0], mFrom, mTo, readOnly),
            }),
        });
    }
}

/** 插入块级公式；有选区时把原文作为公式内容，光标落在公式里 */
export function insertMathBlock(view: EditorView): void {
    const { from, to } = view.state.selection.main;
    const selected = view.state.doc.sliceString(from, to);
    const snippet = `$$\n${selected}\n$$`;
    insertBlockSnippet(view, snippet, { replaceSelection: true, cursorOffset: 3 + selected.length });
}

/**
 * 数学公式：行内 `$...$`（悬浮预览）与块级 `$$...$$` 所见即所得，KaTeX 按需加载。
 * 快捷键 Mod-Shift-m 插入块级公式。
 */
export function math(): EditorFeature {
    return defineFeature("math", {
        extension: [
            blockMatchers.of([matchMathBlock]),
            lineScanHandlers.of([renderInlineMath]),
            createInlineMathHoverPreviewExtension(),
            keymap.of([
                {
                    key: "Mod-Shift-m",
                    run: (view) => {
                        insertMathBlock(view);
                        return true;
                    },
                },
            ]),
            toolbarItems.of([
                {
                    id: "math",
                    order: 51,
                    group: 3,
                    more: {
                        label: { zh: "数学公式", en: "Math Formula" },
                        icon: <Sigma className="h-3.5 w-3.5" />,
                        run: ({ view }) => insertMathBlock(view),
                    },
                },
            ]),
            slashCommands.of([
                {
                    id: "math",
                    order: 26,
                    label: { zh: "数学公式", en: "Math Formula" },
                    hint: "$$",
                    keywords: "math latex formula katex 公式",
                    icon: <Sigma className="h-4 w-4" />,
                    run: (view) => insertMathBlock(view),
                },
            ]),
        ],
    });
}

import "./styles.css";
import { useState } from "react";
import { Decoration, EditorView } from "@codemirror/view";
import { Table as TableIcon } from "lucide-react";
import {
    blockMatchers,
    cn,
    contextMenuProviders,
    defineFeature,
    insertBlockSnippet,
    slashCommands,
    toolbarItems,
    type BlockMatcher,
    type EditorFeature,
    type ToolbarMorePanelContext,
} from "@pkmer/extension-core";
import { tableContextMenu } from "./context-menu";
import { parseMarkdownTable, TableBlockEditorWidget, type ColumnAlign } from "./table-widget";

export { serializeMarkdownTable, parseMarkdownTable, TableBlockEditorWidget } from "./table-widget";
export type { ColumnAlign, ParsedMarkdownTable } from "./table-widget";
export type { TableContextMenuPayload } from "./context-menu";

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** GFM 表格：表头行 + 分隔行 + 若干数据行，整块替换为可视化表格编辑器 */
const matchTable: BlockMatcher = ({ state, lineNo, line, trimmed, totalLines, readOnly }) => {
    if (!(trimmed.includes("|") && lineNo + 1 <= totalLines && TABLE_SEPARATOR.test(state.doc.line(lineNo + 1).text))) {
        return null;
    }
    let endLine = lineNo + 1;
    while (
        endLine + 1 <= totalLines &&
        state.doc.line(endLine + 1).text.includes("|") &&
        state.doc.line(endLine + 1).text.trim().length > 0
    ) {
        endLine++;
    }
    const raw = state.doc.sliceString(line.from, state.doc.line(endLine).to);
    const parsed = parseMarkdownTable(raw);
    if (!parsed) return null;
    return {
        endLine,
        decoration: Decoration.replace({
            widget: new TableBlockEditorWidget(parsed, raw, line.from, state.doc.line(endLine).to, readOnly),
            block: true,
        }),
    };
};

export interface InsertTableOptions {
    row?: number;
    col?: number;
    /** 是否保留表头，默认 true（当前实现始终生成表头） */
    header?: boolean;
    align?: ColumnAlign[];
}

/** 在当前行之后插入一张表格 */
export function insertTable(view: EditorView, options: InsertTableOptions): void {
    const rows = Math.max(2, options.row || 3);
    const cols = Math.max(1, options.col || 3);
    const aligns = options.align || Array(cols).fill("left");
    const headerRow = `| ${Array.from({ length: cols }, (_, i) => `Column ${i + 1}`).join(" | ")} |`;
    const sepRow = `| ${Array.from({ length: cols }, (_, i) => {
        const a = aligns[i];
        if (a === "center") return ":---:";
        if (a === "right") return "---:";
        if (a === "left") return ":---";
        return "---";
    }).join(" | ")} |`;
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, () => `| ${Array(cols).fill("   ").join(" | ")} |`);
    insertBlockSnippet(view, [headerRow, sepRow, ...bodyRows].join("\n"));
}

/** 工具栏「更多」里的 7×7 表格生成器 */
function TableGridPanel({ view, close }: ToolbarMorePanelContext) {
    const [hoverRows, setHoverRows] = useState(3);
    const [hoverCols, setHoverCols] = useState(3);

    return (
        <div className="flex flex-col gap-2">
            <div className="text-xs font-medium text-muted-foreground">
                {hoverRows} × {hoverCols}
            </div>
            <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 49 }, (_, idx) => {
                    const r = Math.floor(idx / 7) + 1;
                    const c = (idx % 7) + 1;
                    const active = r <= hoverRows && c <= hoverCols;
                    return (
                        <button
                            key={idx}
                            type="button"
                            onMouseEnter={() => {
                                setHoverRows(Math.max(2, r));
                                setHoverCols(c);
                            }}
                            onClick={() => {
                                insertTable(view, { row: Math.max(2, r), col: c, header: true });
                                close();
                            }}
                            className={cn(
                                "h-4 w-4 rounded-sm border transition-colors",
                                active ? "border-brand bg-brand/30" : "border-border bg-muted/40",
                            )}
                        />
                    );
                })}
            </div>
        </div>
    );
}

/**
 * 表格：GFM 表格整块所见即所得（线头加行列、右键菜单、列对齐），工具栏与斜杠菜单可插入。
 */
export function table(): EditorFeature {
    return defineFeature("table", {
        extension: [
            blockMatchers.of([matchTable]),
            contextMenuProviders.of([
                { id: "builtin-table-menu", scope: "table", priority: 10, provider: tableContextMenu },
            ]),
            toolbarItems.of([
                {
                    id: "table",
                    order: 50,
                    group: 3,
                    more: {
                        label: { zh: "插入表格", en: "Insert Table" },
                        icon: <TableIcon className="h-3.5 w-3.5" />,
                        panel: (ctx) => <TableGridPanel {...ctx} />,
                    },
                },
            ]),
            slashCommands.of([
                {
                    id: "table",
                    order: 24,
                    label: { zh: "表格", en: "Table" },
                    hint: "3×3",
                    keywords: "table grid 表格",
                    icon: <TableIcon className="h-4 w-4" />,
                    run: (view) => insertTable(view, { row: 3, col: 3, header: true }),
                },
            ]),
        ],
    });
}

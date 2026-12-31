import { EditorView, WidgetType } from "@codemirror/view";
import {
    exitBlockToEditor,
    InternalBlockSync,
    isEnglishLocale,
    resolveLiveBlockRange,
    showEditorContextMenu,
} from "@pkmer/extension-core";
import type { TableContextMenuPayload } from "./context-menu";

const LUCIDE_PLUS_12 =
    '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';

const LUCIDE_PLUS_14 =
    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';

export type ColumnAlign = "left" | "center" | "right" | null;

export interface ParsedMarkdownTable {
    headers: string[];
    alignments: ColumnAlign[];
    rows: string[][];
}

const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function splitTableRow(line: string): string[] {
    let trimmed = line.trim();
    if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
    if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);

    const cells: string[] = [];
    let buf = "";
    for (let i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
            buf += "|";
            i++;
            continue;
        }
        if (trimmed[i] === "|") {
            cells.push(buf.trim());
            buf = "";
            continue;
        }
        buf += trimmed[i];
    }
    cells.push(buf.trim());
    return cells;
}

function parseAlignCell(cell: string): ColumnAlign {
    const t = cell.trim();
    const left = t.startsWith(":");
    const right = t.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return null;
}

export function parseMarkdownTable(raw: string): ParsedMarkdownTable | null {
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return null;
    if (!lines[0].includes("|") || !TABLE_SEP_RE.test(lines[1])) return null;

    const headers = splitTableRow(lines[0]);
    const sepCells = splitTableRow(lines[1]);
    const colCount = Math.max(headers.length, sepCells.length);
    if (colCount === 0) return null;

    const normalize = (arr: string[]) => {
        const res = arr.slice(0, colCount);
        while (res.length < colCount) res.push("");
        return res;
    };

    const alignments: ColumnAlign[] = Array.from({ length: colCount }, (_, i) => parseAlignCell(sepCells[i] || "---"));

    const rows = lines.slice(2).map((line) => normalize(splitTableRow(line)));
    return {
        headers: normalize(headers),
        alignments,
        rows: rows.length > 0 ? rows : [Array(colCount).fill("")],
    };
}

function escapeCell(text: string): string {
    return text
        .replace(/\r\n?/g, "\n")
        .replace(/\n/g, "<br>")
        .replace(/(?<!\\)\|/g, "\\|")
        .trim();
}

function unescapeCellForEdit(text: string): string {
    return text.replace(/<br\s*\/?>/gi, "\n").replace(/\\\|/g, "|");
}

/**
 * 将结构化表格序列化为规范对齐的 GFM 管道表（100% 合法标准 Markdown）。
 */
export function serializeMarkdownTable(table: ParsedMarkdownTable): string {
    const colCount = Math.max(1, table.headers.length);
    const escHeaders = table.headers.map(escapeCell);
    const escRows = table.rows.map((r) => Array.from({ length: colCount }, (_, c) => escapeCell(r[c] ?? "")));

    const colWidths = Array.from({ length: colCount }, (_, c) => {
        const headerLen = escHeaders[c]?.length ?? 0;
        const maxRowLen = Math.max(0, ...escRows.map((r) => (r[c] ?? "").length));
        return Math.max(3, headerLen, maxRowLen);
    });

    const formatLine = (cells: string[]) => `| ${cells.map((cell, c) => cell.padEnd(colWidths[c], " ")).join(" | ")} |`;

    const sepLine = `| ${table.alignments
        .slice(0, colCount)
        .map((align, c) => {
            const w = Math.max(3, colWidths[c]);
            if (align === "center") return `:${"-".repeat(Math.max(1, w - 2))}:`;
            if (align === "right") return `${"-".repeat(Math.max(2, w - 1))}:`;
            if (align === "left") return `:${"-".repeat(Math.max(2, w - 1))}`;
            return "-".repeat(w);
        })
        .join(" | ")} |`;

    return [formatLine(escHeaders), sepLine, ...escRows.map(formatLine)].join("\n");
}

interface TableWidgetInternalState {
    from: number;
    to: number;
    raw: string;
    data: ParsedMarkdownTable;
    focused: boolean;
    activeRow: number; // 0 = header, 1..n = body
    activeCol: number;
    tableEl: HTMLTableElement | null;
    syncTimer: number | null;
    resizeObserver: ResizeObserver | null;
    rebuildGrid: (focusCell?: { row: number; col: number }) => void;
}

const activeTableWidgets = new WeakMap<HTMLElement, TableWidgetInternalState>();

/**
 * 原生体验 GFM 表格块内可视化编辑器（CM6 Block Widget）：
 * - 常态纯净圆角暖墨表格，彻底移除顶部工具栏，视觉与只读视图 1:1 统一；
 * - 线头微交互：列竖线顶端与行横线起始处悬停浮现 Lucide `+` 按钮（附琥珀金引导线），点击原位精准插列/插行；
 * - 边缘快捷增行/增列：表格右侧与底边悬停显现轻量化 Lucide `+` 条，一键末尾增列/增行；
 * - 右键任意单元格呼出通过 `registerEditorContextMenu("table", ...)` 注册的场景右键菜单（插行列 / 列对齐 / 删行 / 删列 / 删表）；
 * - 写回带 `InternalBlockSync` 注解，`updateDOM()` 活跃态原位复用 DOM，中文 IME 与光标零失焦。
 */
export class TableBlockEditorWidget extends WidgetType {
    constructor(
        readonly parsed: ParsedMarkdownTable,
        readonly raw: string,
        readonly from: number,
        readonly to: number,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: TableBlockEditorWidget): boolean {
        return (
            other.raw === this.raw &&
            other.from === this.from &&
            other.to === this.to &&
            other.readOnly === this.readOnly
        );
    }

    private commit(view: EditorView, root: HTMLElement, state: TableWidgetInternalState) {
        const nextRaw = serializeMarkdownTable(state.data);
        if (nextRaw === state.raw) return;

        const range = resolveLiveBlockRange(view, root, state.raw, state.from, state.to);
        if (!range) return;

        state.raw = nextRaw;
        state.from = range.from;
        state.to = range.from + nextRaw.length;

        view.dispatch({
            changes: { from: range.from, to: range.to, insert: nextRaw },
            annotations: InternalBlockSync.of("table"),
        });
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();
        const root = document.createElement("div");
        root.className = "pkmer-cm-table-block group/table relative";
        if (this.readOnly) {
            root.dataset.readonly = "true";
        }

        // 2x2 原生网格：主体表格区 + 右侧加列条 + 底边加行条
        const shell = document.createElement("div");
        shell.className = "pkmer-table-shell";

        const stage = document.createElement("div");
        stage.className = "pkmer-table-stage relative min-w-0";

        const frame = document.createElement("div");
        frame.className = "pkmer-table-frame rounded-lg border border-border/80 bg-background/60 overflow-x-auto";

        const tableEl = document.createElement("table");
        tableEl.className = "w-full border-collapse text-sm";

        // 挂在 overflow:visible 层的线头控制点与琥珀金插入引导线（绝不污染 contentEditable 单元格）
        const handlesLayer = document.createElement("div");
        handlesLayer.className = "pkmer-table-handles-layer";

        const guideLine = document.createElement("div");
        guideLine.className = "pkmer-table-insert-guide";
        guideLine.style.display = "none";

        const addColEdgeBtn = document.createElement("button");
        addColEdgeBtn.type = "button";
        addColEdgeBtn.className = "pkmer-table-edge-btn pkmer-table-edge-col";
        addColEdgeBtn.title = isEn ? "Add column" : "添加一列";
        addColEdgeBtn.setAttribute("aria-label", isEn ? "Add column" : "添加一列");
        addColEdgeBtn.innerHTML = LUCIDE_PLUS_14;

        const addRowEdgeBtn = document.createElement("button");
        addRowEdgeBtn.type = "button";
        addRowEdgeBtn.className = "pkmer-table-edge-btn pkmer-table-edge-row";
        addRowEdgeBtn.title = isEn ? "Add row" : "添加一行";
        addRowEdgeBtn.setAttribute("aria-label", isEn ? "Add row" : "添加一行");
        addRowEdgeBtn.innerHTML = LUCIDE_PLUS_14;

        const state: TableWidgetInternalState = {
            from: this.from,
            to: this.to,
            raw: this.raw,
            data: {
                headers: [...this.parsed.headers],
                alignments: [...this.parsed.alignments],
                rows: this.parsed.rows.map((r) => [...r]),
            },
            focused: false,
            activeRow: 0,
            activeCol: 0,
            tableEl,
            syncTimer: null,
            resizeObserver: null,
            rebuildGrid: () => {},
        };

        const scheduleCommit = () => {
            if (state.syncTimer !== null) window.clearTimeout(state.syncTimer);
            state.syncTimer = window.setTimeout(() => {
                state.syncTimer = null;
                this.commit(view, root, state);
            }, 140);
        };

        const flushCommit = () => {
            if (state.syncTimer !== null) {
                window.clearTimeout(state.syncTimer);
                state.syncTimer = null;
            }
            this.commit(view, root, state);
        };

        const focusCellAt = (row: number, col: number) => {
            const cell = tableEl.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);
            if (!cell) return;
            cell.focus();
            const sel = window.getSelection();
            if (sel) {
                const range = document.createRange();
                range.selectNodeContents(cell);
                range.collapse(false);
                sel.removeAllRanges();
                sel.addRange(range);
            }
        };

        // 统一表格结构变更动作（供线头 + 按钮、边缘 + 条与右键菜单共用）
        const insertRowAt = (bodyIndex: number, focusCol = state.activeCol) => {
            const idx = Math.max(0, Math.min(state.data.rows.length, bodyIndex));
            state.data.rows.splice(idx, 0, Array(state.data.headers.length).fill(""));
            flushCommit();
            state.rebuildGrid({ row: idx + 1, col: Math.min(focusCol, state.data.headers.length - 1) });
        };

        const insertColAt = (colIndex: number, focusRow = state.activeRow) => {
            const idx = Math.max(0, Math.min(state.data.headers.length, colIndex));
            state.data.headers.splice(idx, 0, "");
            state.data.alignments.splice(idx, 0, "left");
            state.data.rows.forEach((r) => r.splice(idx, 0, ""));
            flushCommit();
            state.rebuildGrid({ row: focusRow, col: idx });
        };

        const deleteRowAt = (bodyIndex: number) => {
            if (state.data.rows.length <= 1) return;
            const delIdx = Math.max(0, Math.min(state.data.rows.length - 1, bodyIndex));
            state.data.rows.splice(delIdx, 1);
            flushCommit();
            state.rebuildGrid({
                row: Math.min(state.data.rows.length, delIdx + 1),
                col: state.activeCol,
            });
        };

        const deleteColAt = (colIndex: number) => {
            if (state.data.headers.length <= 1) return;
            const delCol = Math.max(0, Math.min(state.data.headers.length - 1, colIndex));
            state.data.headers.splice(delCol, 1);
            state.data.alignments.splice(delCol, 1);
            state.data.rows.forEach((r) => r.splice(delCol, 1));
            const nextCol = Math.max(0, delCol - 1);
            state.activeCol = nextCol;
            flushCommit();
            state.rebuildGrid({ row: state.activeRow, col: nextCol });
        };

        const setColAlignAt = (colIndex: number, align: ColumnAlign) => {
            const c = Math.max(0, Math.min(state.data.alignments.length - 1, colIndex));
            state.data.alignments[c] = align;
            flushCommit();
            state.rebuildGrid({ row: state.activeRow, col: c });
        };

        const deleteWholeTable = () => {
            const range = resolveLiveBlockRange(view, root, state.raw, state.from, state.to);
            if (!range) return;
            view.dispatch({
                changes: { from: range.from, to: range.to, insert: "" },
                selection: { anchor: range.from },
            });
            view.focus();
        };

        const hideGuide = () => {
            guideLine.style.display = "none";
        };

        const showVerticalGuide = (x: number) => {
            const h = frame.offsetHeight;
            guideLine.className = "pkmer-table-insert-guide pkmer-table-insert-guide-v";
            guideLine.style.left = `${x}px`;
            guideLine.style.top = "0px";
            guideLine.style.width = "2px";
            guideLine.style.height = `${h}px`;
            guideLine.style.display = "block";
        };

        const showHorizontalGuide = (y: number) => {
            const w = frame.offsetWidth;
            guideLine.className = "pkmer-table-insert-guide pkmer-table-insert-guide-h";
            guideLine.style.left = "0px";
            guideLine.style.top = `${y}px`;
            guideLine.style.width = `${w}px`;
            guideLine.style.height = "2px";
            guideLine.style.display = "block";
        };

        /**
         * 同步每条列竖线顶端 & 每条行横线起始处的 Lucide `+` 原位插入控制点。
         */
        const syncLineHandles = () => {
            if (this.readOnly) {
                handlesLayer.innerHTML = "";
                return;
            }
            handlesLayer.innerHTML = "";
            handlesLayer.appendChild(guideLine);
            hideGuide();

            const scrollLeft = frame.scrollLeft;
            const maxVisibleX = frame.clientWidth;

            // 1. 列竖线顶端 `+`（覆盖第 0 条左边界到第 N 条右边界）
            const headerCells = Array.from(tableEl.querySelectorAll<HTMLElement>("thead th"));
            if (headerCells.length > 0) {
                const colBoundaries: Array<{ x: number; insertIndex: number }> = [];
                headerCells.forEach((th, idx) => {
                    const leftX = th.offsetLeft - scrollLeft;
                    if (idx === 0) {
                        colBoundaries.push({ x: leftX, insertIndex: 0 });
                    }
                    colBoundaries.push({ x: leftX + th.offsetWidth, insertIndex: idx + 1 });
                });

                for (const b of colBoundaries) {
                    if (maxVisibleX > 0 && (b.x < -4 || b.x > maxVisibleX + 4)) continue;
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "pkmer-table-line-plus pkmer-table-line-plus-col";
                    btn.style.left = `${b.x}px`;
                    btn.dataset.insertCol = String(b.insertIndex);
                    btn.title = isEn ? "Insert column here" : "在此处插入一列";
                    btn.setAttribute("aria-label", isEn ? "Insert column here" : "在此处插入一列");
                    btn.innerHTML = LUCIDE_PLUS_12;
                    btn.addEventListener("mouseenter", () => showVerticalGuide(b.x));
                    btn.addEventListener("mouseleave", hideGuide);
                    btn.addEventListener("mousedown", (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        hideGuide();
                        insertColAt(b.insertIndex, 0);
                    });
                    handlesLayer.appendChild(btn);
                }
            }

            // 2. 行横线起始处 `+`（表头底线 + 每条数据行底线）
            const allRows = Array.from(tableEl.querySelectorAll<HTMLElement>("thead tr, tbody tr"));
            allRows.forEach((tr, idx) => {
                const y = tr.offsetTop + tr.offsetHeight;
                const insertBodyIndex = idx; // 0 = 表头下方首行, 1..n = 第 idx 条数据行下方
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "pkmer-table-line-plus pkmer-table-line-plus-row";
                btn.style.top = `${y}px`;
                btn.dataset.insertRow = String(insertBodyIndex);
                btn.title = isEn ? "Insert row here" : "在此处插入一行";
                btn.setAttribute("aria-label", isEn ? "Insert row here" : "在此处插入一行");
                btn.innerHTML = LUCIDE_PLUS_12;
                btn.addEventListener("mouseenter", () => showHorizontalGuide(y));
                btn.addEventListener("mouseleave", hideGuide);
                btn.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    hideGuide();
                    insertRowAt(insertBodyIndex, 0);
                });
                handlesLayer.appendChild(btn);
            });
        };

        const bindCellEvents = (cell: HTMLElement, rowIdx: number, colIdx: number) => {
            cell.dataset.row = String(rowIdx);
            cell.dataset.col = String(colIdx);
            if (this.readOnly) {
                cell.contentEditable = "false";
                return;
            }
            cell.contentEditable = "true";
            cell.spellcheck = false;

            cell.addEventListener("focus", () => {
                state.focused = true;
                state.activeRow = rowIdx;
                state.activeCol = colIdx;
            });

            cell.addEventListener("contextmenu", (e) => {
                state.activeRow = rowIdx;
                state.activeCol = colIdx;
                const payload: TableContextMenuPayload = {
                    rowIndex: rowIdx,
                    colIndex: colIdx,
                    totalBodyRows: state.data.rows.length,
                    totalCols: state.data.headers.length,
                    colAlign: state.data.alignments[colIdx] || "left",
                    insertRowAbove: () => {
                        if (rowIdx <= 0) return;
                        insertRowAt(rowIdx - 1, colIdx);
                    },
                    insertRowBelow: () => {
                        insertRowAt(rowIdx === 0 ? 0 : rowIdx, colIdx);
                    },
                    insertColLeft: () => insertColAt(colIdx, rowIdx),
                    insertColRight: () => insertColAt(colIdx + 1, rowIdx),
                    setColAlign: (align) => setColAlignAt(colIdx, align),
                    deleteRow: () => {
                        if (rowIdx <= 0) return;
                        deleteRowAt(rowIdx - 1);
                    },
                    deleteCol: () => deleteColAt(colIdx),
                    deleteTable: deleteWholeTable,
                };
                showEditorContextMenu({
                    scope: "table",
                    view,
                    event: e,
                    target: cell,
                    payload,
                });
            });

            cell.addEventListener("input", () => {
                const text = cell.innerText.replace(/\r\n?/g, "\n");
                if (rowIdx === 0) {
                    state.data.headers[colIdx] = text;
                } else {
                    state.data.rows[rowIdx - 1][colIdx] = text;
                }
                scheduleCommit();
                requestAnimationFrame(syncLineHandles);
            });

            cell.addEventListener("keydown", (e) => {
                if (e.isComposing) return;
                const totalRows = 1 + state.data.rows.length;
                const totalCols = state.data.headers.length;

                if (e.key === "Tab") {
                    e.preventDefault();
                    e.stopPropagation();
                    let nextRow = rowIdx;
                    let nextCol = colIdx + (e.shiftKey ? -1 : 1);
                    if (nextCol >= totalCols) {
                        nextCol = 0;
                        nextRow++;
                    } else if (nextCol < 0) {
                        nextCol = totalCols - 1;
                        nextRow--;
                    }
                    if (nextRow >= totalRows) {
                        insertRowAt(state.data.rows.length, 0);
                    } else if (nextRow < 0) {
                        flushCommit();
                        state.focused = false;
                        exitBlockToEditor(view, state.from, state.to, "before");
                    } else {
                        focusCellAt(nextRow, nextCol);
                    }
                    return;
                }

                if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (rowIdx + 1 < totalRows) {
                        focusCellAt(rowIdx + 1, colIdx);
                    } else {
                        insertRowAt(state.data.rows.length, colIdx);
                    }
                    return;
                }

                if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    flushCommit();
                    state.focused = false;
                    exitBlockToEditor(view, state.from, state.to, "after");
                    return;
                }

                if (e.key === "ArrowUp" && rowIdx === 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    flushCommit();
                    state.focused = false;
                    exitBlockToEditor(view, state.from, state.to, "before");
                    return;
                }

                if (e.key === "ArrowUp" && rowIdx > 0) {
                    e.preventDefault();
                    focusCellAt(rowIdx - 1, colIdx);
                    return;
                }

                if (e.key === "ArrowDown") {
                    e.preventDefault();
                    if (rowIdx + 1 < totalRows) {
                        focusCellAt(rowIdx + 1, colIdx);
                    } else {
                        flushCommit();
                        state.focused = false;
                        exitBlockToEditor(view, state.from, state.to, "after");
                    }
                }
            });
        };

        const rebuildGrid = (focusCell?: { row: number; col: number }) => {
            tableEl.innerHTML = "";
            const thead = document.createElement("thead");
            const headerTr = document.createElement("tr");
            headerTr.className = "bg-muted/45 border-b border-border";

            state.data.headers.forEach((headerText, colIdx) => {
                const th = document.createElement("th");
                const align = state.data.alignments[colIdx] || "left";
                th.className =
                    "border-r last:border-r-0 border-border/60 px-3 py-2 font-semibold text-foreground outline-none focus:bg-brand/10 focus-visible:outline-none min-w-[84px] whitespace-pre-wrap";
                th.style.textAlign = align;
                th.innerText = unescapeCellForEdit(headerText);
                bindCellEvents(th, 0, colIdx);
                headerTr.appendChild(th);
            });
            thead.appendChild(headerTr);

            const tbody = document.createElement("tbody");
            state.data.rows.forEach((rowCells, bodyIdx) => {
                const tr = document.createElement("tr");
                tr.className = "h-8 border-b last:border-b-0 border-border/50 hover:bg-muted/20";
                state.data.headers.forEach((_, colIdx) => {
                    const td = document.createElement("td");
                    const align = state.data.alignments[colIdx] || "left";
                    td.className =
                        "border-r last:border-r-0 border-border/60 px-3 py-1.5 text-foreground outline-none focus:bg-brand/10 focus-visible:outline-none min-w-[84px] whitespace-pre-wrap align-top";
                    td.style.textAlign = align;
                    td.innerText = unescapeCellForEdit(rowCells[colIdx] ?? "");
                    bindCellEvents(td, bodyIdx + 1, colIdx);
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });

            tableEl.append(thead, tbody);
            syncLineHandles();
            requestAnimationFrame(syncLineHandles);

            if (focusCell) {
                requestAnimationFrame(() => focusCellAt(focusCell.row, focusCell.col));
            }
        };

        state.rebuildGrid = rebuildGrid;
        activeTableWidgets.set(root, state);

        addColEdgeBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            insertColAt(state.data.headers.length, 0);
        });

        addRowEdgeBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            insertRowAt(state.data.rows.length, 0);
        });

        frame.addEventListener("scroll", () => syncLineHandles(), { passive: true });

        if (typeof ResizeObserver !== "undefined") {
            const ro = new ResizeObserver(() => syncLineHandles());
            ro.observe(tableEl);
            ro.observe(frame);
            state.resizeObserver = ro;
        }

        root.addEventListener("focusout", (e) => {
            const next = e.relatedTarget as Node | null;
            if (!next || !root.contains(next)) {
                state.focused = false;
                flushCommit();
            }
        });

        frame.appendChild(tableEl);
        if (this.readOnly) {
            stage.append(frame);
            shell.append(stage);
        } else {
            stage.append(frame, handlesLayer);
            shell.append(stage, addColEdgeBtn, addRowEdgeBtn);
        }
        root.appendChild(shell);
        rebuildGrid();
        return root;
    }

    updateDOM(dom: HTMLElement): boolean {
        const state = activeTableWidgets.get(dom);
        if (!state) return false;
        // readonly 状态发生变化时交由 CM6 重新构建 DOM，确保编辑控件完整热挂载/卸载
        if ((dom.dataset.readonly === "true") !== this.readOnly) {
            return false;
        }

        // 块内聚焦编辑时原位保焦复用 DOM，彻底杜绝打字/IME 跳焦
        if (state.focused) {
            state.from = this.from;
            state.to = this.to;
            state.raw = this.raw;
            return true;
        }

        state.from = this.from;
        state.to = this.to;
        state.raw = this.raw;
        state.data = {
            headers: [...this.parsed.headers],
            alignments: [...this.parsed.alignments],
            rows: this.parsed.rows.map((r) => [...r]),
        };
        state.rebuildGrid();
        return true;
    }

    destroy(dom: HTMLElement): void {
        const state = activeTableWidgets.get(dom);
        if (!state) return;
        if (state.syncTimer !== null) {
            window.clearTimeout(state.syncTimer);
            state.syncTimer = null;
        }
        state.resizeObserver?.disconnect();
        activeTableWidgets.delete(dom);
    }

    ignoreEvent(event: Event): boolean {
        if (this.readOnly) {
            // 只读态放行双击冒泡，便于卡片双击原地热切编辑
            return event.type !== "dblclick";
        }
        return event.type !== "dragstart";
    }
}

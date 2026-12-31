import { isEnglishLocale, MENU_ICONS, type EditorContextMenuProvider } from "@pkmer/extension-core";

/** 表格右键菜单场景的载荷：当前行列信息与各操作入口 */
export interface TableContextMenuPayload {
    rowIndex: number; // 0 = 表头, 1..n = 数据行
    colIndex: number;
    totalBodyRows: number;
    totalCols: number;
    colAlign: "left" | "center" | "right";
    insertRowAbove: () => void;
    insertRowBelow: () => void;
    insertColLeft: () => void;
    insertColRight: () => void;
    setColAlign: (align: "left" | "center" | "right") => void;
    deleteRow: () => void;
    deleteCol: () => void;
    deleteTable: () => void;
}

/** 表格内置右键菜单：插行插列、本列对齐、删除行 / 列 / 整表 */
export const tableContextMenu: EditorContextMenuProvider<TableContextMenuPayload> = (ctx) => {
    const p = ctx.payload;
    if (!p) return null;
    const isEn = isEnglishLocale();
    const isHeader = p.rowIndex === 0;

    return [
        {
            id: "table-insert-row-above",
            label: isEn ? "Insert row above" : "在上方插入行",
            iconSvg: MENU_ICONS.rowAbove,
            disabled: isHeader,
            onSelect: p.insertRowAbove,
        },
        {
            id: "table-insert-row-below",
            label: isEn ? "Insert row below" : "在下方插入行",
            iconSvg: MENU_ICONS.rowBelow,
            onSelect: p.insertRowBelow,
        },
        {
            id: "table-insert-col-left",
            label: isEn ? "Insert column left" : "在左侧插入列",
            iconSvg: MENU_ICONS.colLeft,
            onSelect: p.insertColLeft,
        },
        {
            id: "table-insert-col-right",
            label: isEn ? "Insert column right" : "在右侧插入列",
            iconSvg: MENU_ICONS.colRight,
            onSelect: p.insertColRight,
        },
        { type: "separator" },
        {
            id: "table-align-left",
            label: isEn ? "Align column left" : "本列左对齐",
            iconSvg: MENU_ICONS.alignLeft,
            checked: p.colAlign === "left",
            onSelect: () => p.setColAlign("left"),
        },
        {
            id: "table-align-center",
            label: isEn ? "Align column center" : "本列居中对齐",
            iconSvg: MENU_ICONS.alignCenter,
            checked: p.colAlign === "center",
            onSelect: () => p.setColAlign("center"),
        },
        {
            id: "table-align-right",
            label: isEn ? "Align column right" : "本列右对齐",
            iconSvg: MENU_ICONS.alignRight,
            checked: p.colAlign === "right",
            onSelect: () => p.setColAlign("right"),
        },
        { type: "separator" },
        {
            id: "table-delete-row",
            label: isEn ? "Delete row" : "删除当前行",
            iconSvg: MENU_ICONS.trash,
            danger: true,
            disabled: isHeader || p.totalBodyRows <= 1,
            onSelect: p.deleteRow,
        },
        {
            id: "table-delete-col",
            label: isEn ? "Delete column" : "删除当前列",
            iconSvg: MENU_ICONS.trash,
            danger: true,
            disabled: p.totalCols <= 1,
            onSelect: p.deleteCol,
        },
        {
            id: "table-delete-all",
            label: isEn ? "Delete table" : "删除整个表格",
            iconSvg: MENU_ICONS.trash,
            danger: true,
            onSelect: p.deleteTable,
        },
    ];
};

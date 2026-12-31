/**
 * 编辑器专用轻量双语词表（仅 ~1 KB，彻底避免把全站 ENUITranslations/ZHUITranslations
 * 巨型字典静态拖入首屏主包）。
 */
import { getEditorHost } from "../host/editor-host";

const ZH_EDITOR_TRANSLATIONS = {
    table: {
        "insert-left": "左侧插入",
        "insert-right": "右侧插入",
        "insert-above": "上方插入",
        "insert-below": "下方插入",
        "clear-contents": "清空内容",
        "delete-column": "删除列",
        "delete-row": "删除行",
        "delete-table": "删除表格",
        "create-table": "创建表格",
        "select-dimensions": "将鼠标悬停在网格上选择尺寸",
        "table-align": "表格对齐",
        "align-left": "左对齐",
        "align-center": "居中",
        "align-right": "右对齐",
        rows: "行",
        columns: "列",
        "insert-table": "插入表格",
    },
    ui: {
        "no-results": "无结果",
        "paste-link": "粘贴链接...",
        "remove-link": "移除链接",
        "embed-link": "嵌入链接",
        upload: "上传",
        "insert-image": "插入图片",
        "paste-image-link": "粘贴图片链接...",
        bold: "粗体",
        italic: "斜体",
        underline: "下划线",
        highlight: "高亮",
        strikethrough: "删除线",
        code: "代码",
        link: "链接",
    },
} as const;

const EN_EDITOR_TRANSLATIONS = {
    table: {
        "insert-left": "Insert Left",
        "insert-right": "Insert Right",
        "insert-above": "Insert Above",
        "insert-below": "Insert Below",
        "clear-contents": "Clear Contents",
        "delete-column": "Delete Column",
        "delete-row": "Delete Row",
        "delete-table": "Delete Table",
        "create-table": "Create a Table",
        "select-dimensions": "Hover over the grid to select dimensions",
        "table-align": "Table Align",
        "align-left": "Left",
        "align-center": "Center",
        "align-right": "Right",
        rows: "Rows",
        columns: "Columns",
        "insert-table": "Insert Table",
    },
    ui: {
        "no-results": "No results",
        "paste-link": "Paste the link...",
        "remove-link": "Remove link",
        "embed-link": "Embed Link",
        upload: "Upload",
        "insert-image": "Insert Image",
        "paste-image-link": "Paste the image link...",
        bold: "Bold",
        italic: "Italic",
        underline: "Underline",
        highlight: "Highlight",
        strikethrough: "Strikethrough",
        code: "Code",
        link: "Link",
    },
} as const;

export function isEnglishLocale(): boolean {
    const locale = getEditorHost().resolveLocale();
    return typeof locale === "string" && locale.toLowerCase().startsWith("en");
}

export function getEditorTranslations() {
    return isEnglishLocale() ? EN_EDITOR_TRANSLATIONS : ZH_EDITOR_TRANSLATIONS;
}

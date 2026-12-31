import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
    HighlightStyle,
    type LanguageDescription,
    type LanguageSupport,
    syntaxHighlighting,
} from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { GFM, type MarkdownConfig } from "@lezer/markdown";
import { tags as t } from "@lezer/highlight";
import { markdownCodeLanguages, markdownSyntax } from "./feature/feature";

export type CodeLanguageLoader = (info: string) => LanguageDescription | null;

export interface MarkdownLanguageOptions {
    /** 各功能贡献的语法扩展（如 `==高亮==`），在 GFM 之后追加 */
    syntax?: readonly MarkdownConfig[];
    /** 围栏代码块按语言名加载高亮；由代码块功能提供 */
    codeLanguages?: CodeLanguageLoader;
}

const NO_SYNTAX: readonly MarkdownConfig[] = [];

// 语言配置不含文档或视图状态：相同配置的所有编辑器（含嵌套 Callout）共用同一份解析器。
// 语法扩展数组每次从 Facet 合并出来都是新引用，所以按内容（逐项全等）比对而不是按引用。
const languageCache: Array<{
    syntax: readonly MarkdownConfig[];
    loader: CodeLanguageLoader | undefined;
    support: LanguageSupport;
}> = [];

function sameSyntax(a: readonly MarkdownConfig[], b: readonly MarkdownConfig[]): boolean {
    return a === b || (a.length === b.length && a.every((item, index) => item === b[index]));
}

export function createMarkdownLanguageExtension(options: MarkdownLanguageOptions = {}): LanguageSupport {
    const syntax = options.syntax?.length ? options.syntax : NO_SYNTAX;
    const cached = languageCache.find(
        (entry) => entry.loader === options.codeLanguages && sameSyntax(entry.syntax, syntax),
    );
    if (cached) return cached.support;

    const support = markdown({
        base: markdownLanguage,
        extensions: [GFM, ...syntax],
        codeLanguages: options.codeLanguages,
    });
    languageCache.push({ syntax, loader: options.codeLanguages, support });
    return support;
}

/** 嵌套子编辑器用：沿用父编辑器状态里记录的解析器配置。 */
export function languageForState(state: EditorState): LanguageSupport {
    return createMarkdownLanguageExtension({
        syntax: state.facet(markdownSyntax),
        codeLanguages: state.facet(markdownCodeLanguages)[0],
    });
}

/**
 * 基础语法高亮：只放与具体 Markdown 功能无关的通用配色。
 * 标题字号、粗体、高亮底色等由对应的功能包各自提供 HighlightStyle。
 */
export const pkmerHighlightStyle = HighlightStyle.define([
    {
        tag: t.monospace,
        fontFamily: "var(--font-monospace-default, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)",
        fontSize: "0.88em",
    },
    {
        tag: t.link,
        color: "hsl(var(--brand-ink, 36 90% 38%))",
        textDecoration: "underline",
        textUnderlineOffset: "2px",
    },
    { tag: t.url, color: "hsl(var(--muted-foreground, 33 10% 42%))" },
    { tag: t.processingInstruction, color: "hsl(var(--muted-foreground, 33 10% 42%) / 0.72)" },
    { tag: t.meta, color: "hsl(var(--muted-foreground, 33 10% 42%) / 0.72)" },
    { tag: t.comment, color: "#8b857e", fontStyle: "italic" },
    { tag: t.keyword, color: "#c2410c", fontWeight: "500" },
    { tag: t.string, color: "#15803d" },
    { tag: t.number, color: "#b45309" },
    { tag: t.variableName, color: "hsl(var(--foreground, 30 12% 11%))" },
    { tag: t.typeName, color: "#0369a1" },
    { tag: t.function(t.variableName), color: "#7c3aed" },
]);

export const pkmerSyntaxHighlighting = syntaxHighlighting(pkmerHighlightStyle);

/**
 * 基础编辑器主题：排版、光标、选区色。
 * 各功能的 `.cm-md-*` 规则由功能包自己的 `EditorView.theme` 提供。
 */
export const pkmerCmTheme = EditorView.theme({
    "&": {
        backgroundColor: "transparent",
        color: "hsl(var(--foreground, 30 12% 11%))",
        fontSize: "15px",
        lineHeight: "1.7",
        fontFamily: "inherit",
        outline: "none",
    },
    "&.cm-focused": {
        outline: "none",
    },
    ".cm-scroller": {
        fontFamily: "inherit",
        lineHeight: "1.7",
        overflow: "visible",
    },
    ".cm-content": {
        padding: "8px 0 16px 0",
        caretColor: "hsl(var(--brand, 38 96% 49%))",
    },
    ".cm-line": {
        padding: "1px 0",
    },
    ".cm-placeholder": {
        color: "hsl(var(--muted-foreground, 33 10% 42%))",
        opacity: "0.75",
    },
    ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "hsl(var(--brand, 38 96% 49%))",
        borderLeftWidth: "2px",
    },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
        backgroundColor: "hsl(var(--brand, 38 96% 49%) / 0.22)",
    },
});

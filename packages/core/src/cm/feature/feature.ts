import { EditorState, Extension, Facet } from "@codemirror/state";
import type { LanguageDescription } from "@codemirror/language";
import type { MarkdownConfig } from "@lezer/markdown";

const FEATURE_MARKER: unique symbol = Symbol.for("@pkmer/extension-core/EditorFeature");

/**
 * 一个可安装的编辑器功能（`bold()`、`table()` 等工厂的返回值）：
 * - `extension` 是 CodeMirror 扩展本体，进入编辑器状态；
 * - `syntax` / `codeLanguages` 属于 Markdown 解析器层面，必须在创建编辑器之前收集，
 *   所以放在同一个对象上，由 `<PkmerEditor extensions={...}>` 统一装配。
 *
 * 结构上它同时是合法的 CodeMirror `Extension`，可以和任意扩展混在同一个数组里。
 */
export interface EditorFeature {
    readonly id: string;
    readonly extension: Extension;
    readonly syntax?: readonly MarkdownConfig[];
    readonly codeLanguages?: (info: string) => LanguageDescription | null;
    readonly [FEATURE_MARKER]: true;
}

export interface FeatureDefinition {
    extension: Extension;
    /** 并入 Markdown 解析器的语法扩展，例如新增一种行内标记 */
    syntax?: MarkdownConfig | readonly MarkdownConfig[];
    /** 围栏代码块按语言名加载高亮的方式 */
    codeLanguages?: (info: string) => LanguageDescription | null;
}

export function defineFeature(id: string, definition: FeatureDefinition): EditorFeature {
    return {
        id,
        extension: definition.extension,
        syntax: definition.syntax
            ? Array.isArray(definition.syntax)
                ? definition.syntax
                : [definition.syntax]
            : undefined,
        codeLanguages: definition.codeLanguages,
        [FEATURE_MARKER]: true,
    };
}

export function isEditorFeature(value: unknown): value is EditorFeature {
    return typeof value === "object" && value !== null && FEATURE_MARKER in value;
}

export interface CollectedFeatures {
    /** 按注册顺序排列的全部语法扩展 */
    readonly syntax: readonly MarkdownConfig[];
    /** 多个功能都提供时取第一个 */
    readonly codeLanguages?: (info: string) => LanguageDescription | null;
}

/**
 * 从扩展数组（可以是任意嵌套）里找出全部功能，收集解析器层面的贡献。
 * 扩展数组本身原样交给 CodeMirror，这里只负责在创建状态之前拿到 syntax。
 */
export function collectFeatures(extensions: readonly Extension[]): CollectedFeatures {
    const syntax: MarkdownConfig[] = [];
    let codeLanguages: CollectedFeatures["codeLanguages"];

    const walk = (extension: Extension, seen: Set<object>) => {
        if (Array.isArray(extension)) {
            for (const item of extension) walk(item, seen);
            return;
        }
        if (typeof extension !== "object" || extension === null || seen.has(extension)) return;
        seen.add(extension);
        if (isEditorFeature(extension)) {
            if (extension.syntax) syntax.push(...extension.syntax);
            codeLanguages ??= extension.codeLanguages;
        }
        // 扩展可以是数组，数组没有 extension 字段；只递归"带 extension 字段的包装对象"。
        const inner = "extension" in extension ? (extension as { extension?: Extension }).extension : undefined;
        if (inner) walk(inner, seen);
    };
    for (const extension of extensions) walk(extension, new Set());

    return { syntax, codeLanguages };
}

/** 当前编辑器装配的 Markdown 语法扩展。嵌套子编辑器据此复用同一套解析规则。 */
export const markdownSyntax = Facet.define<readonly MarkdownConfig[], readonly MarkdownConfig[]>({
    combine: (values) => values.flat(),
});

/** 当前编辑器使用的围栏代码语言加载器（取第一个）。 */
export const markdownCodeLanguages = Facet.define<(info: string) => LanguageDescription | null>();

/**
 * 当前编辑器安装的扩展数组本体。它不直接参与状态计算，
 * 只是把扩展对象原样存进状态，让 Callout 这类会创建嵌套子编辑器的功能能继承同一套扩展。
 */
export const inheritedExtensions = Facet.define<readonly Extension[], readonly Extension[]>({
    combine: (values) => values.flat(),
});

/** 嵌套子编辑器应继承的扩展：与父编辑器安装的功能完全一致。 */
export function inheritEditorExtensions(state: EditorState): readonly Extension[] {
    return state.facet(inheritedExtensions);
}

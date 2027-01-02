import { indentUnit } from "@codemirror/language";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { continueMarkupOnEnter, newlineAfterMarker, runNewlineHandlers } from "../formatting-commands";
import { createMarkdownLanguageExtension } from "../markdown-syntax";
import { collectFeatures, inheritedExtensions, markdownCodeLanguages, markdownSyntax } from "./feature";

/**
 * 把扩展数组装配进编辑器：
 * 先收集各功能在解析器层面的贡献（语法扩展、代码语言加载器）建好 Markdown 语言，
 * 再把扩展数组本体存进状态，供 Callout 这类会创建嵌套子编辑器的功能继承。
 * 语言自带的 keymap 是高优先级，同优先级下先装配的先执行，
 * 所以要先于语言补上需要抢在它前面的按键：功能声明、必须先于自带续行的回车命令
 * （如空引用行退出引用）、回车紧跟标记时保留标记后的空格、
 * 以及替换自带续行的 continueMarkupOnEnter（空列表项回车退出列表）。
 */
export function assembleFeatures(extensions: readonly Extension[]): Extension {
    const { syntax, codeLanguages } = collectFeatures(extensions);
    return [
        Prec.high(
            keymap.of([
                { key: "Enter", run: runNewlineHandlers },
                { key: "Enter", run: newlineAfterMarker },
                { key: "Enter", run: continueMarkupOnEnter },
            ]),
        ),
        createMarkdownLanguageExtension({ syntax, codeLanguages }),
        markdownSyntax.of(syntax),
        codeLanguages ? markdownCodeLanguages.of(codeLanguages) : [],
        inheritedExtensions.of(extensions),
        ...extensions,
    ];
}

/**
 * 嵌套子编辑器（如 Callout 正文）应安装的扩展：与父编辑器完全一致的功能集合，
 * 包括同一套 Markdown 解析器配置。调用方只需再补上自己的编排层（live preview 等）。
 * 缩进配置（tabSize）排在最前，让子编辑器与父编辑器保持一致。
 */
export function inheritedFeatureExtensions(state: EditorState): Extension {
    return [
        indentUnit.of(state.facet(indentUnit)),
        EditorState.tabSize.of(state.facet(EditorState.tabSize)),
        assembleFeatures(state.facet(inheritedExtensions)),
    ];
}

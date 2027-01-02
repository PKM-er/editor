// 跨包集成测试共用的装配：与 <PkmerEditor extensions={...}> 一致的方式挂一个裸 CodeMirror 视图。
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
    assembleFeatures,
    codeIndentKeymap,
    createLivePreviewExtension,
    indentSettings,
    pkmerCmTheme,
    pkmerSyntaxHighlighting,
    type EditorFeature,
} from "@pkmer/extension-core";
import { blockquote } from "@pkmer/extension-blockquote";
import { bold } from "@pkmer/extension-bold";
import { callout } from "@pkmer/extension-callout";
import { code } from "@pkmer/extension-code";
import { codeBlock } from "@pkmer/extension-code-block";
import { heading } from "@pkmer/extension-heading";
import { highlight } from "@pkmer/extension-highlight";
import { horizontalRule } from "@pkmer/extension-horizontal-rule";
import { iframe } from "@pkmer/extension-iframe";
import { image } from "@pkmer/extension-image";
import { italic } from "@pkmer/extension-italic";
import { link } from "@pkmer/extension-link";
import { list } from "@pkmer/extension-list";
import { math } from "@pkmer/extension-math";
import { strike } from "@pkmer/extension-strike";
import { table } from "@pkmer/extension-table";
import { tag } from "@pkmer/extension-tag";
import { task } from "@pkmer/extension-task";
import { underline } from "@pkmer/extension-underline";

/** 全部 Markdown 语法功能（不含工具栏、菜单等界面外壳） */
export function markdownFeatures(): EditorFeature[] {
    return [
        heading(),
        bold(),
        italic(),
        underline(),
        highlight(),
        strike(),
        code(),
        codeBlock(),
        list(),
        task(),
        blockquote(),
        horizontalRule(),
        link(),
        tag(),
        table(),
        callout(),
        math(),
        image(),
        iframe(),
    ];
}

/** 用外壳同样的装配方式挂一个裸 CodeMirror 视图 */
export function mountFeatureView(doc: string, features: readonly EditorFeature[], extra: Extension[] = []) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const view = new EditorView({
        state: EditorState.create({
            doc,
            extensions: [
                indentSettings(),
                assembleFeatures(features),
                pkmerSyntaxHighlighting,
                pkmerCmTheme,
                createLivePreviewExtension(),
                codeIndentKeymap,
                ...extra,
            ],
        }),
        parent: host,
    });
    return { view, host };
}

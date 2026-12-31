import type { EditorFeature } from "@pkmer/extension-core";
import { heading } from "@pkmer/extension-heading";
import { bold } from "@pkmer/extension-bold";
import { italic } from "@pkmer/extension-italic";
import { underline } from "@pkmer/extension-underline";
import { highlight } from "@pkmer/extension-highlight";
import { strike } from "@pkmer/extension-strike";
import { code } from "@pkmer/extension-code";
import { codeBlock } from "@pkmer/extension-code-block";
import { list } from "@pkmer/extension-list";
import { task } from "@pkmer/extension-task";
import { blockquote } from "@pkmer/extension-blockquote";
import { horizontalRule } from "@pkmer/extension-horizontal-rule";
import { link } from "@pkmer/extension-link";
import { tag } from "@pkmer/extension-tag";
import { table } from "@pkmer/extension-table";
import { callout } from "@pkmer/extension-callout";
import { math } from "@pkmer/extension-math";
import { image } from "@pkmer/extension-image";
import { iframe } from "@pkmer/extension-iframe";
import { toolbar } from "@pkmer/extension-toolbar";

/** 每个编辑器使用独立的扩展实例；在 React 中用 useMemo 保持引用稳定。 */
export function createDefaultExtensions(): EditorFeature[] {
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
        toolbar(),
    ];
}

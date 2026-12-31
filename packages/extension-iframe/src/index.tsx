import "./styles.css";
import { Decoration } from "@codemirror/view";
import {
    blockMatchers,
    defineFeature,
    selectionOnLines,
    type BlockMatcher,
    type EditorFeature,
} from "@pkmer/extension-core";
import { IframeLiveWidget, parseIframeTag } from "./iframe-widget";

export { IframeLiveWidget, parseIframeTag } from "./iframe-widget";
export type { ParsedIframeAttrs } from "./iframe-widget";

/** 独立成行的 `<iframe>`：只读态始终渲染；编辑态光标未进入该行源码时渲染为嵌入块 */
const matchIframe: BlockMatcher = ({ state, lineNo, line, trimmed, readOnly }) => {
    if (!(/^<iframe\b/i.test(trimmed) && (readOnly || !selectionOnLines(state, lineNo, lineNo)))) return null;
    const parsed = parseIframeTag(trimmed);
    if (!parsed) return null;
    return {
        endLine: lineNo,
        decoration: Decoration.replace({
            widget: new IframeLiveWidget(parsed, trimmed, line.from, line.to, readOnly),
            block: true,
        }),
    };
};

/**
 * 内嵌网页：独立一行的 `<iframe>` 标签所见即所得。
 */
export function iframe(): EditorFeature {
    return defineFeature("iframe", {
        extension: [blockMatchers.of([matchIframe])],
    });
}

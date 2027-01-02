import { CmMarkdownEditor } from "./cm/cm-editor";

export { CmMarkdownEditor };
export { CmMarkdownEditor as PkmerEditor };
export default CmMarkdownEditor;

export * from "./types";
export * from "./cm/feature/feature";
export * from "./cm/feature/live-preview-facets";
export * from "./cm/feature/ui-facets";
export * from "./cm/feature/format-state";
export * from "./cm/feature/inline-mark";
export * from "./cm/feature/assemble";
export * from "./cm/types";
export * from "./cm/context-menu-registry";

export {
    createMarkdownLanguageExtension,
    languageForState,
    pkmerHighlightStyle,
    pkmerSyntaxHighlighting,
    pkmerCmTheme,
} from "./cm/markdown-syntax";
export type { CodeLanguageLoader, MarkdownLanguageOptions } from "./cm/markdown-syntax";
export { createLivePreviewExtension } from "./cm/live-preview";
export type { LivePreviewCallbacks } from "./cm/live-preview";
export { createInlinePairGuardKeymap } from "./cm/inline-pair-guard";
export {
    codeIndentKeymap,
    continueLineOnEnter,
    DEFAULT_TAB_SIZE,
    indentCodeLines,
    indentSelectedLines,
    indentSettings,
    insertBlockSnippet,
    newlineHandlers,
    parseBlockPrefix,
    runNewlineHandlers,
    runRedo,
    runUndo,
    shiftBlockLevel,
    toggleInlineWrap,
    unwrapLinePrefixOnBackspace,
    verbatimBlockAt,
} from "./cm/formatting-commands";
export type { BlockPrefix, NewlineHandler } from "./cm/formatting-commands";
export { positionOverlay, selectedTextBounds, useOverlayPosition } from "./cm/overlay-position";

// 历史内容（ProseMirror JSON 等）的归一化属于宿主：宿主通过 configureEditorHost 注入 toMarkdown / fromMarkdown。
export { configureEditorHost, getEditorHost } from "./host/editor-host";
export type { EditorHostAdapter, ImagePreviewItem, ImagePreviewRequest } from "./host/editor-host";
export { extractMarkdownMetadata, countMarkdownWords, toggleMarkdownTaskAtIndex } from "./utils/markdown-metadata";
export type { MarkdownMetadata } from "./utils/markdown-metadata";
export { TAG_PATTERN, TAG_TRIGGER_REGEX } from "./constants/tag";
export { cn } from "./lib/cn";
export { isEnglishLocale, getEditorTranslations } from "./utils/editor-i18n";

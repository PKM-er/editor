import { defineFeature, type EditorFeature } from "@pkmer/extension-core";
import { createCmAiAutocompleteExtension, type CmAiAutocompleteOptions } from "./ai-ghost-text";

export { createCmAiAutocompleteExtension } from "./ai-ghost-text";
export type { CmAiAutocompleteOptions } from "./ai-ghost-text";
export type * from "./types";

/**
 * AI 续写（ghost text）：停顿一段时间后请求建议，以灰色斜体显示在光标后，Tab 接受。
 * 未配置 `requestSuggestion` 时不启用。
 */
export function aiAutocomplete(options: CmAiAutocompleteOptions = {}): EditorFeature {
    return defineFeature("ai-autocomplete", {
        extension: createCmAiAutocompleteExtension({ current: options.requestSuggestion ? options : undefined }),
    });
}

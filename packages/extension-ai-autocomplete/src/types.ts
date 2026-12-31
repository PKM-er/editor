/**
 * 零 ProseMirror 依赖的 AI 自动补全类型定义（供 CM6 Ghost Text 与业务 Hook `use-ai-autocomplete.ts` 共用）。
 */

export interface AiAutocompleteHeadingContext {
    level: number;
    title: string;
}

export interface AiAutocompleteEditorContext {
    title?: string;
    currentBlock: string;
    bodyBeforeCursor: string;
    headings?: AiAutocompleteHeadingContext[];
}

export interface AiAutocompleteExternalContext {
    id?: string;
    title?: string;
    content: string;
    type?: string;
}

export interface AiAutocompleteResolvedContext {
    editorContext: AiAutocompleteEditorContext;
    insertedText: string;
    externalContext?: AiAutocompleteExternalContext[];
}

export interface AiAutocompleteSuggestion {
    text: string;
    format?: "markdown" | "plain";
}

export type AiAutocompleteSuggestionResult = string | AiAutocompleteSuggestion;

export interface AiAutocompleteContextConfig {
    maxBeforeChars?: number;
    includeHeadings?: boolean;
}

export interface CreateAiAutocompleteRuntimeOptions {
    requestSuggestion?: (
        context: AiAutocompleteResolvedContext,
        signal?: AbortSignal,
    ) => Promise<AiAutocompleteSuggestionResult>;
    triggerDelaySeconds?: number;
    postAcceptDelayMs?: number;
    contextConfig?: AiAutocompleteContextConfig;
    onError?: (error: unknown) => void;
    getExternalContext?: (ctx: {
        insertedText: string;
    }) => AiAutocompleteExternalContext[] | Promise<AiAutocompleteExternalContext[]>;
}

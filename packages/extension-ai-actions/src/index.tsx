import "./styles.css";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { ChevronDown, FileText, Languages, Loader2, PenLine, Sparkles, Wand2 } from "lucide-react";
import {
    atCommands,
    bubbleItems,
    defineFeature,
    isEnglishLocale,
    shellSlots,
    type AtCommandContext,
    type BubbleItemContext,
    type EditorFeature,
} from "@pkmer/extension-core";
import { applyAiResult } from "./ai-result";

export { applyAiResult } from "./ai-result";

export type AIActionType = "polish" | "expand" | "translate" | "summarize" | "continue" | "chat";

export interface AIActionOptions {
    targetLang?: string;
}

/** AI 动作回调：返回要写入的文本；返回空值表示不写入 */
export type AIActionHandler = (
    action: AIActionType,
    text: string,
    options?: AIActionOptions,
) => Promise<string | null | undefined>;

export interface AiActionsOptions {
    onAction: AIActionHandler;
}

/* -------------------------------------------------------------------------- */
/* 每个编辑器一份的 UI 状态：请求中、结果过期提示                               */
/* -------------------------------------------------------------------------- */

interface AiUiState {
    loading: boolean;
    stale: boolean;
    listeners: Set<() => void>;
}

const stores = new WeakMap<EditorView, AiUiState>();

function storeFor(view: EditorView): AiUiState {
    let store = stores.get(view);
    if (!store) {
        store = { loading: false, stale: false, listeners: new Set() };
        stores.set(view, store);
    }
    return store;
}

function update(view: EditorView, patch: Partial<AiUiState>): void {
    const store = storeFor(view);
    if ("loading" in patch) store.loading = patch.loading!;
    if ("stale" in patch) store.stale = patch.stale!;
    store.listeners.forEach((listener) => listener());
}

function useAiUiState(view: EditorView): Readonly<Pick<AiUiState, "loading" | "stale">> {
    const store = storeFor(view);
    useSyncExternalStore(
        (listener) => {
            store.listeners.add(listener);
            return () => {
                store.listeners.delete(listener);
            };
        },
        () => store,
        () => store,
    );
    return store;
}

/* -------------------------------------------------------------------------- */
/* 执行动作                                                                    */
/* -------------------------------------------------------------------------- */

interface AiRunner {
    /** 光标处的 `@` 动作：吃掉触发词，把结果写在光标位置 */
    runAt: (ctx: AtCommandContext, action: AIActionType) => Promise<void>;
    /** 选区动作：把结果替换选区或插在下方 */
    runOnSelection: (
        view: EditorView,
        snapshot: EditorState,
        selectedText: string,
        action: AIActionType,
        insertBelow: boolean,
        options?: AIActionOptions,
    ) => Promise<void>;
}

function createRunner(onAction: AIActionHandler): AiRunner {
    const request = async (
        view: EditorView,
        action: AIActionType,
        text: string,
        apply: (result: string) => boolean,
        options?: AIActionOptions,
    ) => {
        const store = storeFor(view);
        if (store.loading) return;
        update(view, { loading: true, stale: false });
        try {
            const result = await onAction(action, text, options);
            if (result?.trim() && view.dom.isConnected) {
                update(view, { stale: !apply(result) });
            }
        } catch (err) {
            console.error("AI action failed:", err);
        } finally {
            update(view, { loading: false });
        }
    };

    return {
        runAt: async ({ view, trigger, replaceTrigger }, action) => {
            // 先删掉 `@xxx` 触发词，再带上光标前的正文作为上下文
            const contextText = view.state.doc.sliceString(Math.max(0, trigger.from - 500), trigger.from);
            replaceTrigger("");
            const snapshot = view.state;
            await request(view, action, contextText, (result) => applyAiResult(view, snapshot, result), {
                targetLang: action === "translate" ? "en" : undefined,
            });
        },
        runOnSelection: (view, snapshot, selectedText, action, insertBelow, options) =>
            // AI 等待期间用户可能继续输入或切换选区，旧位置不能用于新文档
            request(
                view,
                action,
                selectedText,
                (result) =>
                    applyAiResult(view, snapshot, result, action === "expand" || action === "continue" || insertBelow),
                options,
            ),
    };
}

/* -------------------------------------------------------------------------- */
/* 界面                                                                        */
/* -------------------------------------------------------------------------- */

const AI_PANEL_ID = "ai";

/** 正文或选区已变化、AI 结果没有写入时的提示，5 秒后消失 */
const StaleNotice: React.FC<{ view: EditorView }> = ({ view }) => {
    const { stale } = useAiUiState(view);
    const isEn = isEnglishLocale();

    useEffect(() => {
        if (!stale) return;
        const timer = window.setTimeout(() => update(view, { stale: false }), 5000);
        return () => window.clearTimeout(timer);
    }, [view, stale]);

    if (!stale) return null;
    return (
        <span role="status" className="text-xs text-muted-foreground">
            {isEn ? "Text or selection changed. AI result was not applied." : "正文或选区已变化，未写入 AI 结果。"}
        </span>
    );
};

const AiBubbleButton: React.FC<BubbleItemContext> = ({ view, isEn, openId, setOpenId }) => {
    const { loading } = useAiUiState(view);
    const open = openId === AI_PANEL_ID;
    return (
        <button
            type="button"
            title={isEn ? "AI Assistant" : "AI 助手"}
            onClick={() => setOpenId(open ? null : AI_PANEL_ID)}
            className={`flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors ${
                open ? "bg-brand/15 text-brand" : "text-brand hover:bg-brand/10"
            }`}
        >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>AI</span>
        </button>
    );
};

type InsertMode = "insert-below" | "replace";

const AiBubblePanel: React.FC<BubbleItemContext & { runner: AiRunner }> = ({ view, text, setOpenId, runner }) => {
    const isEn = isEnglishLocale();
    const [insertMode, setInsertMode] = useState<InsertMode>("insert-below");
    const [translateOpen, setTranslateOpen] = useState(false);

    const run = (action: AIActionType, options?: AIActionOptions) => {
        setOpenId(null);
        void runner.runOnSelection(view, view.state, text, action, insertMode === "insert-below", options);
    };

    const actions = [
        { id: "polish" as const, label: isEn ? "Polish" : "润色", icon: Wand2 },
        { id: "expand" as const, label: isEn ? "Expand" : "扩展", icon: FileText },
        { id: "summarize" as const, label: isEn ? "Summarize" : "总结", icon: Sparkles },
        { id: "continue" as const, label: isEn ? "Continue" : "续写", icon: PenLine },
    ];
    const languages = [
        { lang: "en", label: isEn ? "English" : "英文" },
        { lang: "zh", label: isEn ? "Chinese" : "中文" },
        { lang: "ja", label: isEn ? "Japanese" : "日文" },
        { lang: "ko", label: isEn ? "Korean" : "韩文" },
    ];
    const modeButton = (mode: InsertMode, label: string) => (
        <button
            type="button"
            className={`flex-1 rounded px-1.5 py-1 transition-colors ${
                insertMode === mode
                    ? "bg-background text-foreground shadow-sm font-medium"
                    : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setInsertMode(mode)}
        >
            {label}
        </button>
    );

    return (
        <div className="flex w-48 flex-col rounded-lg border border-border bg-background p-1 shadow-xl">
            <div className="mb-1 flex items-center gap-1 rounded-md bg-muted/60 p-0.5 text-xs">
                {modeButton("insert-below", isEn ? "Insert below" : "下方插入")}
                {modeButton("replace", isEn ? "Replace" : "替换原文")}
            </div>

            {actions.map((act) => {
                const Icon = act.icon;
                return (
                    <button
                        key={act.id}
                        type="button"
                        onClick={() => run(act.id)}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent transition-colors"
                    >
                        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{act.label}</span>
                    </button>
                );
            })}

            <button
                type="button"
                onClick={() => setTranslateOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent transition-colors"
            >
                <span className="flex items-center gap-2">
                    <Languages className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>{isEn ? "Translate" : "翻译"}</span>
                </span>
                <ChevronDown
                    className={`h-3 w-3 text-muted-foreground transition-transform ${translateOpen ? "rotate-180" : ""}`}
                />
            </button>

            {translateOpen && (
                <div className="pl-5 py-0.5 space-y-0.5">
                    {languages.map((item) => (
                        <button
                            key={item.lang}
                            type="button"
                            onClick={() => run("translate", { targetLang: item.lang })}
                            className="flex w-full items-center rounded px-2 py-1 text-xs hover:bg-accent transition-colors"
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

const AT_ITEMS = [
    {
        id: "ai-continue",
        action: "continue" as const,
        zh: "AI 续写",
        en: "AI Continue",
        keywords: "ai continue 续写",
        icon: PenLine,
    },
    {
        id: "ai-polish",
        action: "polish" as const,
        zh: "AI 润色",
        en: "AI Polish",
        keywords: "ai polish 润色",
        icon: Wand2,
    },
    {
        id: "ai-expand",
        action: "expand" as const,
        zh: "AI 扩展",
        en: "AI Expand",
        keywords: "ai expand 扩展",
        icon: FileText,
    },
    {
        id: "ai-summarize",
        action: "summarize" as const,
        zh: "AI 总结",
        en: "AI Summarize",
        keywords: "ai summarize 总结",
        icon: Sparkles,
    },
    {
        id: "ai-translate",
        action: "translate" as const,
        zh: "AI 翻译为英文",
        en: "AI Translate (EN)",
        keywords: "ai translate 翻译",
        icon: Languages,
    },
];

/**
 * AI 动作：`@` 菜单里对光标前正文做续写 / 润色 / 扩展 / 总结 / 翻译，
 * 选区气泡里对选中文字做同样的事（可切换「下方插入 / 替换原文」）。
 * 处理由宿主通过 `onAction` 提供；等待期间正文或选区变化时结果不会写入，并给出提示。
 */
export function aiActions(options: AiActionsOptions): EditorFeature {
    const runner = createRunner(options.onAction);

    return defineFeature("ai-actions", {
        extension: [
            atCommands.of(
                AT_ITEMS.map((item, index) => ({
                    id: item.id,
                    order: 20 + index,
                    label: { zh: item.zh, en: item.en },
                    keywords: item.keywords,
                    icon: <item.icon className="h-4 w-4 text-brand" />,
                    run: (ctx: AtCommandContext) => void runner.runAt(ctx, item.action),
                })),
            ),
            bubbleItems.of([
                {
                    id: "ai",
                    order: 70,
                    render: (ctx: BubbleItemContext) => <AiBubbleButton {...ctx} />,
                    renderPanel: (ctx: BubbleItemContext) =>
                        ctx.openId === AI_PANEL_ID ? <AiBubblePanel {...ctx} runner={runner} /> : null,
                },
            ]),
            shellSlots.of([
                {
                    id: "ai-stale-notice",
                    render: ({ view }) => <StaleNotice view={view} />,
                },
            ]),
        ],
    });
}

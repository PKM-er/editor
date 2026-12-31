/**
 * 编辑器与宿主之间的集成点。
 *
 * 编辑器不依赖任何宿主应用的数据格式、存储键或全局事件；凡是“只有宿主知道怎么做”的事
 * （历史内容归一化、内容序列化、图片预览、当前语言），都由宿主在启动时通过
 * configureEditorHost() 注入。未注入时使用下方与框架无关的默认行为。
 */
export interface ImagePreviewItem {
    src: string;
    alt?: string;
    title?: string;
}

export interface ImagePreviewRequest {
    images: ImagePreviewItem[];
    currentIndex: number;
}

export interface EditorHostAdapter {
    /** 把宿主存储的任意内容（Markdown 字符串、历史 JSON 等）归一化为 Markdown。 */
    toMarkdown: (value: unknown) => string;
    /** `getJSON()` 的返回值：把当前 Markdown 序列化为宿主的存储结构。 */
    fromMarkdown: (markdown: string) => unknown;
    /** 用户请求预览图片（例如双击图片）时调用，宿主负责打开灯箱等界面。 */
    previewImage: (request: ImagePreviewRequest) => void;
    /**
     * 返回宿主当前语言（如 "zh-CN" / "en"）；返回空值时编辑器回退到
     * `<html lang>` 与 `navigator.language`。
     */
    resolveLocale: () => string | null | undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 默认只认 Markdown 字符串与 Markdown 快照；历史 ProseMirror JSON 的转换属于宿主。 */
function defaultToMarkdown(value: unknown): string {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (isPlainObject(value) && value.format === "markdown" && typeof value.markdown === "string") {
        return value.markdown;
    }
    return "";
}

function defaultFromMarkdown(markdown: string): unknown {
    return { format: "markdown", version: 1, markdown: markdown ?? "" };
}

function defaultResolveLocale(): string | null {
    if (typeof document !== "undefined" && document.documentElement?.lang) {
        return document.documentElement.lang;
    }
    if (typeof navigator !== "undefined" && navigator.language) {
        return navigator.language;
    }
    return null;
}

const defaultHost: EditorHostAdapter = {
    toMarkdown: defaultToMarkdown,
    fromMarkdown: defaultFromMarkdown,
    previewImage: () => {},
    resolveLocale: defaultResolveLocale,
};

let currentHost: EditorHostAdapter = defaultHost;

/**
 * 注入（或覆盖）宿主能力，可多次调用、后者合并覆盖前者。
 * 返回撤销函数，恢复到调用前的状态（测试或热更新时使用）。
 */
export function configureEditorHost(adapter: Partial<EditorHostAdapter>): () => void {
    const previous = currentHost;
    currentHost = { ...previous, ...adapter };
    return () => {
        currentHost = previous;
    };
}

export function getEditorHost(): EditorHostAdapter {
    return currentHost;
}

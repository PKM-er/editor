import type { CSSProperties } from "react";
import type { Extension } from "@codemirror/state";

export interface PkmerMetadata {
    tags: string[];
    bookmarks: any[];
    images: any[];
    tasks: number;
}

export enum ToastType {
    Error = "error",
    Info = "info",
}

export interface PkmerEditorProps {
    // 编辑器唯一 id
    id?: string;
    // 编辑器默认值：优先为纯 Markdown 字符串；历史 JSON 由宿主注入的 toMarkdown（见 configureEditorHost）归一化
    defaultValue: string | JSON | object;
    // 编辑器受控值
    value?: string | JSON | object;
    // 是否只读（CM6 保留实例，允许原地切换编辑状态）
    readonly: boolean;
    // 编辑器容器样式
    className?: string;
    // 编辑器内容区样式
    editorClassName?: string;
    // 编辑器占位符
    editorPlaceholder?: string;
    onBlur?: () => void;
    onFocus?: () => void;
    onInit?: () => void;
    onChange?: () => void;
    onDestroy?: () => void;
    // 粘贴上传、语音等功能失败时的轻提示
    onShowToast?: (message: string, code: ToastType) => void;
    customShortcuts?: { [key: string]: () => void | boolean };
    style?: CSSProperties;
    // 只读态下允许双击正文直接通过 CM6 Compartment 热切换为可编辑态
    allowDoubleClickToEdit?: boolean;
    // 只读态切换回调（配合 allowDoubleClickToEdit 让外层卡片同步展示工具栏/保存条）
    onReadonlyChange?: (readonly: boolean) => void;
    /**
     * Tab 每级缩进的空格数，默认 4。列表 / 引用的 Tab 与 Shift-Tab、代码块缩进、回车自动缩进、
     * `Mod-]` / `Mod-[` 与工具栏缩进按钮都跟随这个值；运行时修改原地生效，不重建编辑器。
     */
    tabSize?: number;
    /**
     * 要安装的功能：`bold()`、`table()`、`toolbar()` 等工厂的返回值，也可以混入任意 CodeMirror 扩展。
     * 数组引用变化时会原地重配；传入回调等易变选项时请用 useMemo 稳定数组引用。
     */
    extensions?: readonly Extension[];
}

export interface PkmerEditorRef {
    getId: () => string;
    isFocused: boolean;
    focus: () => void;
    blur: () => void;
    destroy: () => void;
    getMarkdown: () => string;
    getJSON: () => JSON;
    getWordCount: () => number;
    getMetadata: () => PkmerMetadata;
    insertMarkdown: (markdown: string) => void;
    insertMarkdownAtPosition: (markdown: string, clientX: number, clientY: number) => void;
    setMarkdown: (markdown: string) => void;
    setJSON: (json: JSON) => void;
    metadata: PkmerMetadata;
    scrollToAchor: (anchor: string) => void;
    clear: () => void;
    // 流式文本相关方法
    startStreamText: (position?: number) => string;
    appendStreamText: (text: string, streamId?: string) => void;
    typeStreamText: (text: string, streamId?: string) => Promise<void>;
    streamWords: (text: string, streamId?: string) => Promise<void>;
    endStreamText: () => void;
    replaceStreamText: (newText: string) => void;
    getStreamState: () => {
        isStreaming: boolean;
        streamId: string | null;
        startPosition: number | null;
        accumulatedText: string;
    };
    getDom: () => HTMLDivElement | null;
    // 模板相关方法
    getSelectedText: () => string;
    getSelectionRange?: () => { from: number; to: number } | null;
    setCursorPosition: (position: number) => void;
    insertMarkdownWithCursor: (markdown: string, cursorOffset?: number) => void;
    replaceSelectionWithMarkdown: (markdown: string, cursorOffset?: number) => void;
}

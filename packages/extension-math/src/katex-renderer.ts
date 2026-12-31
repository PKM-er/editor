// 与 KaTeX 字体样式一起生成独立的异步入口，普通笔记无需下载。
import katex from "katex";
import "katex/dist/katex.min.css";

export function renderFormula(tex: string, displayMode: boolean) {
    const options = { displayMode, strict: false, trust: false } as const;
    try {
        return { html: katex.renderToString(tex, options), error: null };
    } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        return { html: katex.renderToString(tex, { ...options, throwOnError: false }), error };
    }
}

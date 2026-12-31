import { isEnglishLocale } from "@pkmer/extension-core";

type Renderer = typeof import("./katex-renderer");
let renderer: Renderer | undefined;
let loading: Promise<Renderer> | undefined;

function loadRenderer() {
    return (loading ??= import("./katex-renderer").then(
        (module) => (renderer = module),
        (error) => {
            loading = undefined;
            throw error;
        },
    ));
}

/** 编辑器、悬浮提示和只读卡片共用渲染器。等待模块期间始终以纯文本显示公式。 */
export function paintFormula(
    target: HTMLElement,
    tex: string,
    displayMode: boolean,
    errorBox?: HTMLElement | null,
    mirror?: HTMLElement | null,
) {
    const source = tex.trim();
    const showError = (message: string | null) => {
        if (!errorBox) return;
        errorBox.textContent = message ?? "";
        errorBox.style.display = message ? "block" : "none";
    };
    const fallback = () => {
        const text = source || (isEnglishLocale() ? "Empty formula (click to edit)" : "空公式（点击编辑）");
        target.replaceChildren(document.createTextNode(text));
        if (mirror) mirror.textContent = text;
        showError(null);
    };
    const paint = (module: Renderer) => {
        try {
            const { html, error } = module.renderFormula(source, displayMode);
            target.innerHTML = html;
            if (mirror) mirror.innerHTML = html;
            showError(error);
        } catch {
            fallback();
        }
    };

    if (source && renderer) return paint(renderer);
    fallback();
    if (!source) return;
    // 复用的 CM 节点可能已收到下一次输入，只有当前的文本节点仍在时才替换。
    const placeholder = target.firstChild;
    void loadRenderer().then(
        (module) => {
            if (target.firstChild === placeholder) paint(module);
        },
        () => {
            // 断网时保留可读源码，下一次渲染再重试。
        },
    );
}

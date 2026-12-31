import { EditorView, WidgetType } from "@codemirror/view";
import { isEnglishLocale } from "@pkmer/extension-core";

export interface ParsedIframeAttrs {
    src: string;
    title?: string;
    width?: string;
    height?: string;
}

export function parseIframeTag(raw: string): ParsedIframeAttrs | null {
    const trimmed = raw.trim();
    if (!/^<iframe\b[\s\S]*<\/iframe>$/i.test(trimmed) && !/^<iframe\b[^>]*\/>$/i.test(trimmed)) {
        return null;
    }
    const getAttr = (name: string) => {
        const m = trimmed.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
        return m ? (m[1] ?? m[2] ?? m[3] ?? "") : undefined;
    };
    const src = getAttr("src");
    if (!src || !/^https?:\/\//i.test(src)) return null;
    return {
        src,
        title: getAttr("title"),
        width: getAttr("width"),
        height: getAttr("height"),
    };
}

/**
 * 轻量 Iframe 块级预览 Widget（点击「源码」按钮可进入编辑）。
 */
export class IframeLiveWidget extends WidgetType {
    constructor(
        readonly attrs: ParsedIframeAttrs,
        readonly raw: string,
        readonly from: number,
        readonly to: number,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: IframeLiveWidget): boolean {
        return (
            other.raw === this.raw &&
            other.from === this.from &&
            other.to === this.to &&
            other.readOnly === this.readOnly
        );
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();
        const container = document.createElement("div");
        container.className =
            "pkmer-cm-iframe-block group relative overflow-hidden rounded-lg border border-border bg-muted/20";

        const toolbar = document.createElement("div");
        toolbar.className =
            "flex items-center justify-between border-b border-border/60 bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground";

        const urlLabel = document.createElement("span");
        urlLabel.className = "truncate max-w-[70%] font-mono";
        urlLabel.textContent = this.attrs.src;

        const actions = document.createElement("div");
        actions.className = "flex items-center gap-1.5";

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.textContent = isEn ? "Open" : "打开";
        openBtn.className = "rounded px-1.5 py-0.5 hover:bg-accent hover:text-accent-foreground transition-colors";
        openBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.open(this.attrs.src, "_blank", "noopener,noreferrer");
        });

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = isEn ? "Edit" : "编辑";
        editBtn.className = "rounded px-1.5 py-0.5 hover:bg-accent hover:text-accent-foreground transition-colors";
        editBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            view.dispatch({ selection: { anchor: this.from }, scrollIntoView: true });
            view.focus();
        });

        if (this.readOnly) {
            actions.append(openBtn);
        } else {
            actions.append(openBtn, editBtn);
        }
        toolbar.append(urlLabel, actions);

        const iframe = document.createElement("iframe");
        iframe.src = this.attrs.src;
        iframe.title = this.attrs.title || "Embedded content";
        iframe.loading = "lazy";
        iframe.className = "w-full border-0 bg-background";
        const h = this.attrs.height;
        iframe.style.height = h ? (/^\d+$/.test(h) ? `${h}px` : h) : "320px";
        iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-forms");

        container.append(toolbar, iframe);
        return container;
    }

    ignoreEvent(): boolean {
        return true;
    }
}

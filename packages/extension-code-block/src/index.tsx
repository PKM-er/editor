import "./styles.css";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { LanguageDescription, LanguageSupport, StreamLanguage } from "@codemirror/language";
import { SquareCode } from "lucide-react";
import {
    defineFeature,
    formatStateContributors,
    insertBlockSnippet,
    inlineNodeHandlers,
    isEnglishLocale,
    slashCommands,
    toolbarItems,
    type EditorFeature,
    type InlineNodeContext,
} from "@pkmer/extension-core";

let languages: readonly LanguageDescription[] | undefined;
let plainCode: LanguageSupport | undefined;

// 纯文本笔记无需下载语言目录。首次解析也要把加载任务交给 CodeMirror，避免首个围栏漏掉高亮。
function resolveCodeLanguage(info: string) {
    if (!info || /^(txt|plain|text|plaintext|log|output)$/i.test(info)) return null;
    if (languages) return LanguageDescription.matchLanguageName(languages, info, false);
    return LanguageDescription.of({
        name: info,
        async load() {
            languages = (await import("@codemirror/language-data")).languages;
            const match = LanguageDescription.matchLanguageName(languages, info, false);
            if (match) return match.load();
            return (plainCode ??= new LanguageSupport(
                StreamLanguage.define({
                    token(stream) {
                        stream.skipToEnd();
                        return null;
                    },
                }),
            ));
        },
    });
}

/**
 * 所见即所得代码块顶栏：支持原地直接修改语言名 + 一键复制。
 */
class CodeBlockHeaderWidget extends WidgetType {
    constructor(
        readonly language: string,
        readonly fenceLineFrom: number,
        readonly fenceLineTo: number,
        readonly fencePrefix: string,
        readonly codeFrom: number,
        readonly codeTo: number,
        readonly readOnly: boolean = false,
    ) {
        super();
    }

    eq(other: CodeBlockHeaderWidget): boolean {
        return (
            other.language === this.language &&
            other.fenceLineFrom === this.fenceLineFrom &&
            other.fenceLineTo === this.fenceLineTo &&
            other.codeFrom === this.codeFrom &&
            other.codeTo === this.codeTo &&
            other.readOnly === this.readOnly
        );
    }

    toDOM(view: EditorView): HTMLElement {
        const isEn = isEnglishLocale();
        const bar = document.createElement("div");
        bar.className =
            "flex items-center justify-between text-[11px] font-mono text-muted-foreground select-none px-1";

        let langNode: HTMLElement;
        if (this.readOnly) {
            const langBadge = document.createElement("span");
            langBadge.textContent = this.language || "text";
            langBadge.className = "uppercase tracking-wider opacity-75";
            langNode = langBadge;
        } else {
            const langInput = document.createElement("input");
            langInput.type = "text";
            langInput.value = this.language;
            langInput.placeholder = "plain text";
            langInput.title = isEn ? "Edit code language" : "点击修改代码语言";
            langInput.className =
                "w-28 bg-transparent text-[11px] font-mono uppercase tracking-wider text-muted-foreground outline-none focus:text-foreground placeholder:normal-case placeholder:opacity-50";

            let curFenceFrom = this.fenceLineFrom;
            let curFenceTo = this.fenceLineTo;

            const commitLang = () => {
                const nextLang = langInput.value.trim();
                const nextLineText = `${this.fencePrefix}${nextLang}`;
                if (curFenceFrom < 0 || curFenceTo > view.state.doc.length) return;
                const currentLine = view.state.doc.lineAt(Math.min(curFenceFrom, view.state.doc.length));
                if (currentLine.text === nextLineText) return;
                curFenceFrom = currentLine.from;
                curFenceTo = currentLine.from + nextLineText.length;
                view.dispatch({
                    changes: { from: currentLine.from, to: currentLine.to, insert: nextLineText },
                });
            };

            langInput.addEventListener("change", commitLang);
            langInput.addEventListener("blur", commitLang);
            langInput.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === "Escape") {
                    e.preventDefault();
                    commitLang();
                    const targetPos = Math.min(this.codeFrom, view.state.doc.length);
                    view.dispatch({ selection: { anchor: targetPos } });
                    view.focus();
                }
            });
            langNode = langInput;
        }

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.textContent = isEn ? "Copy" : "复制";
        copyBtn.className =
            "rounded px-1.5 py-0.5 text-[11px] hover:bg-accent hover:text-accent-foreground transition-colors";
        copyBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const code = view.state.doc.sliceString(
                Math.min(this.codeFrom, view.state.doc.length),
                Math.min(this.codeTo, view.state.doc.length),
            );
            navigator.clipboard?.writeText(code).catch(() => {});
            copyBtn.textContent = isEn ? "Copied" : "已复制";
            window.setTimeout(() => {
                copyBtn.textContent = isEn ? "Copy" : "复制";
            }, 1400);
        });

        bar.append(langNode, copyBtn);
        return bar;
    }

    ignoreEvent(): boolean {
        return true;
    }
}

class CodeBlockFooterWidget extends WidgetType {
    eq(): boolean {
        return true;
    }
    toDOM(): HTMLElement {
        const div = document.createElement("span");
        div.className = "inline-block h-1 w-full select-none";
        return div;
    }
}

/**
 * 围栏代码块：顶部围栏呈现"语言输入 + 复制"顶栏，底部围栏收口为圆角底边，代码正文保持源码高亮。
 */
function renderFencedCode({ state, node, readOnly, entries }: InlineNodeContext): false {
    const doc = state.doc;
    const startLine = doc.lineAt(node.from).number;
    const endLine = doc.lineAt(node.to).number;
    const firstLine = doc.line(startLine);
    const fenceM = firstLine.text.trim().match(/^([`~]{3,})\s*(.*)$/);
    const fencePrefix = fenceM?.[1] || "```";
    const lang = (fenceM?.[2] || "").trim();
    const innerFrom = startLine < endLine ? doc.line(startLine + 1).from : node.from;
    const innerTo = endLine > startLine ? doc.line(endLine - 1).to : node.to;

    for (let l = startLine; l <= endLine; l++) {
        const lineObj = doc.line(l);
        const cls = [
            "cm-md-codeblock-line",
            l === startLine ? "cm-md-codeblock-first" : "",
            l === endLine ? "cm-md-codeblock-last" : "",
        ]
            .filter(Boolean)
            .join(" ");
        entries.push({ from: lineObj.from, to: lineObj.from, deco: Decoration.line({ class: cls }) });
    }

    entries.push({
        from: firstLine.from,
        to: firstLine.to,
        deco: Decoration.replace({
            widget: new CodeBlockHeaderWidget(
                lang,
                firstLine.from,
                firstLine.to,
                fencePrefix,
                innerFrom,
                innerTo,
                readOnly,
            ),
        }),
    });

    if (endLine > startLine) {
        const lastLine = doc.line(endLine);
        if (/^\s*[`~]{3,}\s*$/.test(lastLine.text)) {
            entries.push({
                from: lastLine.from,
                to: lastLine.to,
                deco: Decoration.replace({ widget: new CodeBlockFooterWidget() }),
            });
        }
    }
    // 代码正文不做任何行内 Markdown 渲染
    return false;
}

/** 插入代码块；有选区时把原文包进代码块，光标停在语言名之后 */
export function insertCodeBlock(view: EditorView, language = "javascript"): void {
    const { from, to } = view.state.selection.main;
    const selected = view.state.doc.sliceString(from, to);
    const code = `\`\`\`${language}\n${selected}`;
    insertBlockSnippet(view, `${code}\n\`\`\``, { replaceSelection: true, cursorOffset: code.length });
}

/**
 * 代码块：围栏所见即所得（顶栏改语言 / 复制）、按语言名懒加载高亮、工具栏按钮与斜杠菜单。
 * `@codemirror/language-data` 只在第一次遇到非纯文本代码块时才下载。
 */
export function codeBlock(): EditorFeature {
    return defineFeature("code-block", {
        extension: [
            inlineNodeHandlers.of([{ node: "FencedCode", handle: renderFencedCode }]),
            EditorView.theme({
                ".cm-md-codeblock-line": {
                    backgroundColor: "hsl(var(--muted, 38 20% 93%) / 0.65)",
                    fontFamily:
                        "var(--font-monospace-default, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)",
                    fontSize: "0.86em",
                    paddingLeft: "12px !important",
                    paddingRight: "12px !important",
                },
                ".cm-md-codeblock-first": {
                    borderTopLeftRadius: "8px",
                    borderTopRightRadius: "8px",
                    paddingTop: "6px !important",
                },
                ".cm-md-codeblock-last": {
                    borderBottomLeftRadius: "8px",
                    borderBottomRightRadius: "8px",
                    paddingBottom: "6px !important",
                },
            }),
            formatStateContributors.of([
                (view) => {
                    const text = view.state.doc.lineAt(view.state.selection.main.from).text;
                    return { codeBlock: /^\s*[`~]{3,}/.test(text) };
                },
            ]),
            toolbarItems.of([
                {
                    id: "code-block",
                    order: 40,
                    group: 3,
                    render: ({ view, isEn, fmt, buttonClassName }) => (
                        <button
                            type="button"
                            onClick={() => insertCodeBlock(view)}
                            title={isEn ? "Code Block" : "代码块"}
                            className={buttonClassName(Boolean(fmt.codeBlock))}
                        >
                            <SquareCode className="h-3.5 w-3.5" />
                        </button>
                    ),
                },
            ]),
            slashCommands.of([
                {
                    id: "code",
                    order: 25,
                    label: { zh: "代码块", en: "Code Block" },
                    hint: "```",
                    keywords: "code fence 代码",
                    icon: <SquareCode className="h-4 w-4" />,
                    run: (view) => insertCodeBlock(view),
                },
            ]),
        ],
        codeLanguages: resolveCodeLanguage,
    });
}

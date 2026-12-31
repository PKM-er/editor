import "./styles.css";
import React, { useState } from "react";
import { EditorState, StateField } from "@codemirror/state";
import { Decoration, EditorView, showTooltip, tooltips, type Tooltip } from "@codemirror/view";
import { Link as LinkIcon } from "lucide-react";
import {
    bubbleItems,
    computeActiveFormatState,
    defineFeature,
    formatStateContributors,
    getEditorTranslations,
    inlineNodeHandlers,
    isEnglishLocale,
    snapNodes,
    type ActiveFormatState,
    type BubbleItemContext,
    type EditorFeature,
    type InlineNodeContext,
    type InlineNodeBounds,
} from "@pkmer/extension-core";
import type { SyntaxNode } from "@lezer/common";

/** 行内完整链接 `[文字](url "title")` */
const INLINE_LINK_RE = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/;
/** 行内的链接（不含图片 `![alt](src)`），文字可为空 */
const LINE_LINK_RE = /(?<!!)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

const BUBBLE_BUTTON = "flex h-7 w-7 items-center justify-center rounded transition-colors";

interface ActiveMarkdownLink {
    from: number;
    to: number;
    label: string;
    href: string;
}

/**
 * Markdown 链接 `[text](url)`：始终只显示可点击文字，URL 交由悬浮编辑气泡处理。
 */
function renderLink({ state, node, entries }: InlineNodeContext): void {
    const raw = state.doc.sliceString(node.from, node.to);
    const m = raw.match(INLINE_LINK_RE);
    if (!m) return;
    const labelLen = m[1].length;
    const href = m[2];
    entries.push({ from: node.from, to: node.from + 1, deco: Decoration.replace({}) });
    entries.push({
        from: node.from + 1,
        to: node.from + 1 + labelLen,
        deco: Decoration.mark({
            attributes: {
                "data-href": href,
                title: href,
                style: "cursor:pointer",
            },
        }),
    });
    entries.push({ from: node.from + 1 + labelLen, to: node.to, deco: Decoration.replace({}) });
}

/** 链接的内容区间是中间的文字，`(url)` 整体被隐藏，需要单独计算 */
function linkInnerBounds(state: EditorState, node: SyntaxNode): InlineNodeBounds | null {
    const raw = state.doc.sliceString(node.from, node.to);
    const m = raw.match(INLINE_LINK_RE);
    if (!m) return null;
    return { innerFrom: node.from + 1, innerTo: node.from + 1 + m[1].length };
}

/** 光标所在行里与选区重叠的链接，用于格式激活态与气泡菜单的链接表单 */
function findLinkInRange(
    state: EditorState,
    from: number,
    to: number,
): NonNullable<ActiveFormatState["currentLink"]> | null {
    const line = state.doc.lineAt(from);
    let currentLink: NonNullable<ActiveFormatState["currentLink"]> | null = null;
    for (const m of line.text.matchAll(LINE_LINK_RE)) {
        const lFrom = line.from + (m.index ?? 0);
        const lTo = lFrom + m[0].length;
        if (from <= lTo && to >= lFrom) {
            currentLink = { title: m[1], href: m[2], from: lFrom, to: lTo };
            break;
        }
    }
    return currentLink;
}

/**
 * 给选区加链接 / 修改所在链接；不传 `href` 时移除链接保留文字。
 */
export function applyOrRemoveLink(view: EditorView, href?: string, title?: string): void {
    const active = computeActiveFormatState(view).currentLink;
    if (!href) {
        // 移除链接保留文字
        if (active) {
            view.dispatch({
                changes: { from: active.from, to: active.to, insert: active.title },
                selection: { anchor: active.from, head: active.from + active.title.length },
            });
        }
        view.focus();
        return;
    }

    const { from, to } = view.state.selection.main;
    if (active) {
        const label = title?.trim() || active.title || href;
        const md = `[${label}](${href})`;
        view.dispatch({
            changes: { from: active.from, to: active.to, insert: md },
            selection: { anchor: active.from + md.length },
        });
    } else {
        const selected = view.state.doc.sliceString(from, to);
        const label = title?.trim() || selected || href;
        const md = `[${label}](${href})`;
        view.dispatch({
            changes: { from, to, insert: md },
            selection: { anchor: from + md.length },
        });
    }
    view.focus();
}

function findActiveLinkAtSelection(state: EditorState): ActiveMarkdownLink | null {
    const sel = state.selection.main;
    if (!sel.empty) return null;
    const line = state.doc.lineAt(sel.head);
    if (!line.text.includes("](")) return null;

    const linkRe = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    for (const m of line.text.matchAll(linkRe)) {
        const from = line.from + (m.index ?? 0);
        const to = from + m[0].length;
        // 光标落在链接文字区间内时激活浮条
        if (sel.head >= from + 1 && sel.head <= from + 1 + m[1].length) {
            return { from, to, label: m[1], href: m[2] };
        }
    }
    return null;
}

function buildLinkTooltip(state: EditorState): Tooltip | null {
    const active = findActiveLinkAtSelection(state);
    if (!active) return null;

    return {
        pos: active.from,
        end: active.to,
        above: true,
        strictSide: false,
        create(view) {
            const isEn = isEnglishLocale();
            let current = active;

            const dom = document.createElement("div");
            dom.className = "pkmer-cm-link-tooltip";

            const input = document.createElement("input");
            input.type = "url";
            input.value = current.href;
            input.placeholder = "https://...";
            input.className = "pkmer-cm-link-tooltip-input";

            const applyUrl = () => {
                const nextUrl = input.value.trim();
                if (!nextUrl || nextUrl === current.href) return;
                const live = findActiveLinkAtSelection(view.state) || current;
                const replacement = `[${live.label}](${nextUrl})`;
                view.dispatch({
                    changes: { from: live.from, to: live.to, insert: replacement },
                });
                current = { ...live, href: nextUrl, to: live.from + replacement.length };
            };

            input.addEventListener("keydown", (e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                    e.preventDefault();
                    applyUrl();
                    view.focus();
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    view.focus();
                }
            });
            input.addEventListener("blur", applyUrl);

            const openBtn = document.createElement("button");
            openBtn.type = "button";
            openBtn.textContent = isEn ? "Open" : "打开";
            openBtn.className = "pkmer-cm-link-tooltip-btn";
            openBtn.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.open(input.value.trim() || current.href, "_blank", "noopener,noreferrer");
            });

            const unlinkBtn = document.createElement("button");
            unlinkBtn.type = "button";
            unlinkBtn.textContent = isEn ? "Unlink" : "移除";
            unlinkBtn.className = "pkmer-cm-link-tooltip-btn pkmer-cm-link-tooltip-btn-danger";
            unlinkBtn.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const live = findActiveLinkAtSelection(view.state) || current;
                view.dispatch({
                    changes: { from: live.from, to: live.to, insert: live.label },
                    selection: { anchor: live.from + live.label.length },
                });
                view.focus();
            });

            dom.append(input, openBtn, unlinkBtn);
            return {
                dom,
                update(update) {
                    const next = findActiveLinkAtSelection(update.state);
                    if (next && document.activeElement !== input) {
                        current = next;
                        input.value = next.href;
                    }
                },
            };
        },
    };
}

/**
 * 链接悬浮编辑气泡：光标移入 `[文字](url)` 时在正上方浮出轻巧编辑条，
 * 可原地改 URL / 打开链接 / 取消链接，全程不炸开冗长 URL。
 */
function createLinkHoverEditorExtension() {
    const linkTooltipField = StateField.define<Tooltip | null>({
        create(state) {
            return buildLinkTooltip(state);
        },
        update(prev, tr) {
            if (!tr.docChanged && !tr.selection) return prev;
            const next = buildLinkTooltip(tr.state);
            if (!next) return null;
            if (prev && prev.pos === next.pos && prev.end === next.end) return prev;
            return next;
        },
        provide: (field) => showTooltip.from(field),
    });

    return [tooltips({ position: "fixed" }), linkTooltipField];
}

/** 气泡菜单里的链接表单：显示文字 + URL */
const LinkForm: React.FC<BubbleItemContext> = ({ view, isEn, text, fmt, setOpenId }) => {
    const translations = getEditorTranslations();
    const current = fmt.currentLink;
    const [linkTitle, setLinkTitle] = useState(current?.title || text);
    const [linkHref, setLinkHref] = useState(current?.href || "");

    return (
        <form
            className="flex w-64 flex-col gap-2 rounded-lg border border-border bg-background p-3 shadow-xl"
            onSubmit={(e) => {
                e.preventDefault();
                applyOrRemoveLink(view, linkHref.trim() || undefined, linkTitle.trim());
                setOpenId(null);
            }}
        >
            <input
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder={isEn ? "Text to display" : "显示文字"}
                className="h-8 rounded border border-border bg-muted/40 px-2 text-xs outline-none focus:border-brand"
            />
            <input
                value={linkHref}
                onChange={(e) => setLinkHref(e.target.value)}
                placeholder={translations.ui["paste-link"]}
                className="h-8 rounded border border-border bg-muted/40 px-2 text-xs outline-none focus:border-brand"
            />
            <div className="flex gap-1.5">
                {Boolean(fmt.link) && (
                    <button
                        type="button"
                        onClick={() => {
                            applyOrRemoveLink(view);
                            setOpenId(null);
                        }}
                        className="flex-1 rounded border border-border py-1 text-xs text-destructive hover:bg-accent"
                    >
                        {translations.ui["remove-link"]}
                    </button>
                )}
                <button
                    type="submit"
                    className="flex-1 rounded bg-primary py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                >
                    {isEn ? "Save" : "保存"}
                </button>
            </div>
        </form>
    );
};

/**
 * 链接：`[文字](url)` 只显示可点击文字，Ctrl / ⌘ 点击（只读态直接点击）打开；
 * 光标进入时上方浮出 URL 编辑条；选区气泡里有链接表单。
 */
export function link(): EditorFeature {
    return defineFeature("link", {
        extension: [
            inlineNodeHandlers.of([{ node: "Link", handle: renderLink }]),
            snapNodes.of([{ node: "Link", pairGuard: false, innerBounds: linkInnerBounds }]),
            EditorView.domEventHandlers({
                mousedown(event, view) {
                    const target = event.target as HTMLElement | null;
                    const linkEl = target?.closest?.("[data-href]") as HTMLElement | null;
                    if (!linkEl) return false;
                    const href = linkEl.getAttribute("data-href");
                    if (href && (!view.state.facet(EditorView.editable) || event.ctrlKey || event.metaKey)) {
                        event.preventDefault();
                        window.open(href, "_blank", "noopener,noreferrer");
                        return true;
                    }
                    return false;
                },
            }),
            createLinkHoverEditorExtension(),
            formatStateContributors.of([
                (view) => {
                    const { from, to } = view.state.selection.main;
                    const currentLink = findLinkInRange(view.state, from, to);
                    return { link: currentLink !== null, currentLink };
                },
            ]),
            bubbleItems.of([
                {
                    id: "link",
                    order: 60,
                    render: ({ fmt, isEn, setOpenId, openId }: BubbleItemContext) => (
                        <>
                            <button
                                type="button"
                                title={isEn ? "Link" : "链接"}
                                onClick={() => setOpenId(openId === "link" ? null : "link")}
                                className={`${BUBBLE_BUTTON} ${
                                    Boolean(fmt.link) || openId === "link"
                                        ? "bg-brand/15 text-brand"
                                        : "text-foreground/80 hover:bg-accent hover:text-accent-foreground"
                                }`}
                            >
                                <LinkIcon className="h-3.5 w-3.5" />
                            </button>
                            <div className="mx-0.5 h-4 w-px bg-border" />
                        </>
                    ),
                    renderPanel: (ctx: BubbleItemContext) => (ctx.openId === "link" ? <LinkForm {...ctx} /> : null),
                },
            ]),
        ],
    });
}

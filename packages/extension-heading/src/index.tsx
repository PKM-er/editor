import "./styles.css";
import { Decoration, EditorView, keymap } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { ChevronDown, Heading, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6 } from "lucide-react";
import {
    defineFeature,
    formatStateContributors,
    inlineNodeHandlers,
    slashCommands,
    toolbarItems,
    unwrapLinePrefixOnBackspace,
    type EditorFeature,
    type InlineNodeContext,
} from "@pkmer/extension-core";

const HEADING_ICONS = [Heading1, Heading2, Heading3, Heading4, Heading5, Heading6];
const HEADING_PREFIX = /^(#{1,6})\s+/;

/**
 * 标题前导 `# `：必须真正输入空格后才隐藏并成型为标题；
 * 单独输入 `#` / `##`（准备输入 #标签或多级标题）绝不隐藏也不放大抖动。
 */
function renderHeaderMark({ node, state, entries }: InlineNodeContext): void {
    const afterChar = state.doc.sliceString(node.to, node.to + 1);
    if (afterChar === " ") {
        entries.push({ from: node.from, to: node.to + 1, deco: Decoration.replace({}) });
        return;
    }
    const line = state.doc.lineAt(node.from);
    if (/^#{1,6}$/.test(line.text)) {
        entries.push({
            from: line.from,
            to: line.from,
            deco: Decoration.line({ class: "cm-md-pending-hash" }),
        });
    }
}

/** 把光标所在行设为 `level` 级标题；已是该级别则取消标题 */
export function toggleHeadingLevel(view: EditorView, level: number): void {
    const safeLevel = Math.max(1, Math.min(6, level));
    const line = view.state.doc.lineAt(view.state.selection.main.from);
    const match = line.text.match(HEADING_PREFIX);
    const targetPrefix = `${"#".repeat(safeLevel)} `;

    if (match) {
        if (match[1].length === safeLevel) {
            // 同级取消标题
            view.dispatch({
                changes: { from: line.from, to: line.from + match[0].length, insert: "" },
            });
        } else {
            // 切换级别
            view.dispatch({
                changes: { from: line.from, to: line.from + match[0].length, insert: targetPrefix },
            });
        }
    } else {
        view.dispatch({
            changes: { from: line.from, to: line.from, insert: targetPrefix },
        });
    }
    view.focus();
}

/** 标题（`#` ~ `######`）所见即所得：隐藏前导井号、按级别放大、行首退格取消标题 */
export function heading(): EditorFeature {
    return defineFeature("heading", {
        extension: [
            inlineNodeHandlers.of([{ node: "HeaderMark", handle: renderHeaderMark }]),
            syntaxHighlighting(
                HighlightStyle.define([
                    { tag: t.heading1, fontSize: "1.55em", fontWeight: "700", lineHeight: "1.35" },
                    { tag: t.heading2, fontSize: "1.32em", fontWeight: "700", lineHeight: "1.4" },
                    { tag: t.heading3, fontSize: "1.16em", fontWeight: "600", lineHeight: "1.45" },
                    { tag: t.heading4, fontSize: "1.05em", fontWeight: "600" },
                    { tag: t.heading5, fontSize: "1em", fontWeight: "600" },
                    { tag: t.heading6, fontSize: "0.95em", fontWeight: "600", opacity: "0.85" },
                ]),
            ),
            formatStateContributors.of([
                (view) => {
                    const match = view.state.doc.lineAt(view.state.selection.main.from).text.match(HEADING_PREFIX);
                    return { headingLevel: match ? match[1].length : 0 };
                },
            ]),
            // 行首退格：删掉隐藏的 `# ` 前缀，恢复普通段落
            keymap.of([
                {
                    key: "Backspace",
                    run: (view) => unwrapLinePrefixOnBackspace(view, (text) => text.match(HEADING_PREFIX)),
                },
            ]),
            toolbarItems.of([
                {
                    id: "heading",
                    order: 30,
                    group: 2,
                    render: ({ view, isEn, fmt, openId, setOpenId, buttonClassName }) => (
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setOpenId(openId === "heading" ? null : "heading")}
                                title={isEn ? "Headings" : "标题"}
                                className={buttonClassName(openId === "heading" || (Number(fmt.headingLevel) || 0) > 0)}
                            >
                                <Heading className="h-3.5 w-3.5" />
                                <ChevronDown className="h-3 w-3 ml-0.5" />
                            </button>
                            {openId === "heading" && (
                                <div className="absolute left-0 top-full z-30 mt-1 flex items-center gap-0.5 rounded-lg border border-border bg-background p-1 shadow-lg">
                                    {HEADING_ICONS.map((Icon, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                toggleHeadingLevel(view, idx + 1);
                                                setOpenId(null);
                                            }}
                                            className={buttonClassName(fmt.headingLevel === idx + 1)}
                                            title={`H${idx + 1}`}
                                        >
                                            <Icon className="h-3.5 w-3.5" />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ),
                },
            ]),
            slashCommands.of([
                {
                    id: "h1",
                    order: 10,
                    label: { zh: "一级标题", en: "Heading 1" },
                    hint: "#",
                    keywords: "h1 heading1 标题 一级",
                    icon: <Heading1 className="h-4 w-4" />,
                    run: (view) => toggleHeadingLevel(view, 1),
                },
                {
                    id: "h2",
                    order: 11,
                    label: { zh: "二级标题", en: "Heading 2" },
                    hint: "##",
                    keywords: "h2 heading2 标题 二级",
                    icon: <Heading2 className="h-4 w-4" />,
                    run: (view) => toggleHeadingLevel(view, 2),
                },
                {
                    id: "h3",
                    order: 12,
                    label: { zh: "三级标题", en: "Heading 3" },
                    hint: "###",
                    keywords: "h3 heading3 标题 三级",
                    icon: <Heading3 className="h-4 w-4" />,
                    run: (view) => toggleHeadingLevel(view, 3),
                },
            ]),
        ],
    });
}

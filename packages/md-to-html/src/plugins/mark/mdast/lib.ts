import type { CompileContext, Token } from "mdast-util-from-markdown";
import type { State as ToMarkdownState, Info as ToMarkdownInfo } from "mdast-util-to-markdown";
import type { Highlight } from "../../../types";

/**
 * List of constructs that occur in phrasing (paragraphs, headings), but cannot
 * contain mark highlight.
 * So they sort of cancel each other out.
 * Note: could use a better name.
 *
 * Note: keep in sync with: <https://github.com/syntax-tree/mdast-util-to-markdown/blob/8ce8dbf/lib/unsafe.js#L14>
 *
 * @type {Array<ConstructName>}
 */
const constructsWithoutMark = [
    "autolink",
    "destinationLiteral",
    "destinationRaw",
    "reference",
    "titleQuote",
    "titleApostrophe",
];

handleMark.peek = peekMark;

/**
 * Extension for `mdast-util-from-markdown` to enable mark highlight.
 *
 * @type {FromMarkdownExtension}
 */
export const markFromMarkdown = {
    canContainEols: ["highlight"],
    enter: { highlight: enterMarkhighlight },
    exit: { highlight: exitMarkhighlight },
};

/**
 * Extension for `mdast-util-to-markdown` to enable mark highlight.
 *
 * @type {ToMarkdownExtension}
 */
export const markToMarkdown = {
    unsafe: [
        {
            character: "=",
            inConstruct: "phrasing",
            notInConstruct: constructsWithoutMark,
        },
    ],
    handlers: { highlight: handleMark },
};

/**
 * @this {CompileContext}
 * @type {FromMarkdownHandle}
 */
function enterMarkhighlight(this: CompileContext, token: Token) {
    this.enter(
        {
            type: "highlight",
            children: [],
            data: {
                hName: "span",
                hProperties: {
                    className: ["text-highlight"],
                },
            },
        },
        token,
    );
}

/**
 * @this {CompileContext}
 * @type {FromMarkdownHandle}
 */
function exitMarkhighlight(this: CompileContext, token: Token) {
    this.exit(token);
}

/**
 * @type {ToMarkdownHandle}
 * @param {InlineMark} node
 */
function handleMark(node: Highlight, _: unknown, state: ToMarkdownState, info: ToMarkdownInfo) {
    const tracker = state.createTracker(info);
    const exit = state.enter("highlight");
    let value = tracker.move("==");
    value += state.containerPhrasing(node, {
        ...tracker.current(),
        before: value,
        after: "=",
    });
    value += tracker.move("==");
    exit();
    return value;
}

/** @type {ToMarkdownHandle} */
function peekMark() {
    return "=";
}

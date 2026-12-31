import { markHighlight } from "../syntax";
import { markFromMarkdown, markToMarkdown } from "./lib";
import type { Processor } from "unified";

/**
 * 增加文本高亮解析
 * 现在是自己实现的，考虑是否换用现成的插件 https://github.com/twardoch/remark-mark-plus
 *
 * @this
 *   Unified processor.
 * @returns {undefined}
 *   Nothing.
 */
export function remarkMark(this: Processor): void {
    const data = this.data();

    add("micromarkExtensions", markHighlight());
    add("fromMarkdownExtensions", markFromMarkdown);
    add("toMarkdownExtensions", markToMarkdown);

    /**
     * @param {string} field
     * @param {unknown} value
     */
    function add(field: string, value: unknown) {
        // console.log("here");
        const list =
            /** @type {unknown[]} */ // @ts-ignore
            data[field] ? data[field] : (data[field] = []);

        list.push(value);
    }
}

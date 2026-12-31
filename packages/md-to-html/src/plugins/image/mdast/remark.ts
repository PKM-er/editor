import type { Root } from "mdast";
import { transformImages } from "./lib";

/**
 * Remark 插件：扩展图片语法，支持在 alt 文本中指定宽高。
 *
 * 支持的语法：
 * ```md
 * ![alt](url "title")           标准图片
 * ![w x h](url "title")         指定宽高（无 alt）
 * ![w](url "title")             指定宽度（无 alt）
 * ![x h](url "title")           指定高度（无 alt）
 * ![alt|w x h](url "title")    alt + 宽高
 * ![alt|w](url "title")        alt + 宽度
 * ![alt|x h](url "title")      alt + 高度
 * ```
 *
 * @returns transformer 函数，在 remarkParse 之后、remarkRehype 之前执行
 */
export function remarkImage() {
    return (tree: Root) => {
        transformImages(tree);
    };
}

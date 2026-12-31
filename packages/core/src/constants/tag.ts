/**
 * `#tag` 相关的正则，决定编辑器识别的 Markdown 标签方言。
 *
 * 匹配光标前正在输入的 tag，用于弹出标签补全菜单。
 * 1. `$`：只识别光标前正在输入的 tag
 * 2. `\p{L}`：支持多语言（中文 tag 很关键）
 * 3. Extended_Pictographic：支持 emoji 作为 tag
 * 4. 显式白名单：防止空格、标点破坏 tag
 */
export const TAG_TRIGGER_REGEX = /#([\p{Extended_Pictographic}\p{L}\p{N}_\/'-]*)$/u;

/**
 * 匹配正文中的 #tag，用于高亮与元数据提取。
 * 1. 全局匹配
 * 2. 不区分语言，只要不是空格或标点符号都可以作为 tag 的一部分
 * 3. 正向零宽断言，确保 # 前面是行首或空白字符
 */
export const TAG_PATTERN = /(?<=^|\s)#[^\u2000-\u206F\u2E00-\u2E7F'!"#$%&()*+,.:;<=>?@^`{|}~\[\]\\\s]+/g;

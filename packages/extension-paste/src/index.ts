import { defineFeature, type EditorFeature } from "@pkmer/extension-core";
import { createUploadAndPasteExtension, type UploadAndPasteCallbacks } from "./upload-and-paste";

export { createUploadAndPasteExtension, uploadAndInsertImageFile } from "./upload-and-paste";
export type { UploadAndPasteCallbacks } from "./upload-and-paste";

/**
 * 粘贴与拖放：
 * - 粘贴 / 拖入本地图片、音频时调用 `uploadImage` / `uploadAudio`，先插入占位再回填；
 * - 粘贴富文本时转成 Markdown（`html-to-md` 在第一次获得焦点时才加载）；
 * - 粘贴纯 URL 且选中有文字时转成链接，配置 `fetchlinkMetadata` 时抓取标题。
 */
export function paste(options: UploadAndPasteCallbacks = {}): EditorFeature {
    return defineFeature("paste", {
        extension: createUploadAndPasteExtension({ current: options }),
    });
}

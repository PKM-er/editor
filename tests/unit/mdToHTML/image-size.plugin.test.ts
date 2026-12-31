import { describe, expect, test } from "vitest";
import { extractMarkdownMetadata } from "@pkmer/extension-core";
import {
    isAudioMarkdownMedia,
    isVideoMarkdownMedia,
    parseMarkdownImageSyntax,
} from "@pkmer/extension-image";
import { mdToHTMLWithTag } from "@pkmer/extension-md-to-html";

describe("remark image-size 插件与音视频媒体识别", () => {
    test("将 m4a / webm / 历史 thino-video 录音正确渲染为 <audio> 而非 <img> 或 <video>", () => {
        const html1 = mdToHTMLWithTag("![录音 0:06](https://cdn.thino.pkmer.cn/assets/thino-audio/REC_1.m4a)");
        expect(html1).toContain("<audio");
        expect(html1).not.toContain("<img");

        const html2 = mdToHTMLWithTag("![录音 0:04](https://cdn.thino.pkmer.cn/assets/thino-audio/REC_2.webm)");
        expect(html2).toContain("<audio");
        expect(html2).not.toContain("<img");

        const html3 = mdToHTMLWithTag("![录音 0:05](https://cdn.thino.pkmer.cn/assets/thino-video/REC_3.webm)");
        expect(html3).toContain("<audio");
        expect(html3).not.toContain("<video");

        const htmlVideo = mdToHTMLWithTag("![录屏 0:12](https://cdn.thino.pkmer.cn/assets/thino-video/VID_1.mp4)");
        expect(htmlVideo).toContain("<video");
        expect(htmlVideo).not.toContain("<audio");
    });

    test("Live Preview 与元数据提取正确区分录音、视频与普通图片", () => {
        const recWebm = parseMarkdownImageSyntax(
            "![录音 0:05](https://cdn.thino.pkmer.cn/assets/thino-video/REC_1.webm)",
        )!;
        expect(isAudioMarkdownMedia(recWebm)).toBe(true);
        expect(isVideoMarkdownMedia(recWebm)).toBe(false);

        const recAudioMp4 = parseMarkdownImageSyntax(
            "![Voice 0:03](https://cdn.thino.pkmer.cn/assets/thino-audio/REC_2.mp4)",
        )!;
        expect(isAudioMarkdownMedia(recAudioMp4)).toBe(true);
        expect(isVideoMarkdownMedia(recAudioMp4)).toBe(false);

        const screenMp4 = parseMarkdownImageSyntax(
            "![录屏 0:10](https://cdn.thino.pkmer.cn/assets/thino-video/VID_1.mp4)",
        )!;
        expect(isVideoMarkdownMedia(screenMp4)).toBe(true);
        expect(isAudioMarkdownMedia(screenMp4)).toBe(false);

        const meta = extractMarkdownMetadata(
            [
                "![录音 0:05](https://cdn.thino.pkmer.cn/assets/thino-audio/REC_1.m4a)",
                "![录屏 0:10](https://cdn.thino.pkmer.cn/assets/thino-video/VID_1.mp4)",
                "![照片](https://cdn.thino.pkmer.cn/assets/pic.webp)",
            ].join("\n"),
        );
        expect(meta.images).toEqual([{ url: "https://cdn.thino.pkmer.cn/assets/pic.webp", title: "照片", id: "" }]);
    });
});

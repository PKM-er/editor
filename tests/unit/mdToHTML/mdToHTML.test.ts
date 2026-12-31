import { describe, test, expect } from "vitest";
import { mdToHTML } from "@pkmer/extension-md-to-html";

describe("md to html 测试", () => {
    test("空行处理", () => {
        const md = "Line 1\n\nLine 2\n\n\nLine 3";
        const expected =
            '<p>Line 1</p>\n<p data-placeholder="true"></p>\n<p>Line 2</p>\n<p data-placeholder="true"></p>\n<p data-placeholder="true"></p>\n<p>Line 3</p>';
        expect(mdToHTML(md)).toBe(expected);
    });

    test("mark", () => {
        const markMd = "==mark==";
        expect(mdToHTML(markMd)).toBe('<p><span class="text-highlight">mark</span></p>');
    });

    test("callout", () => {
        const calloutMd = "> [!NOTE] This is a note.\n> It has multiple lines.";
        expect(mdToHTML(calloutMd)).toBe(`<div data-callout="" data-callout-type="note">
<div data-callout-title="">This is a note.</div>
<div data-callout-body=""><p>It has multiple lines.</p>
</div>
</div>`);
    });

    test("image", () => {
        const imageMd = '![alt text|100x200](image.jpg "title")';
        expect(mdToHTML(imageMd)).toBe(
            '<p><img src="image.jpg" alt="alt text" title="title" width="100" height="200"></p>',
        );
    });

    test("video and audio", () => {
        const videoHtml = mdToHTML("![录屏 0:12](https://cdn.example.com/assets/thino-video/demo.mp4)");
        expect(videoHtml).toContain("<video");
        expect(videoHtml).toContain('src="https://cdn.example.com/assets/thino-video/demo.mp4"');
        expect(videoHtml).toContain("controls");

        const audioHtml = mdToHTML("![录音 0:05](https://cdn.example.com/assets/thino-audio/voice.wav)");
        expect(audioHtml).toContain("<audio");
        expect(audioHtml).toContain('src="https://cdn.example.com/assets/thino-audio/voice.wav"');
        expect(audioHtml).toContain("controls");
    });
});

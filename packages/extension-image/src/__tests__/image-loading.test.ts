import { EditorView } from "@codemirror/view";
import { afterEach, expect, it, vi } from "vitest";
import { configureEditorHost } from "../../host/editor-host";
import {
    ImageLiveWidget,
    isAudioMarkdownMedia,
    isVideoMarkdownMedia,
    parseMarkdownImageSyntax,
} from "../widgets/image-widget";

let view: EditorView;
afterEach(() => view.destroy());

function mount(raw: string) {
    view = new EditorView({ doc: raw });
    const widget = new ImageLiveWidget(parseMarkdownImageSyntax(raw)!, raw, 0, raw.length, true, true);
    const wrapper = widget.toDOM(view);
    const img = wrapper.querySelector("img")!;
    return { img, frame: img.parentElement! };
}

it("图像到达前按 Markdown 宽高预留空间，加载后双击仍打开灯箱", () => {
    const { img, frame } = mount("![海报|450x600](/poster.jpg)");
    const layout = frame.style.cssText;
    expect(frame.style.aspectRatio).toBe("450 / 600");
    expect(img.loading).toBe("lazy");
    expect(img.decoding).toBe("async");
    expect(img.referrerPolicy).toBe("no-referrer");
    img.dispatchEvent(new Event("load"));
    expect(frame.style.cssText).toBe(layout);
    expect(img.classList.contains("opacity-0")).toBe(false);
    const previewImage = vi.fn();
    const restoreHost = configureEditorHost({ previewImage });
    try {
        img.dispatchEvent(new MouseEvent("dblclick"));
    } finally {
        restoreHost();
    }
    expect(previewImage).toHaveBeenCalledTimes(1);
    expect(previewImage.mock.calls[0][0].images[0]).toMatchObject({ src: "/poster.jpg", alt: "海报" });
    expect(previewImage.mock.calls[0][0].currentIndex).toBe(0);
});

it("未指定尺寸时使用固定比例，出错和重试均不改变外框", () => {
    const { img, frame } = mount("![](/photo.jpg)");
    const layout = frame.style.cssText;
    expect(frame.style.aspectRatio).toBe("4 / 3");
    img.dispatchEvent(new Event("error"));
    expect(frame.getAttribute("aria-busy")).toBe("false");
    frame.querySelector("button")!.click();
    expect(frame.getAttribute("aria-busy")).toBe("true");
    img.dispatchEvent(new Event("load"));
    expect(frame.getAttribute("aria-busy")).toBe("false");
    expect(frame.style.cssText).toBe(layout);
});

it("录屏视频与录音在编辑器中分别渲染为 video 和 audio 播放器，且正确区分 webm", () => {
    const mp4 = parseMarkdownImageSyntax("![录屏 0:12](https://cdn.example.com/assets/thino-video/123.mp4)")!;
    expect(isVideoMarkdownMedia(mp4)).toBe(true);
    expect(isAudioMarkdownMedia(mp4)).toBe(false);

    view = new EditorView({ doc: "![录屏 0:12](https://cdn.example.com/assets/thino-video/123.mp4)" });
    const widget = new ImageLiveWidget(
        mp4,
        "![录屏 0:12](https://cdn.example.com/assets/thino-video/123.mp4)",
        0,
        62,
        true,
        true,
    );
    const dom = widget.toDOM(view);
    const video = dom.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.controls).toBe(true);
    expect(video?.getAttribute("src")).toBe("https://cdn.example.com/assets/thino-video/123.mp4");

    const voiceWebm = parseMarkdownImageSyntax("![录音 0:05](https://cdn.example.com/assets/thino-audio/voice.webm)")!;
    expect(isVideoMarkdownMedia(voiceWebm)).toBe(false);
    expect(isAudioMarkdownMedia(voiceWebm)).toBe(true);

    const pendingVid = parseMarkdownImageSyntax("![录屏 0:08](thino-media:VID_20260101.mp4)")!;
    expect(isVideoMarkdownMedia(pendingVid)).toBe(true);
    expect(isAudioMarkdownMedia(pendingVid)).toBe(false);
});

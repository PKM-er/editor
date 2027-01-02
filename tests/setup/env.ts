// 所有测试共用的 DOM 环境：jsdom 缺少 Web Animations API，Radix / CodeMirror 的交互依赖它。
import { mockAnimationsApi } from "jsdom-testing-mocks";

mockAnimationsApi();

// jsdom 的 Range 也没有布局 API；CodeMirror 的 coordsAtPos（如列表悬挂缩进的测量）依赖它，返回空矩形即可。
const emptyRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;
if (typeof Range.prototype.getClientRects !== "function") {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = emptyRect;
}
if (typeof Element.prototype.getBoundingClientRect !== "function") {
    Element.prototype.getBoundingClientRect = emptyRect;
}

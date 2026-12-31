import { describe, expect, it, vi } from "vitest";
import { positionOverlay, selectedTextBounds } from "../overlay-position";

const viewport = { width: 800, height: 600 };
const menu = { width: 280, height: 38 };

describe("编辑器浮层定位", () => {
    it("按跨段文字的可见范围居中，不计算空行的整行宽度", () => {
        const host = document.createElement("div");
        host.innerHTML = "<div>Bravo</div><div><br></div><div>Charlie</div>";
        const range = document.createRange();
        range.setStart(host.firstChild!.firstChild!, 1);
        range.setEnd(host.lastChild!.firstChild!, 4);
        const getRects = vi.fn(function (this: Range) {
            return this.toString() === "ravo" ? [new DOMRect(240, 200, 140, 20)] : [new DOMRect(200, 260, 80, 20)];
        });
        Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: getRects });
        try {
            const rect = selectedTextBounds(range);
            expect(getRects).toHaveBeenCalledTimes(2);
            expect(rect).toEqual({ left: 200, top: 200, right: 380, bottom: 280 });
            expect(positionOverlay(rect!, menu, viewport, "selection")).toEqual({ left: 150, top: 156 });
        } finally {
            Reflect.deleteProperty(Range.prototype, "getClientRects");
        }
    });

    it("靠近右上角时向左收拢并显示在选区下方", () => {
        const anchor = { top: 12, bottom: 32, left: 700, right: 780 };
        expect(positionOverlay(anchor, menu, viewport, "selection")).toEqual({ left: 512, top: 38 });
    });

    it("光标菜单靠近左下角时向上展开", () => {
        const anchor = { top: 565, bottom: 585, left: 2, right: 2 };
        expect(positionOverlay(anchor, menu, viewport, "cursor")).toEqual({ left: 8, top: 521 });
    });
});

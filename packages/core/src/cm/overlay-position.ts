import { useLayoutEffect, useRef } from "react";
import type { EditorView } from "@codemirror/view";

type Rect = Record<"top" | "bottom" | "left" | "right", number>;
type Size = Pick<DOMRect, "width" | "height">;
type Mode = "selection" | "cursor";

export function positionOverlay(anchor: Rect, menu: Size, viewport: Size, mode: Mode) {
    const gap = 6;
    const edge = 8;
    const above = anchor.top - gap - menu.height;
    const below = anchor.bottom + gap;
    const fitsAbove = above >= edge;
    const fitsBelow = below + menu.height <= viewport.height - edge;
    const preferAbove = fitsAbove && (mode === "selection" || !fitsBelow);
    const x = mode === "selection" ? (anchor.left + anchor.right - menu.width) / 2 : anchor.left;
    return {
        left: Math.max(edge, Math.min(x, viewport.width - menu.width - edge)),
        top: Math.max(edge, Math.min(preferAbove ? above : below, viewport.height - menu.height - edge)),
    };
}

export function selectedTextBounds(range: Range): Rect | null {
    // 跨段 Range 会包含空行和段落本身的整行矩形，只合并实际选中的文字。
    const root = range.commonAncestorContainer;
    const doc = root.ownerDocument!;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const part = doc.createRange();
    let bounds: Rect | null = null;
    for (let node: Node | null = root; node; node = walker.nextNode()) {
        if (node.nodeType !== Node.TEXT_NODE || !range.intersectsNode(node)) continue;
        part.selectNodeContents(node);
        if (node === range.startContainer) part.setStart(node, range.startOffset);
        if (node === range.endContainer) part.setEnd(node, range.endOffset);
        for (const rect of part.getClientRects()) {
            if (!rect.width || !rect.height) continue;
            if (!bounds) {
                bounds = { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
            } else {
                bounds.top = Math.min(bounds.top, rect.top);
                bounds.bottom = Math.max(bounds.bottom, rect.bottom);
                bounds.left = Math.min(bounds.left, rect.left);
                bounds.right = Math.max(bounds.right, rect.right);
            }
        }
    }
    return bounds;
}

function readAnchor(view: EditorView, mode: Mode): Rect | null {
    const selection = view.state.selection.main;
    if (mode === "cursor") return view.coordsAtPos(selection.head);
    if (selection.empty) return null;

    // 跨行选区按实际文字范围居中，不能仅取首尾两个光标的中点。
    const native = view.dom.ownerDocument.getSelection();
    if (native?.rangeCount && !native.isCollapsed) {
        const range = native.getRangeAt(0);
        if (view.contentDOM.contains(range.commonAncestorContainer)) {
            const rect = selectedTextBounds(range);
            if (rect) return rect;
        }
    }
    const start = view.coordsAtPos(selection.from);
    const end = view.coordsAtPos(selection.to, -1);
    if (!start || !end) return null;
    return {
        top: Math.min(start.top, end.top),
        bottom: Math.max(start.bottom, end.bottom),
        left: Math.min(start.left, end.left),
        right: Math.max(start.right, end.right),
    };
}

export function useOverlayPosition(view: EditorView | null, mode: Mode | null, tick: number) {
    const ref = useRef<HTMLDivElement>(null);
    const refresh = useRef<(() => void) | null>(null);
    useLayoutEffect(() => {
        const menu = ref.current;
        const win = view?.dom.ownerDocument.defaultView;
        if (!view || !mode || !menu || !win) return;

        // 卡片的 content-visibility 会建立新的包含块。菜单通过 Portal 挂到 body，
        // 使 fixed 与 CodeMirror、Range 共用视口坐标；只在菜单打开时监听布局。
        const scrollParents: HTMLElement[] = [];
        for (let node: HTMLElement | null = view.scrollDOM; node; node = node.parentElement) {
            if (/(auto|scroll|hidden|clip)/.test(win.getComputedStyle(node).overflowY)) {
                scrollParents.push(node);
            }
        }
        const update = () => {
            const anchor = view.dom.isConnected ? readAnchor(view, mode) : null;
            const visible =
                anchor &&
                anchor.bottom > 0 &&
                anchor.top < win.innerHeight &&
                anchor.left < win.innerWidth &&
                anchor.right >= 0 &&
                scrollParents.every((node) => {
                    const bounds = node.getBoundingClientRect();
                    return (
                        anchor.bottom > bounds.top &&
                        anchor.top < bounds.bottom &&
                        anchor.right >= bounds.left &&
                        anchor.left <= bounds.right
                    );
                });
            if (!visible) {
                menu.style.visibility = "hidden";
                return;
            }
            const pos = positionOverlay(
                anchor,
                menu.getBoundingClientRect(),
                {
                    width: win.innerWidth,
                    height: win.innerHeight,
                },
                mode,
            );
            menu.style.visibility = "visible";
            menu.style.left = pos.left + "px";
            menu.style.top = pos.top + "px";
        };
        let frame = 0;
        const schedule = () => {
            if (frame) return;
            frame = win.requestAnimationFrame(() => {
                frame = 0;
                update();
            });
        };
        update();
        refresh.current = schedule;
        const observer = new win.ResizeObserver(schedule);
        for (const node of [menu, view.dom, ...scrollParents]) observer.observe(node);
        win.addEventListener("scroll", schedule, true);
        win.addEventListener("resize", schedule);
        view.dom.ownerDocument.addEventListener("selectionchange", schedule);
        return () => {
            refresh.current = null;
            win.cancelAnimationFrame(frame);
            observer.disconnect();
            win.removeEventListener("scroll", schedule, true);
            win.removeEventListener("resize", schedule);
            view.dom.ownerDocument.removeEventListener("selectionchange", schedule);
        };
    }, [view, mode]);

    // 拖选时只更新位置，避免每次经过字符都重建所有监听器。
    useLayoutEffect(() => refresh.current?.(), [tick]);
    return ref;
}

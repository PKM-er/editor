import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { createMarkdownLanguageExtension, pkmerCmTheme, pkmerSyntaxHighlighting } from "../markdown-syntax";
import { createLivePreviewExtension } from "../live-preview";
import { closeEditorContextMenu, registerEditorContextMenu, showEditorContextMenu } from "../context-menu-registry";

function mountTableView(doc: string): { view: EditorView; host: HTMLElement } {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const state = EditorState.create({
        doc,
        extensions: [
            createMarkdownLanguageExtension(),
            pkmerSyntaxHighlighting,
            pkmerCmTheme,
            createLivePreviewExtension(),
        ],
    });
    const view = new EditorView({ state, parent: host });
    return { view, host };
}

describe("Extensible Editor Context Menu Registry & Native Table Controls", () => {
    afterEach(() => {
        closeEditorContextMenu();
    });

    it("supports registering, prioritizing, combining, and unregistering scoped context menus", () => {
        const { view, host } = mountTableView("Hello");
        const onCustomA = vi.fn();
        const onCustomB = vi.fn();

        const disposeB = registerEditorContextMenu("custom-scene", () => [{ label: "Action B", onSelect: onCustomB }], {
            id: "test-scene-b",
            priority: 5,
        });
        const disposeA = registerEditorContextMenu("custom-scene", () => [{ label: "Action A", onSelect: onCustomA }], {
            id: "test-scene-a",
            priority: 20,
        });

        try {
            // 未注册的场景不拦截原生右键
            const unhandledEv = new MouseEvent("contextmenu", { cancelable: true, clientX: 50, clientY: 50 });
            expect(
                showEditorContextMenu({
                    scope: "unregistered-scene",
                    view,
                    event: unhandledEv,
                    target: host,
                }),
            ).toBe(false);
            expect(unhandledEv.defaultPrevented).toBe(false);

            // 已注册场景按 priority 从高到低组合并自动插入分割线
            const handledEv = new MouseEvent("contextmenu", { cancelable: true, clientX: 80, clientY: 80 });
            expect(
                showEditorContextMenu({
                    scope: "custom-scene",
                    view,
                    event: handledEv,
                    target: host,
                }),
            ).toBe(true);
            expect(handledEv.defaultPrevented).toBe(true);

            const items = Array.from(document.querySelectorAll<HTMLButtonElement>(".pkmer-cm-context-menu-item"));
            expect(items.map((el) => el.textContent)).toEqual(["Action A", "Action B"]);
            expect(document.querySelectorAll(".pkmer-cm-context-menu-sep").length).toBe(1);

            items[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            expect(onCustomA).toHaveBeenCalledTimes(1);
            expect(document.querySelector(".pkmer-cm-context-menu")).toBeNull();

            // 注销后不再命中
            disposeA();
            disposeB();
            const afterEv = new MouseEvent("contextmenu", { cancelable: true });
            expect(
                showEditorContextMenu({
                    scope: "custom-scene",
                    view,
                    event: afterEv,
                    target: host,
                }),
            ).toBe(false);
        } finally {
            disposeA();
            disposeB();
            view.destroy();
            host.remove();
        }
    });

    it("adds rows/columns via native Lucide + buttons and deletes rows/columns via table context menu", () => {
        const md = ["| A | B |", "| :--- | ---: |", "| 1 | 2 |", "| 3 | 4 |"].join("\n");

        const { view, host } = mountTableView(md);

        try {
            // 渲染线头 + 与边缘 + 按钮（含 Lucide SVG）
            expect(host.querySelectorAll(".pkmer-table-line-plus-col svg").length).toBe(3);
            expect(host.querySelectorAll(".pkmer-table-line-plus-row svg").length).toBe(3);
            const addColBtn = host.querySelector<HTMLButtonElement>(".pkmer-table-edge-col")!;
            const addRowBtn = host.querySelector<HTMLButtonElement>(".pkmer-table-edge-row")!;
            expect(addColBtn).not.toBeNull();
            expect(addRowBtn).not.toBeNull();

            // 点击边缘 + 加一列 -> 变为 3 列
            addColBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            expect(host.querySelectorAll("thead th").length).toBe(3);

            // 点击边缘 + 加一行 -> 变为 3 条数据行
            addRowBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            expect(host.querySelectorAll("tbody tr").length).toBe(3);

            // 右键第 1 条数据行第 1 列 -> 弹出 table 菜单并执行删除当前行
            const firstBodyCell = host.querySelector<HTMLElement>('td[data-row="1"][data-col="0"]')!;
            firstBodyCell.dispatchEvent(
                new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 120 }),
            );
            const menu = document.querySelector('.pkmer-cm-context-menu[data-scope="table"]');
            expect(menu).not.toBeNull();

            const deleteRowBtn = Array.from(menu!.querySelectorAll<HTMLButtonElement>("button")).find(
                (b) => b.textContent?.includes("删除当前行") || b.textContent?.includes("Delete row"),
            )!;
            expect(deleteRowBtn).toBeDefined();
            deleteRowBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            expect(host.querySelectorAll("tbody tr").length).toBe(2);
            expect(view.state.doc.toString()).not.toContain("| 1");

            // 再次右键第 2 列并执行删除当前列
            const col2Cell = host.querySelector<HTMLElement>('td[data-row="1"][data-col="2"]')!;
            col2Cell.dispatchEvent(
                new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 120 }),
            );
            const menu2 = document.querySelector('.pkmer-cm-context-menu[data-scope="table"]')!;
            const deleteColBtn = Array.from(menu2.querySelectorAll<HTMLButtonElement>("button")).find(
                (b) => b.textContent?.includes("删除当前列") || b.textContent?.includes("Delete column"),
            )!;
            deleteColBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            expect(host.querySelectorAll("thead th").length).toBe(2);
        } finally {
            view.destroy();
            host.remove();
        }
    });

    it("switches Obsidian Callout type via submenu in the extensible context menu and supports custom items", () => {
        const md = "> [!tip]+ Demo\n> Hello callout";
        const { view, host } = mountTableView(md);

        const disposeCustom = registerEditorContextMenu(
            "callout",
            () => [
                {
                    type: "custom",
                    id: "custom-block-badge",
                    render: () => {
                        const el = document.createElement("div");
                        el.className = "test-custom-block-widget";
                        el.textContent = "Custom Block Extension";
                        return el;
                    },
                },
            ],
            { id: "test-callout-custom-ext", priority: 1 },
        );

        try {
            const titleRow = host.querySelector<HTMLElement>(".pkmer-callout-title")!;
            expect(titleRow).not.toBeNull();

            titleRow.dispatchEvent(
                new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }),
            );

            const menu = document.querySelector('.pkmer-cm-context-menu[data-scope="callout"]');
            expect(menu).not.toBeNull();
            // 自定义块扩展项正确注入到同一场景右键菜单
            expect(menu!.querySelector(".test-custom-block-widget")?.textContent).toBe("Custom Block Extension");

            // 展开「切换 Callout 类型」子菜单并切换为 Warning
            const switchTrigger = menu!.querySelector<HTMLButtonElement>(
                '[data-menu-id="callout-switch-type-submenu"]',
            )!;
            expect(switchTrigger).not.toBeNull();
            switchTrigger.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));

            const submenu = document.querySelector(".pkmer-cm-context-submenu");
            expect(submenu).not.toBeNull();
            const warningItem = submenu!.querySelector<HTMLButtonElement>('[data-menu-id="callout-type-warning"]')!;
            expect(warningItem).not.toBeNull();
            warningItem.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

            expect(view.state.doc.toString()).toContain("> [!warning]+ Demo");
        } finally {
            disposeCustom();
            view.destroy();
            host.remove();
        }
    });
});

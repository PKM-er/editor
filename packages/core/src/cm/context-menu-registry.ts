import { Facet } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

export type EditorContextMenuScope =
    "table" | "callout" | "codeblock" | "image" | "selection" | "editor" | (string & {});

export interface EditorContextMenuActionItem {
    type?: "item";
    id?: string;
    label: string;
    /** 可选 Lucide 16x16 SVG 字符串 */
    iconSvg?: string;
    /** 可选图标色（例如 Callout 官方 RGB 色） */
    iconColor?: string;
    shortcut?: string;
    danger?: boolean;
    disabled?: boolean;
    checked?: boolean;
    onSelect: () => void;
}

/** 嵌套子菜单项（悬停或点击向右展开二级菜单，自动防屏幕溢出） */
export interface EditorContextMenuSubmenuItem {
    type: "submenu";
    id?: string;
    label: string;
    iconSvg?: string;
    iconColor?: string;
    disabled?: boolean;
    children: EditorContextMenuItem[];
}

/** 自定义区块内联渲染项（供未来不同区块在右键菜单内嵌入专属小组件，如色板/网格/滑条） */
export interface EditorContextMenuCustomItem {
    type: "custom";
    id?: string;
    render: (closeMenu: () => void) => HTMLElement;
}

export interface EditorContextMenuSeparator {
    type: "separator";
}

export type EditorContextMenuItem =
    | EditorContextMenuActionItem
    | EditorContextMenuSubmenuItem
    | EditorContextMenuCustomItem
    | EditorContextMenuSeparator;

export interface EditorContextMenuContext<TPayload = Record<string, any>> {
    scope: EditorContextMenuScope;
    view: EditorView;
    event: MouseEvent;
    target: HTMLElement | null;
    payload?: TPayload;
}

export type EditorContextMenuProvider<TPayload = any> = (
    ctx: EditorContextMenuContext<TPayload>,
) => EditorContextMenuItem[] | null | undefined;

interface RegisteredProvider {
    id: string;
    scope: EditorContextMenuScope | "*";
    priority: number;
    provider: EditorContextMenuProvider;
}

/**
 * 随编辑器状态安装的右键菜单提供者。
 * 功能包在各自的工厂里用 `contextMenuProviders.of([...])` 注册，随编辑器一起创建和销毁；
 * 下面的全局 `registerEditorContextMenu` 留给宿主做应用级注册。
 */
export interface ContextMenuProviderEntry<TPayload = any> {
    id: string;
    scope: EditorContextMenuScope | "*";
    /** 越大越靠前，默认 0 */
    priority?: number;
    provider: EditorContextMenuProvider<TPayload>;
}

export const contextMenuProviders = Facet.define<
    readonly ContextMenuProviderEntry[],
    readonly ContextMenuProviderEntry[]
>({
    combine: (entries) => entries.flat(),
});

const providers: RegisteredProvider[] = [];
let providerAutoId = 1;
let activeMenuEl: HTMLDivElement | null = null;
let activeSubmenuEl: HTMLDivElement | null = null;
let cleanupActiveListeners: (() => void) | null = null;

function lucideSvg(inner: string, size = 14): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export const MENU_ICONS = {
    plus: lucideSvg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
    rowAbove: lucideSvg('<path d="M3 15h18"/><path d="M3 19h18"/><path d="M12 5v6"/><path d="M9 8h6"/>'),
    rowBelow: lucideSvg('<path d="M3 5h18"/><path d="M3 9h18"/><path d="M12 13v6"/><path d="M9 16h6"/>'),
    colLeft: lucideSvg('<path d="M15 3v18"/><path d="M19 3v18"/><path d="M5 12h6"/><path d="M8 9v6"/>'),
    colRight: lucideSvg('<path d="M5 3v18"/><path d="M9 3v18"/><path d="M13 12h6"/><path d="M16 9v6"/>'),
    alignLeft: lucideSvg('<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>'),
    alignCenter: lucideSvg('<path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/>'),
    alignRight: lucideSvg('<path d="M21 12H9"/><path d="M21 18H7"/><path d="M21 6H3"/>'),
    trash: lucideSvg(
        '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    ),
    check: lucideSvg('<path d="M20 6 9 17l-5-5"/>', 13),
    chevronRight: lucideSvg('<path d="m9 18 6-6-6-6"/>', 13),
    fold: lucideSvg('<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>'),
    minus: lucideSvg('<path d="M5 12h14"/>'),
    palette: lucideSvg(
        '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
    ),
};

/**
 * 应用级注册右键菜单提供者，对所有编辑器实例生效。
 * 支持按 `priority`（越大越靠前）排序并可组合多个提供者；返回注销函数。
 * 功能包请改用 `contextMenuProviders`，随编辑器安装。
 */
export function registerEditorContextMenu<TPayload = any>(
    scope: EditorContextMenuScope | "*",
    provider: EditorContextMenuProvider<TPayload>,
    options?: { id?: string; priority?: number },
): () => void {
    const id = options?.id || `cm-ctx-${providerAutoId++}`;
    const priority = options?.priority ?? 0;

    const existingIdx = providers.findIndex((p) => p.id === id);
    if (existingIdx !== -1) {
        providers.splice(existingIdx, 1);
    }

    providers.push({ id, scope, priority, provider });
    providers.sort((a, b) => b.priority - a.priority);

    return () => unregisterEditorContextMenu(id);
}

export function unregisterEditorContextMenu(id: string): void {
    const idx = providers.findIndex((p) => p.id === id);
    if (idx !== -1) {
        providers.splice(idx, 1);
    }
}

/**
 * 收集某个场景下全部右键菜单项：先按 priority 合并当前编辑器状态里的提供者与全局注册的提供者。
 */
export function collectEditorContextMenuItems<TPayload = any>(
    ctx: EditorContextMenuContext<TPayload>,
): EditorContextMenuItem[] {
    const registered: RegisteredProvider[] = [
        ...ctx.view.state.facet(contextMenuProviders).map((entry) => ({
            id: entry.id,
            scope: entry.scope,
            priority: entry.priority ?? 0,
            provider: entry.provider,
        })),
        ...providers,
    ].sort((a, b) => b.priority - a.priority);

    const raw: EditorContextMenuItem[] = [];
    for (const entry of registered) {
        if (entry.scope !== ctx.scope && entry.scope !== "*") continue;
        const produced = entry.provider(ctx);
        if (!produced || produced.length === 0) continue;
        if (raw.length > 0 && raw[raw.length - 1].type !== "separator" && produced[0].type !== "separator") {
            raw.push({ type: "separator" });
        }
        raw.push(...produced);
    }

    const normalized: EditorContextMenuItem[] = [];
    for (const item of raw) {
        if (item.type === "separator") {
            if (normalized.length === 0 || normalized[normalized.length - 1].type === "separator") {
                continue;
            }
        }
        normalized.push(item);
    }
    while (normalized.length > 0 && normalized[normalized.length - 1].type === "separator") {
        normalized.pop();
    }
    return normalized;
}

function closeSubmenu(): void {
    if (activeSubmenuEl) {
        activeSubmenuEl.remove();
        activeSubmenuEl = null;
    }
}

export function closeEditorContextMenu(): void {
    closeSubmenu();
    if (cleanupActiveListeners) {
        cleanupActiveListeners();
        cleanupActiveListeners = null;
    }
    if (activeMenuEl) {
        activeMenuEl.remove();
        activeMenuEl = null;
    }
}

function buildMenuPanel(
    items: EditorContextMenuItem[],
    scope: string,
    isSubmenu: boolean,
): { panel: HTMLDivElement; actionButtons: HTMLButtonElement[] } {
    const panel = document.createElement("div");
    panel.className = isSubmenu ? "pkmer-cm-context-menu pkmer-cm-context-submenu" : "pkmer-cm-context-menu";
    panel.setAttribute("role", "menu");
    panel.dataset.scope = scope;

    const actionButtons: HTMLButtonElement[] = [];

    for (const item of items) {
        if (item.type === "separator") {
            const sep = document.createElement("div");
            sep.className = "pkmer-cm-context-menu-sep";
            sep.setAttribute("role", "separator");
            panel.appendChild(sep);
            continue;
        }

        if (item.type === "custom") {
            const customWrap = document.createElement("div");
            customWrap.className = "pkmer-cm-context-menu-custom";
            customWrap.appendChild(item.render(closeEditorContextMenu));
            panel.appendChild(customWrap);
            continue;
        }

        if (item.type === "submenu") {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.setAttribute("role", "menuitem");
            btn.setAttribute("aria-haspopup", "menu");
            btn.disabled = Boolean(item.disabled || item.children.length === 0);
            btn.className = "pkmer-cm-context-menu-item pkmer-cm-context-menu-submenu-trigger";
            if (item.id) btn.dataset.menuId = item.id;

            const iconSpan = document.createElement("span");
            iconSpan.className = "pkmer-cm-context-menu-icon";
            if (item.iconSvg) iconSpan.innerHTML = item.iconSvg;
            if (item.iconColor) iconSpan.style.color = item.iconColor;

            const labelSpan = document.createElement("span");
            labelSpan.className = "pkmer-cm-context-menu-label";
            labelSpan.textContent = item.label;

            const arrowSpan = document.createElement("span");
            arrowSpan.className = "pkmer-cm-context-menu-arrow";
            arrowSpan.innerHTML = MENU_ICONS.chevronRight;

            btn.append(iconSpan, labelSpan, arrowSpan);

            const openChildMenu = () => {
                if (btn.disabled) return;
                closeSubmenu();
                const { panel: sub } = buildMenuPanel(item.children, `${scope}:submenu`, true);
                document.body.appendChild(sub);
                activeSubmenuEl = sub;

                const triggerRect = btn.getBoundingClientRect();
                const subRect = sub.getBoundingClientRect();
                const vw = window.innerWidth || 1280;
                const vh = window.innerHeight || 800;
                const margin = 8;

                // 优先贴在右侧展开，空间不足自动翻到左侧
                let left = triggerRect.right + 4;
                if (left + subRect.width + margin > vw) {
                    left = Math.max(margin, triggerRect.left - subRect.width - 4);
                }
                const top = Math.max(margin, Math.min(triggerRect.top - 4, vh - subRect.height - margin));
                sub.style.left = `${left}px`;
                sub.style.top = `${top}px`;
            };

            btn.addEventListener("mouseenter", openChildMenu);
            btn.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
                openChildMenu();
            });

            if (!btn.disabled) actionButtons.push(btn);
            panel.appendChild(btn);
            continue;
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "menuitem");
        btn.disabled = Boolean(item.disabled);
        btn.className = "pkmer-cm-context-menu-item";
        if (item.id) btn.dataset.menuId = item.id;
        if (item.danger) btn.dataset.danger = "true";
        if (item.checked) btn.dataset.checked = "true";

        const iconSpan = document.createElement("span");
        iconSpan.className = "pkmer-cm-context-menu-icon";
        if (item.iconSvg) iconSpan.innerHTML = item.iconSvg;
        if (item.iconColor) iconSpan.style.color = item.iconColor;

        const labelSpan = document.createElement("span");
        labelSpan.className = "pkmer-cm-context-menu-label";
        labelSpan.textContent = item.label;

        btn.append(iconSpan, labelSpan);

        if (item.checked) {
            const checkSpan = document.createElement("span");
            checkSpan.className = "pkmer-cm-context-menu-check";
            checkSpan.innerHTML = MENU_ICONS.check;
            btn.appendChild(checkSpan);
        } else if (item.shortcut) {
            const kbd = document.createElement("span");
            kbd.className = "pkmer-cm-context-menu-shortcut";
            kbd.textContent = item.shortcut;
            btn.appendChild(kbd);
        }

        if (!isSubmenu) {
            btn.addEventListener("mouseenter", () => closeSubmenu());
        }

        btn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (item.disabled) return;
            closeEditorContextMenu();
            item.onSelect();
        });

        if (!item.disabled) {
            actionButtons.push(btn);
        }
        panel.appendChild(btn);
    }

    return { panel, actionButtons };
}

/**
 * 在鼠标事件位置展示匹配该 `scope` 的统一暖墨右键菜单。
 * 返回 `true` 表示已接管并弹出菜单，返回 `false` 表示该场景无菜单项、放行原生右键菜单。
 */
export function showEditorContextMenu<TPayload = any>(ctx: EditorContextMenuContext<TPayload>): boolean {
    const items = collectEditorContextMenuItems(ctx);
    if (items.length === 0) return false;

    ctx.event.preventDefault();
    ctx.event.stopPropagation();
    closeEditorContextMenu();

    const { panel: menu, actionButtons } = buildMenuPanel(items, ctx.scope, false);
    document.body.appendChild(menu);
    activeMenuEl = menu;

    const rect = menu.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const margin = 8;
    const left = Math.max(margin, Math.min(ctx.event.clientX, vw - rect.width - margin));
    const top = Math.max(margin, Math.min(ctx.event.clientY, vh - rect.height - margin));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    let focusedIdx = -1;
    const focusActionAt = (idx: number) => {
        if (actionButtons.length === 0) return;
        focusedIdx = (idx + actionButtons.length) % actionButtons.length;
        actionButtons[focusedIdx].focus();
    };

    const onPointerDown = (e: Event) => {
        const target = e.target as Node;
        if (menu.contains(target) || (activeSubmenuEl && activeSubmenuEl.contains(target))) {
            return;
        }
        closeEditorContextMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
            e.preventDefault();
            closeEditorContextMenu();
            return;
        }
        if (e.key === "ArrowDown") {
            e.preventDefault();
            focusActionAt(focusedIdx + 1);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            focusActionAt(focusedIdx <= 0 ? actionButtons.length - 1 : focusedIdx - 1);
        } else if (e.key === "Enter" && focusedIdx >= 0) {
            e.preventDefault();
            const targetBtn = actionButtons[focusedIdx];
            targetBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        }
    };
    const onScrollOrResize = (e: Event) => {
        const target = e.target as Node | null;
        if (target && (menu.contains(target) || (activeSubmenuEl && activeSubmenuEl.contains(target)))) {
            return;
        }
        closeEditorContextMenu();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);

    cleanupActiveListeners = () => {
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown, true);
        window.removeEventListener("resize", onScrollOrResize);
        window.removeEventListener("scroll", onScrollOrResize, true);
    };

    return true;
}

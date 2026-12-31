import type { EditorView, KeyBinding } from "@codemirror/view";

// 搜索面板（Ctrl+F、Ctrl-D 等）首屏用不到：第一次按到时才加载 @codemirror/search，之后同步执行。
// 按键与 @codemirror/search 的 searchKeymap 一一对应。
export type SearchModule = typeof import("@codemirror/search");
type SearchCommand =
    "openSearchPanel" | "findNext" | "findPrevious" | "selectSelectionMatches" | "gotoLine" | "selectNextOccurrence";

let loaded: SearchModule | undefined;
let loading: Promise<SearchModule> | undefined;

export function loadSearch(): Promise<SearchModule> {
    return (loading ??= import("@codemirror/search").then(
        (mod) => (loaded = mod),
        (error) => {
            // 网络失败不缓存，下次按键重试。
            loading = undefined;
            throw error;
        },
    ));
}

/** 模块已下载时直接返回，否则为 undefined */
export function loadedSearch(): SearchModule | undefined {
    return loaded;
}

/**
 * 已加载时与原命令完全相同；未加载时先拦下按键（避免浏览器自带的查找等默认行为），
 * 加载完再执行。无论哪条路径，执行前都会先调用 `install(view, mod)`，由它把搜索扩展装进编辑器。
 */
function lazy(install: (view: EditorView, mod: SearchModule) => void, name: SearchCommand) {
    return (view: EditorView) => {
        if (loaded) {
            install(view, loaded);
            return loaded[name](view);
        }
        loadSearch().then(
            (mod) => {
                if (!view.dom.isConnected) return;
                install(view, mod);
                mod[name](view);
            },
            () => undefined,
        );
        return true;
    };
}

export function createLazySearchKeymap(install: (view: EditorView, mod: SearchModule) => void): readonly KeyBinding[] {
    return [
        { key: "Mod-f", run: lazy(install, "openSearchPanel"), scope: "editor search-panel" },
        {
            key: "F3",
            run: lazy(install, "findNext"),
            shift: lazy(install, "findPrevious"),
            scope: "editor search-panel",
            preventDefault: true,
        },
        {
            key: "Mod-g",
            run: lazy(install, "findNext"),
            shift: lazy(install, "findPrevious"),
            scope: "editor search-panel",
            preventDefault: true,
        },
        // 面板只会在模块加载后出现；还没加载就没有面板可关，Escape 交给外层处理（例如退出编辑）。
        { key: "Escape", run: (view) => loaded?.closeSearchPanel(view) ?? false, scope: "editor search-panel" },
        { key: "Mod-Shift-l", run: lazy(install, "selectSelectionMatches") },
        { key: "Mod-Alt-g", run: lazy(install, "gotoLine") },
        { key: "Mod-d", run: lazy(install, "selectNextOccurrence"), preventDefault: true },
    ];
}

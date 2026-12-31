import { Compartment } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import type { search as cmSearch } from "@codemirror/search";
import { defineFeature, type EditorFeature } from "@pkmer/extension-core";
import { createLazySearchKeymap, type SearchModule } from "./lazy-search-keymap";

export { loadSearch } from "./lazy-search-keymap";
/** 即 `@codemirror/search` 里 `search()` 的配置 */
export type SearchConfig = NonNullable<Parameters<typeof cmSearch>[0]>;

/**
 * 搜索与跳转：Mod-F 搜索面板、F3 / Mod-G 查找下一个、Mod-D 选中下一个匹配、Mod-Alt-G 跳到某一行。
 * `@codemirror/search` 在第一次按到相关按键时才下载，下载后把搜索状态与面板装进编辑器；
 * `config` 即 `@codemirror/search` 里 `search()` 的配置（面板位置、大小写等）。
 */
export function search(config: SearchConfig = {}): EditorFeature {
    // 搜索状态与面板随模块一起延迟安装：模块下载完成前这个 Compartment 是空的。
    const compartment = new Compartment();
    const installed = new WeakSet<EditorView>();
    const install = (view: EditorView, mod: SearchModule) => {
        if (installed.has(view)) return;
        installed.add(view);
        view.dispatch({ effects: compartment.reconfigure(mod.search(config)) });
    };

    return defineFeature("search", {
        extension: [compartment.of([]), keymap.of(createLazySearchKeymap(install))],
    });
}

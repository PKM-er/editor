# @pkmer/editor

基于 CodeMirror 6 的所见即所得 Markdown 编辑器。需要 React 19 和支持 ESM、CSS 导入的前端构建工具（例如 Vite）。

```sh
npm install @pkmer/editor react@^19 react-dom@^19
```

```tsx
import PkmerEditor from "@pkmer/editor";
import "@pkmer/editor/theme.css"; // 可选：默认主题；宿主可提供自己的 CSS 变量
import "@pkmer/editor/styles.css";

export function App() {
    return <PkmerEditor defaultValue="# 你好\n\n- [ ] 示例" readonly={false} />;
}
```

默认包含工具栏以及标题、格式、列表、待办、表格、Callout、公式、图片等扩展。不需要让宿主 Tailwind 扫描 `node_modules`。传入 `extensions` 会替代默认配置；要在默认配置上追加扩展，可用 `useMemo(() => [...createDefaultExtensions(), myExtension], [myExtension])` 保持数组引用稳定。直接消费 `@pkmer/extension-*` 时，需显式导入所用模块的 `styles.css`（有该导出的模块），以及所依赖模块的样式。

| 入口 | 用途 |
| --- | --- |
| `@pkmer/editor` | 默认编辑器、`createDefaultExtensions`、核心类型和工具 |
| `@pkmer/editor/host` | `configureEditorHost`：接入宿主的历史格式、图片预览和语言设置 |
| `@pkmer/editor/types` | 编辑器的 props、ref、metadata 类型与 `ToastType` |
| `@pkmer/editor/readonly` | `MarkdownReadonlyView`，把 Markdown 渲染为只读 HTML |
| `@pkmer/editor/markdown-metadata` | 标签、图片、书签、待办等元数据工具 |
| `@pkmer/editor/constants/tag` | 标签语法正则 |
| `@pkmer/editor/md-to-html`、`@pkmer/editor/html-to-md` | Markdown 和 HTML 转换 |
| `@pkmer/editor/ai-autocomplete` | 可选的 AI 补全扩展，需传入宿主的请求回调 |

纯 Markdown 无需调用 `configureEditorHost` 即可使用。宿主可在渲染前配置 `toMarkdown` / `fromMarkdown` 以适配存储格式、通过 `previewImage` 处理图片预览，以及通过 `resolveLocale` 接入语言设置。

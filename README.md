# @pkmer/editor

基于 CodeMirror 6 的所见即所得 Markdown 编辑器。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/cm/` | 核心：CM6 扩展、Live Preview、块内编辑器 widget（表格 / Callout / 公式 / 图片 / iframe）、工具栏与菜单、粘贴上传、AI 补全、流式写入 |
| `src/lib/` | Markdown ↔ HTML 转换（unified / turndown） |
| `src/ui/` | 编辑器自带的基础 UI 原语（基于 Radix），不对外暴露 |
| `src/host/` | 宿主适配接口 `configureEditorHost` |
| `src/constants/` | 编辑器识别的 Markdown 方言常量（`#tag` 正则） |
| `playground/` | 本地调试页（含示例宿主主题） |
| `tests/`、`src/**/__tests__/` | 单元测试 |

## 入口（exports）

| 子路径 | 内容 |
| --- | --- |
| `.` | `<PkmerEditor />` 组件（默认导出）、右键菜单注册表、Markdown 元数据工具、`configureEditorHost` 与类型 |
| `./host` | 仅宿主适配接口（轻量，适合在应用启动处引入） |
| `./types` | 公共类型 |
| `./constants/tag` | `#tag` 正则 |
| `./markdown-metadata` | 标签 / 图片 / 书签 / 任务提取与任务切换 |
| `./md-to-html`、`./html-to-md` | 按需加载的 HTML 转换器 |
| `./ai-autocomplete` | AI 自动补全的类型与运行时 |
| `./toolbar-button` | 工具栏图标按钮（宿主自定义工具栏时使用） |
| `./styles.css` | 编辑器样式 |

## 宿主接入清单

1. **样式**：源码里使用了 Tailwind 工具类，需要把本包的 `src/**/*.{ts,tsx}` 纳入宿主 Tailwind 的扫描范围，并由宿主的全局样式提供主题 CSS 变量（token 名称见 `tailwind.config.ts`，示例取值见 `playground/tokens.css`）。
2. **宿主适配**：编辑器不认识宿主的数据格式、全局事件与语言存储。宿主需要在渲染任何编辑器之前调用一次 `configureEditorHost`：

   ```ts
   import { configureEditorHost } from "@pkmer/editor/host";

   configureEditorHost({
       // 历史 ProseMirror JSON / MarkdownSnapshot → Markdown
       toMarkdown: normalizeToMarkdown,
       // getJSON() 的返回值
       fromMarkdown: createMarkdownSnapshotPayload,
       // 双击图片时打开灯箱等界面
       previewImage: ({ images, currentIndex }) => openLightbox(images, currentIndex),
       // 当前语言；返回空值时回退到 <html lang> / navigator.language
       resolveLocale: () => i18n.language,
   });
   ```

   未接入时：只接受 Markdown 字符串与 `{ format: "markdown", markdown }` 快照，其余内容视为空；`getJSON()` 返回 Markdown 快照；图片预览不做任何事；语言取 `<html lang>`，其次 `navigator.language`。
3. **测试**：宿主的测试环境也要引入同一份适配（thino-web 通过 vitest 的 `setupFiles` 完成）。

## 开发

```bash
pnpm dev        # playground（playground/）
pnpm test       # vitest
pnpm typecheck  # tsc --noEmit
pnpm build      # 类型检查 + 构建 playground
```

## 尚未完成

- **独立样式表**：`src/index.css` 仍由宿主的构建管线编译，并带着 `@tailwind base` 与少量全局规则；产出带作用域的 `styles.css` 是下一步。
- **库构建**：`exports` 目前直接指向源码（monorepo 内消费源码），发布到 npm 前需要产出 `dist` 并切换入口。
- **CodeMirror 依赖**：`@codemirror/*` 目前是 `dependencies`，对外发布时应改为 `peerDependencies`，避免出现两份 CodeMirror。

# Pkmer Editor

基于 CodeMirror 6 的所见即所得 Markdown 编辑器。npm 用户请看 [接入指南](packages/editor/README.md)。

| 路径 | 用途 |
| --- | --- |
| `packages/editor` | npm 入口 `@pkmer/editor`，预装常用 Markdown 扩展和工具栏 |
| `packages/core`、`packages/extension-*` | 可独立使用的编辑器核心和功能扩展 |
| `packages/{md-to-html,html-to-md,readonly-view,ui}` | 转换器、只读视图和 UI 基础组件 |
| `packages/tailwind` | 私有构建预设，不发布 |
| `playground`、`tests` | 示例应用和跨包测试，不发布 |

## 开发

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build           # 类型检查、构建所有库、用 dist 构建 playground
```

## 发布

根包和 Tailwind 预设都是 `private`。编辑器及可发布扩展首发使用同一个版本；需要更新内部依赖时应一起更新对应的版本。保留 `workspace:*`，由 `pnpm pack` / `pnpm publish` 把它转换为发布版本。不要在仓库根执行 `npm publish`，也不要用 `npm pack` 代替子包的 `pnpm pack`。

```sh
pnpm typecheck
pnpm test
pnpm build:packages
pnpm --filter @pkmer/editor pack --pack-destination "/absolute/path/to/staging"
```

打包前会校验 `exports` 指向的文件是否存在。首发应在 workspace 外用 tarball 验证 React 项目的安装、类型检查和浏览器构建。发布 registry 已固定为 npm 官方源。确认 `@pkmer` scope 的发布权限及版本后，在干净的发布分支运行：

```sh
pnpm --filter "./packages/**" -r publish --access public
```

该命令发布非私有子包，首次必须发布入口所依赖的内部包，不能只上传 `@pkmer/editor`。发布前还应由维护者确认许可证并补充相应的 `LICENSE` 文件与 `license` 字段。

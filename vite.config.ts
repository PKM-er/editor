import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { packageAliases } from "./scripts/workspace-aliases.mjs";

// 这是 playground 的配置。库源码在 packages/，由 scripts/build-package.mjs 构建。
// 路径均相对 root（playground/）解析，避免依赖 cwd。
export default defineConfig(({ command }) => ({
    root: "playground",
    cacheDir: "../node_modules/.vite",
    plugins: [react()],
    resolve: {
        // 开发时直接消费各包源码（样式由 playground 的 Tailwind 现场编译）；构建时用各包的 dist。
        alias: command === "serve" ? packageAliases() : [],
    },
    build: {
        outDir: resolve("dist"),
        emptyOutDir: true,
    },
    optimizeDeps: {
        include: ["@codemirror/state", "@codemirror/view", "@codemirror/lang-markdown"],
    },
}));

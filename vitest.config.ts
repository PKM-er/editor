import { defineConfig } from "vitest/config";
import { packageAliases } from "./scripts/workspace-aliases.mjs";

export default defineConfig({
    test: {
        // 使用 jsdom 模拟浏览器环境
        environment: "jsdom",
        globals: true,
        include: ["packages/*/src/**/*.{test,spec}.{ts,tsx}", "tests/**/*.{test,spec}.{ts,tsx}"],
        setupFiles: ["./tests/setup/env.ts"],
    },
    resolve: {
        // 测试直接跑各包源码
        alias: packageAliases(),
    },
});

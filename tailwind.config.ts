import type { Config } from "tailwindcss";
import preset from "@pkmer/extension-tailwind";

/**
 * playground 用的 Tailwind 配置：在共享预设上扫描全部包源码和 playground。
 *
 * 各包发布时用各自的 tailwind.config.ts（只扫描本包 src）把工具类编译进 dist/styles.css。
 */
const config = {
    presets: [preset],
    content: ["./packages/*/src/**/*.{ts,tsx}", "./playground/**/*.{ts,tsx}"],
} satisfies Config;

export default config;

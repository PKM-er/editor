import type { Config } from "tailwindcss";
import preset from "@pkmer/extension-tailwind";

const config = {
    presets: [preset],
    // 只扫描本包源码，把这里用到的工具类编译进 dist/styles.css。
    content: ["./src/**/*.{ts,tsx}"],
    // 全局 preflight 会污染宿主页面，关掉；base 层里只保留 src/preflight.css 这份限定在 .pkmer-editor-root 内的重置。
    corePlugins: { preflight: false },
} satisfies Config;

export default config;

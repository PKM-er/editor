import type { Config } from "tailwindcss";
import preset from "@pkmer/extension-tailwind";

// 只扫描本包源码，把这里用到的工具类编译进 dist/styles.css。
const config = {
    presets: [preset],
    content: ["./src/**/*.{ts,tsx}"],
} satisfies Config;

export default config;

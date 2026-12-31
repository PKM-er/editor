// 在某个包目录下运行：打包 ESM + d.ts；存在 src/styles.css 时再编译样式到 dist/styles.css。
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "tsup";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

await build({
    entry: ["src/index.{ts,tsx}"],
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: true,
    tsconfig: resolve(root, "tsconfig.package.json"),
    external: ["*.css"],
});

if (existsSync("src/styles.css")) {
    const require = createRequire(import.meta.url);
    const tailwindCli = require.resolve("tailwindcss/lib/cli.js");
    execFileSync(
        process.execPath,
        [tailwindCli, "-c", "tailwind.config.ts", "-i", "src/styles.css", "-o", "dist/styles.css", "--minify"],
        { stdio: "inherit" },
    );
}

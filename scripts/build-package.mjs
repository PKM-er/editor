// Build the public ESM and declaration entries declared by the current package.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "tsup";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { exports } = JSON.parse(readFileSync("package.json", "utf8"));
const entry = {};
for (const { import: output } of Object.values(exports).filter((value) => typeof value === "object")) {
    const name = output.slice("./dist/".length, -".js".length);
    const input = [`src/${name}.ts`, `src/${name}.tsx`].find(existsSync);
    if (!input) throw new Error(`Missing source for ${output}`);
    entry[name] = input;
}

await build({
    entry,
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: true,
    tsconfig: resolve(root, "tsconfig.package.json"),
});

for (const output of Object.values(exports).filter((value) => typeof value === "string" && value.endsWith(".css"))) {
    const input = output.replace("./dist/", "src/");
    if (output === "./dist/styles.css" && existsSync("tailwind.config.ts")) {
        const require = createRequire(import.meta.url);
        const tailwindCli = require.resolve("tailwindcss/lib/cli.js");
        execFileSync(
            process.execPath,
            [tailwindCli, "-c", "tailwind.config.ts", "-i", input, "-o", output, "--minify"],
            { stdio: "inherit" },
        );
    } else {
        // The facade's stylesheet imports precompiled dependency styles; no consumer Tailwind is needed.
        copyFileSync(input, output);
    }
}

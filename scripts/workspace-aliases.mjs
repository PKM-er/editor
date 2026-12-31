// Playground/Vitest resolve the same public entries to source during workspace development.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** @returns {{ find: string; replacement: string }[]} */
export function packageAliases() {
    if (!existsSync("packages")) return [];
    return readdirSync("packages").flatMap((dir) => {
        const pkgPath = resolve("packages", dir, "package.json");
        if (!existsSync(pkgPath)) return [];
        const { name, exports } = JSON.parse(readFileSync(pkgPath, "utf8"));
        // Subpaths must precede the package root, which also matches name/*.
        return Object.keys(exports).sort((a, b) => b.length - a.length).flatMap((subpath) => {
            const output = typeof exports[subpath] === "string" ? exports[subpath] : exports[subpath].import;
            if (!output?.startsWith("./dist/")) return [];
            const source = output.replace("./dist/", "src/");
            const candidates = source.endsWith(".js") ? [source.replace(/\.js$/, ".ts"), source.replace(/\.js$/, ".tsx")] : [source];
            const replacement = candidates.map((file) => resolve("packages", dir, file)).find(existsSync);
            return replacement ? [{ find: subpath === "." ? name : `${name}/${subpath.slice(2)}`, replacement }] : [];
        });
    });
}

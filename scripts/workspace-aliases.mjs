// 仓库内开发（playground dev、vitest）直接消费各包源码，不需要先构建；发布产物走各包 exports 的 dist。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** @returns {{ find: string; replacement: string }[]} 顺序很重要：styles.css 的别名要排在包入口之前 */
export function packageAliases() {
    if (!existsSync("packages")) return [];
    const entries = readdirSync("packages").flatMap((dir) => {
        const pkgPath = resolve("packages", dir, "package.json");
        if (!existsSync(pkgPath)) return [];
        const name = JSON.parse(readFileSync(pkgPath, "utf8")).name;
        const entry = ["src/index.ts", "src/index.tsx"].map((file) => resolve("packages", dir, file)).find((file) => existsSync(file));
        const style = resolve("packages", dir, "src/styles.css");
        return [
            { find: `${name}/styles.css`, replacement: style, when: existsSync(style) },
            { find: name, replacement: entry, when: existsSync(entry) },
        ];
    });
    return entries.filter((entry) => entry.when).map(({ find, replacement }) => ({ find, replacement }));
}

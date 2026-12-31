// pnpm pack/publish calls this before creating the tarball. Fail instead of shipping incomplete dist.
import { readFileSync, statSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const targets = Object.values(manifest.exports).flatMap((entry) => typeof entry === "string" ? [entry] : Object.values(entry));
const missing = targets.filter((target) => !target.startsWith("./dist/") || !statSync(target, { throwIfNoEntry: false })?.isFile());
if (missing.length) {
    throw new Error(`${manifest.name}: invalid or missing package exports (${missing.join(", ")}). Run pnpm build:packages first.`);
}

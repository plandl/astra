// Use unreleased builds without changing the lockfile. Copy the distributions
// so that esbuild still sees @plandl/... paths in the viewer hooks.
import { cp, readFile, lstat } from "node:fs/promises";
import { resolve } from "node:path";

const [core, render] = process.argv.slice(2);
if (!core || !render) throw Error("npm run try -- <plandl> <plandl-render>");
const packages = [
  [core, "core", "core"],
  [render, "renderer", "svg"],
  [render, "renderer-3d", "3d"],
  [render, "viewer", "viewer"],
];
for (const [root, module, name] of packages) {
  const src = resolve(root, "modules", module);
  const dst = resolve("node_modules/@plandl", name);
  const meta = JSON.parse(await readFile(resolve(src, "package.json")));
  if (meta.name !== "@plandl/" + name || !(await lstat(dst)).isDirectory())
    throw Error("Check the local package and run npm ci first for " + name);
  await readFile(resolve(src, "dist/index.js"));
}
for (const [root, module, name] of packages)
  await cp(resolve(root, "modules", module, "dist"), resolve("node_modules/@plandl", name, "dist"), { recursive: true });

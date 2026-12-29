// Temporary backport of plandl/plandl#18 to the three pinned 0.15.4
// packages. Drop this file and the install hook after the coordinated release.
// Patch only those exact builds, including the Basic viewer and SVG floor plan.
import { readFile, writeFile } from "node:fs/promises";

for (const [pkg, file, from, to] of [
  [
    "core",
    "types",
    '"FIELD", "FOREST", "NEIGHBOUR"',
    '"FIELD", "FOREST", "CLIFF", "NEIGHBOUR"',
  ],
  [
    "core",
    "parser/parser",
    "a field, a forest or a neighbour",
    "a field, a forest, a cliff or a neighbour",
  ],
  [
    "3d",
    "scene",
    'FIELD: "soil", FOREST:',
    'FIELD: "soil", CLIFF: "stone", FOREST:',
  ],
  [
    "svg",
    "index",
    'FIELD: \'fill="#fefcbf" stroke="none"\',',
    'FIELD: \'fill="#fefcbf" stroke="none"\',\n    CLIFF: \'fill="#aabaca" stroke="none"\',',
  ],
]) {
  const root = new URL("./node_modules/@plandl/" + pkg + "/", import.meta.url);
  const { version } = JSON.parse(await readFile(new URL("package.json", root)));
  if (version !== "0.15.4") continue;
  const path = new URL("dist/" + file + ".js", root);
  const current = await readFile(path, "utf8");
  if (current.includes(to)) continue;
  if (!current.includes(from)) throw Error("Check cliff support in " + path);
  await writeFile(path, current.replace(from, to));
}

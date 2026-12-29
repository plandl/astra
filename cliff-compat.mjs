// Temporary backport of plandl/plandl#18 and #21 to the three pinned 0.15.4
// packages. Drop this file and the install hook after the coordinated release.
// Patch only those exact builds, including the Basic viewer and SVG floor plan.
import { readFile, writeFile } from "node:fs/promises";

for (const [pkg, file, from, to] of [
  [
    "core",
    "types",
    /"FIELD", "FOREST", (?:"CLIFF", )?"NEIGHBOUR"/,
    '"FIELD", "FOREST", "CLIFF", "BEACH", "NEIGHBOUR"',
  ],
  [
    "core",
    "parser/parser",
    /a field, a forest(?:, a cliff)? or a neighbour/,
    "a field, a forest, a cliff, a beach or a neighbour",
  ],
  [
    "3d",
    "scene",
    /FIELD: "soil", (?:CLIFF: "stone", )?FOREST:/,
    'FIELD: "soil", CLIFF: "stone", BEACH: "sand", FOREST:',
  ],
  [
    "svg",
    "index",
    /FIELD: 'fill="#fefcbf" stroke="none"',(?:\s*CLIFF: 'fill="#aabaca" stroke="none"',)?/,
    `FIELD: 'fill="#fefcbf" stroke="none"',
    CLIFF: 'fill="#aabaca" stroke="none"',
    BEACH: 'fill="#78cbd4" stroke="none"',`,
  ],
  [
    "svg",
    "index",
    "${polygon(beyondBand(edge), frame, BEYOND_FILL[edge.beyond])}",
    '${polygon(beyondBand(edge), frame, BEYOND_FILL[edge.beyond])}${edge.beyond === "BEACH" ? polygon(beyondBand(edge, 1480), frame, \'fill="#efffff" stroke="none"\') + polygon(beyondBand(edge, 1320), frame, \'fill="#f3d594" stroke="none"\') : ""}',
  ],
  [
    "3d",
    "viewer",
    "water: { colour:",
    'sand: { colour: "#e7cb96", roughness: 0.96 },\n    water: { colour:',
  ],
  [
    "3d",
    "scene",
    "material: beyondMaterial[edge.beyond],",
    `material: beyondMaterial[edge.beyond],
             parts: edge.beyond === "BEACH" ? ["sand", "water"].map((material, i) => {
                 const at = (p, t) => ({x:p.x + out.x*t, y:p.y + out.y*t});
                 const a = i ? .44 : 0, b = i ? 1 : .44;
                 return {material, bottom:-SLAB_THICKNESS-20, top:i ? -35 : -20,
                     footprint:anticlockwise([at(edge.start,a),at(edge.end,a),at(edge.end,b),at(edge.start,b)])};
             }) : undefined,`,
  ],
]) {
  const root = new URL("./node_modules/@plandl/" + pkg + "/", import.meta.url);
  const { version } = JSON.parse(await readFile(new URL("package.json", root)));
  if (version !== "0.15.4") continue;
  const path = new URL("dist/" + file + ".js", root);
  const current = await readFile(path, "utf8");
  // Linked development builds may already draw the two-part shore.
  if (current.includes(to) || current.includes('if (edge.beyond === "BEACH")'))
    continue;
  const updated = current.replace(from, to);
  if (updated === current) throw Error("Check surroundings support in " + path);
  await writeFile(path, updated);
}

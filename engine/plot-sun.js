import { buildScene } from "./drawing-scene.js";
import { fenceParts } from "./garden.js";

// Work in the same plan millimetres as the 3D solids. Project each face
// along the light ray onto the lawn. Consistent winding gives one shadow
// across overlapping faces, with no dark seams between pieces of a roof.
function polygon(points) {
  if (points.length < 3) return "";
  let area = 0,
    prev = points.at(-1);
  for (const p of points) {
    area += prev.x * p.y - p.x * prev.y;
    prev = p;
  }
  if (Math.abs(area) < 1) return "";
  const ring = area > 0 ? points : [...points].reverse();
  return (
    "M" +
    ring.map((p) => Math.round(p.x) + "," + Math.round(p.y)).join(" ") +
    "Z"
  );
}

export function groundShadows(model, sun) {
  if (sun.z <= 0) return "";
  const grade = model.solids.find((s) => s.material === "lawn")?.top ?? 0;
  const project = ({ x, y }, z) => {
    const drop = Math.max(0, z - grade) / Math.max(0.001, sun.z);
    return { x: x - sun.x * drop, y: y - sun.y * drop };
  };
  let path = "";
  // The compiler represents open fences as transparent sheets. Project
  // their individual rails so an open frontage admits stripes of sunlight.
  const casters = model.solids.flatMap((s) =>
    s.material === "railing" && s.id.startsWith("fence:")
      ? fenceParts(s, "Modern").map((part) => ({ ...s, ...part }))
      : s,
  );
  for (const s of casters) {
    if (s.top <= grade) continue;
    const tree = s.material === "foliage";
    if (s.kind === "roof" && s.surfaces?.length) {
      for (const { positions: a } of s.surfaces) {
        for (let i = 0; i + 8 < a.length; i += 9)
          path += polygon(
            [i, i + 3, i + 6].map((j) =>
              project({ x: a[j], y: a[j + 1] }, a[j + 2]),
            ),
          );
      }
      continue;
    }
    if (
      !tree &&
      ![
        "roof",
        "carport-roof",
        "wall",
        "post",
        "railing",
        "window",
        "door",
      ].includes(s.kind) &&
      !s.id.endsWith(":trunk")
    )
      continue;
    // A canopy narrows towards its crown. Keep daylight below the branches.
    const ring = s.footprint;
    const base = tree ? (s.top + s.bottom) / 2 : s.bottom;
    const low = ring.map((p) => project(p, base));
    const high = ring.map((p) => project(p, s.top));
    if (tree) {
      const x = high.reduce((sum, p) => sum + p.x, 0) / high.length;
      const y = high.reduce((sum, p) => sum + p.y, 0) / high.length;
      for (const p of high) {
        p.x = x + (p.x - x) * 0.46;
        p.y = y + (p.y - y) * 0.46;
      }
    }
    path += polygon(low) + polygon(high);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      path += polygon([low[i], low[j], high[j], high[i]]);
    }
  }
  return path;
}

export function plotLight(model, sun) {
  const daylight = Math.min(1, Math.max(0, sun.z * 8));
  return {
    warmth: 0.24 * daylight,
    night: (0.34 * (1 - daylight)).toFixed(3),
    shade: 0.31 * daylight,
    shadows: groundShadows(model, sun),
  };
}

// Apply a single wash across the plot, including paths and placed terraces.
// Mask out the floors so the window study remains legible on every storey.
export function lightPlot(svg, plan, sun, level) {
  if (!plan.plot) return svg;
  // The SVG renderer emits one band for each marked edge, in plan order.
  // Annotate each sheet independently so upper floors use the same side.
  const edges = plan.plot.edges.filter((e) => e.beyond);
  let i = 0;
  svg = svg.replaceAll('<g class="plandl-beyond"', () => {
    const edge = edges[i++];
    return (
      '<g class="plandl-beyond" role="button" tabindex="0" aria-label="Change surroundings on edge ' +
      edge.index +
      '" data-edge="' +
      edge.index +
      '"'
    );
  });
  if (!sun) return svg;
  const origin = svg.match(
    /class="plandl-land"><polygon points="([-\d.]+),([-\d.]+)/,
  );
  if (!origin) return svg;
  const { points, bounds: b } = plan.plot;
  const dx = Number(origin[1]) - points[0].x;
  const dy = Number(origin[2]) + points[0].y;
  const model = buildScene(plan);
  const ground = model.groundStorey ?? 0;
  const floors = model.solids.filter(
    (s) => s.kind === "slab" && s.material === "floor",
  );
  // A double-height void on a loft sheet still looks into the house.
  const rooms = floors
    .filter((s) => s.storey === level || s.storey === ground)
    .map((s) => polygon(s.footprint))
    .join("");
  const land = polygon(points);
  const { warmth, night, shade, shadows } = plotLight(model, sun);
  const overlay = `<g class="astra-plot-sun" pointer-events="none" transform="translate(${dx} ${dy}) scale(1 -1)">
    <mask id="plandl-yard" maskUnits="userSpaceOnUse" x="${b.minX}" y="${b.minY}" width="${b.maxX - b.minX}" height="${b.maxY - b.minY}">
      <path fill="white" d="${land}"/><path fill="black" d="${rooms}"/>
    </mask>
    <g mask="url(#plandl-yard)">
      <path fill="#ffcc55" opacity="${warmth}" d="${land}"/>
      <path fill="#263967" opacity="${night}" d="${land}"/>
      <path fill="#203560" opacity="${shade}" d="${shadows}"/>
    </g>
  </g>`;
  return svg.replace("</svg>", overlay + "</svg>");
}

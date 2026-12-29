import { allocatedEdge } from "./neighbourhood/layout.js";
// Only edit the PlanDL "beyond" property. Preserve fence types, labels,
// authored defaults and unrelated buildings when replacing a gallery plot.
export const scenery = {
  NEIGHBOUR: "Neighbour",
  FOREST: "Forest",
  FIELD: "Field",
  CLIFF: "Mountains",
  BEACH: "Beach",
  ROAD: "Road",
  FOOTPATH: "Footpath",
};
export function withScenery(source, changes) {
  if (!changes.size) return source;
  const doc = JSON.parse(source);
  const plot = doc[Object.keys(doc).find((k) => k.startsWith("plot:"))];
  if (!plot) return source;
  for (const [index, type] of changes) {
    if (
      !Number.isInteger(index) ||
      index < 1 ||
      index > plot.points.length ||
      !Object.hasOwn(scenery, type)
    )
      continue;
    const entry = Object.keys(plot).find(
      (k) =>
        (k === "fence" || k.startsWith("fence:")) && plot[k]?.edge === index,
    );
    if (entry) plot[entry].beyond = type.toLowerCase();
    else {
      let n = index;
      while (Object.hasOwn(plot, "fence:" + n)) n++;
      plot["fence:" + n] = { edge: index, beyond: type.toLowerCase() };
    }
  }
  return JSON.stringify(doc);
}

export function accessReason(plan, edge, type) {
  if (type === edge.beyond || type === "ROAD") return "";
  const gates = plan.plot.gates.filter((g) => g.edge === edge.index);
  if (
    gates.some((g) =>
      plan.paths?.some(
        (p) =>
          (p.from === g.name || p.to === g.name) &&
          plan.sockets?.some(
            (s) =>
              (s.type === "CARPORT" || s.type === "GARAGE") &&
              (s.name === p.from || s.name === p.to),
          ),
      ),
    )
  )
    return "The driveway needs a road here.";
  if (gates.length && type !== "FOOTPATH")
    return "The gate needs a road or footpath here.";
  return "";
}

// Choose the nearest fence segment outside the property, including corners.
// Geometry in the renderer is in metres. PlanDL stores its points in mm.
export function edgeAt(plot, { x, y }) {
  x *= 1000;
  y *= 1000;
  let inside = false,
    best = Infinity,
    hit;
  for (const edge of plot.edges) {
    const { start: a, end: b, length } = edge;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    if (a.y > y !== b.y > y && x < a.x + (dx * (y - a.y)) / dy)
      inside = !inside;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (length * length)),
    );
    const d = Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
    if (d < best) {
      best = d;
      hit = edge;
    }
  }
  if (!inside && best > 80 && best < 32000)
    return allocatedEdge(plot, x, y) ?? hit;
}

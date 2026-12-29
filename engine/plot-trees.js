import {
  neighbourhoodLayout,
  isStreet,
  fits,
  strip as lotStrip,
} from "./neighbourhood/layout.js";
import { placeNeighbours } from "./neighbour-house.js";
import { band, rectangle } from "@plandl/core/geometry";

// Site geometry is in millimetres. The edge frames and tree specs below are
// in metres, with positive depth on the far side of the fence.
export function frame(edge) {
  const { start, end, length, inward, beyond } = edge;
  const l = length / 1000,
    dx = (end.x - start.x) / length,
    dy = (end.y - start.y) / length;
  const at = (u, d) => ({
    x: start.x / 1000 + dx * u - inward.x * d,
    y: start.y / 1000 + dy * u - inward.y * d,
  });
  const density = beyond === "FOREST" ? 1 : beyond === "NEIGHBOUR" ? 0.5 : 0;
  return {
    edge,
    l,
    dx,
    dy,
    at,
    target: Math.ceil(l * density),
    trees: [],
    garden: [],
  };
}

// Signed distance to a simple polygon, positive inside. Checking the whole
// outline matters at oblique corners and across the notch in a concave plot.
function distance({ x, y }, ring) {
  let inside = false,
    best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const crosses = a.y > y !== b.y > y;
    if (crosses && x < a.x + (dx * (y - a.y)) / dy) inside = !inside;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)),
    );
    best = Math.min(best, (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2);
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}

const metres = (ring) => ring.map(({ x, y }) => ({ x: x / 1000, y: y / 1000 }));

export function plotTrees(plan, model) {
  const { plot } = plan;
  if (!plot) return [];
  const sides = plot.edges.map(frame),
    boundary = metres(plot.points);
  placeNeighbours(sides, plot);
  const zones = neighbourhoodLayout(plot);
  const reserved = [];
  for (const { edge, l, lot, at } of sides) {
    const strip = (a, b, near, far) =>
      reserved.push([at(a, near), at(b, near), at(b, far), at(a, far)]);
    if (isStreet(edge) || edge.beyond === "CLIFF" || edge.beyond === "FIELD")
      for (const piece of zones.get(edge.index).pieces)
        reserved.push(metres(piece));

    if (lot) {
      strip(lot.u - lot.span / 2, lot.u + lot.span / 2, lot.near, lot.far);
      if (lot.walk)
        strip(lot.walk.from, lot.walk.to, lot.walk.d - 0.65, lot.walk.d + 0.65);
    }
  }
  // Include empty building pads, carports and pool decks as well as houses.
  for (const { bounds } of plan.sockets ?? []) {
    const { minX, maxX, minY, maxY } = bounds;
    reserved.push(metres(rectangle(minX, minY, maxX, maxY)));
  }
  for (const s of model.solids)
    if (
      s.id.startsWith("path:") ||
      s.kind === "roof" ||
      s.kind === "carport-roof"
    )
      reserved.push(metres(s.footprint));
  for (const hole of model.groundHoles ?? []) reserved.push(metres(hole));
  for (const f of plan.furniture) {
    if (f.prefix) continue;
    reserved.push(metres(f.footprint));
    for (const c of f.clearance) reserved.push(metres(c.area));
  }
  // Leave room to approach each entrance and swing the gate inwards.
  for (const { x, y, width, out, id } of model.entrances) {
    const back = id.startsWith("gate@") ? -Math.max(3000, width / 2) : 0;
    const along = (d) => ({ x: x + d * out.x, y: y + d * out.y });
    reserved.push(metres(band(along(back), along(4500), width / 2 + 600)));
  }

  const lawn = model.solids
    .filter((s) => s.id.startsWith("plot:"))
    .map((s) => metres(s.footprint));
  const planted = [];
  // Divide the detail budget by frontage so a long first edge cannot
  // consume it all. A woodland edge gets twice the density of a garden.
  const demand = sides.reduce((sum, side) => sum + side.target, 0);
  const scale = demand > 56 ? 56 / demand : 1;
  let quota = 0;
  // Aim for one tree per 50 m² of garden, counting the authored trees first.
  let remaining = Math.min(
    10,
    Math.ceil(plot.gardenArea / 50_000_000) - model.trees.length,
  );
  for (const { edge, l, at, target, trees, garden } of sides) {
    const forest = edge.beyond === "FOREST";
    let seed = 203 + edge.index * 12347;
    const rand = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function plant(u, d, h, r, draw) {
      const p = at(u, d);
      if (
        d > 0 &&
        !fits(
          zones.get(edge.index),
          lotStrip(
            edge,
            (u - r) * 1000,
            (u + r) * 1000,
            (d - r) * 1000,
            (d + r) * 1000,
          ),
        )
      )
        return;
      // The leaf cards extend beyond the tips of the branches.
      const margin = 1.35 * r + 0.12;
      if (
        (d < 0 ? 1 : -1) * distance(p, boundary) < margin ||
        (d < 0 && !lawn.some((piece) => distance(p, piece) >= 0)) ||
        reserved.some((ring) => distance(p, ring) > -margin) ||
        planted.some(
          (t) =>
            Math.hypot(t.x - p.x, t.y - p.y) <
            (forest && d > 0 ? 0.72 * (t.r + r) : t.r + r + 0.35),
        )
      )
        return;
      // The undulating forest floor blends down to the common lawn.
      const z = d < 0 ? 0 : forest ? model.ground / 1000 - 0.01 : -0.02;
      const tree = {
        ...p,
        z,
        h,
        r,
        base: h * 0.31,
        draw,
        setting: d > 0 && forest ? "forest" : "garden",
      };
      planted.push(tree);
      (d < 0 ? garden : trees).push(tree);
    }
    if (target) {
      const count = Math.round(quota + target * scale) - Math.round(quota);
      quota += target * scale;
      for (let i = 0; i < count * 10 && trees.length < count; i++) {
        const u = rand() * l;
        // Scatter small trees by the fence, taller crowns between and
        // behind the roofs. Keep the field and road frontages open.
        const d = forest
          ? 1.9 +
            rand() ** 1.4 *
              (17 +
                4.5 * Math.sin(u * 0.32 + edge.index) +
                2.8 * Math.cos(0.59 * u))
          : i % 5 === 0
            ? 14 + rand() * 12
            : i % 3
              ? 1.8 + rand() * 1.3
              : 4 + rand() * 6.5;
        const h = 3.5 + (forest ? Math.min(12, d) : d) * 0.3 + rand() * 3.5;
        const r = Math.min(2.6, h * (0.21 + rand() * 0.05));
        plant(u, d, h, r, rand());
      }
    }
    if (remaining <= 0 || edge.beyond === "ROAD" || edge.beyond === "FOOTPATH")
      continue;
    const count = Math.min(remaining, 4, Math.ceil(l / 10));
    for (let i = 0; i < 36 * count && garden.length < count; i++) {
      const h = 2.9 + rand() * 2.5;
      const r = h * (0.22 + rand() * 0.05);
      plant(rand() * l, -(1.4 * r + 0.25 + rand() * 1.8), h, r, rand());
    }
    remaining -= garden.length;
  }
  return sides;
}

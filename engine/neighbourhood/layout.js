import {
  anticlockwise,
  area,
  clipConvex,
  convexPieces,
  subtractConvex,
} from "@plandl/core/geometry";

// One plan-space subdivision for all scenery, in PlanDL millimetres.
// Each strip is clipped against the actual property and the finite strips
// beside it. A point in a shared strip belongs to the nearer fence, including
// opposite sides of a notch. Geometry and motion use the same allocation.
export const gardenDepth = 28;
export const isStreet = (e) => e.beyond === "ROAD" || e.beyond === "FOOTPATH";
const depths = {
  ROAD: 10400,
  FOOTPATH: 3000,
  FIELD: 25000,
  FOREST: 28000,
  NEIGHBOUR: gardenDepth * 1000,
  CLIFF: 39000,
  BEACH: 32000,
};
const layouts = new WeakMap();
export const atEdge = (edge, u, d) => ({
  x:
    edge.start.x +
    ((edge.end.x - edge.start.x) * u) / edge.length -
    edge.inward.x * d,
  y:
    edge.start.y +
    ((edge.end.y - edge.start.y) * u) / edge.length -
    edge.inward.y * d,
});
export function strip(e, a, b, near, far) {
  return anticlockwise([
    atEdge(e, a, near),
    atEdge(e, b, near),
    atEdge(e, b, far),
    atEdge(e, a, far),
  ]);
}
const depth = (e, p) =>
  (e.start.x - p.x) * e.inward.x + (e.start.y - p.y) * e.inward.y;
const along = (e, p) =>
  ((p.x - e.start.x) * (e.end.x - e.start.x) +
    (p.y - e.start.y) * (e.end.y - e.start.y)) /
  e.length;
const overlap = (a, b) => area(clipConvex(a, b)) > 1;
// All allocated polygons are convex and anticlockwise.
export function allocatedEdge(plot, x, y) {
  for (const zone of neighbourhoodLayout(plot).values())
    if (
      zone.pieces.some((p) =>
        p.every((a, i) => {
          const b = p[(i + 1) % p.length];
          return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= -0.001;
        }),
      )
    )
      return zone.edge;
}
const dot = (a, b) => a.x * b.x + a.y * b.y;

// Extrude the first obstruction outwards. Cutting out just the property
// would leave a second, disconnected street behind the opposite wing.
function shadow(edge, ring, reach) {
  const points = ring
    .map((p) => ({ u: along(edge, p), d: depth(edge, p) }))
    .sort((a, b) => a.u - b.u || a.d - b.d);
  const chain = [];
  for (const c of points) {
    while (chain.length >= 2) {
      const a = chain.at(-2),
        b = chain.at(-1);
      if ((b.u - a.u) * (c.d - a.d) > (c.u - a.u) * (b.d - a.d)) break;
      chain.pop();
    }
    chain.push(c);
  }
  chain.push({ u: points.at(-1).u, d: reach }, { u: points[0].u, d: reach });
  // A coincident end at the far edge would make a zero-length cutting
  // line, leaving a second copy of the entire subject in subtractConvex.
  return anticlockwise(
    chain
      .filter(({ u, d }, i) => {
        const next = chain[(i + 1) % chain.length];
        return Math.hypot(u - next.u, d - next.d) > 0.001;
      })
      .map(({ u, d }) => atEdge(edge, u, d)),
  );
}

// The half of a competing strip on its side of the angle bisector.
function nearer(ring, other, edge) {
  // Collinear street extensions can meet across an opening. In that
  // case the nearer endpoint decides instead of the shared normal.
  const collinear =
    dot(edge.inward, other.inward) > 1 - 1e-12 &&
    Math.abs(depth(edge, other.start)) < 0.001;
  const toRight = along(edge, other.start) > 0;
  const middle = toRight
    ? (edge.length + along(edge, other.start)) / 2
    : along(edge, other.end) / 2;
  const dist = collinear
    ? (p) => (along(edge, p) - middle) * (toRight ? 1 : -1)
    : (p) => depth(edge, p) - depth(other, p);
  const result = [];
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length],
      x = dist(a),
      y = dist(b);
    if (x >= 0) result.push(a);
    if (x * y < 0) {
      const t = x / (x - y);
      result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  return result.filter((p, i) => {
    const next = result[(i + 1) % result.length];
    return Math.hypot(p.x - next.x, p.y - next.y) > 0.001;
  });
}
export function fits(zone, ring) {
  const requested = area(ring);
  return (
    requested > 1 &&
    zone.pieces.reduce((sum, p) => sum + area(clipConvex(ring, p)), 0) >=
      requested - 1
  );
}

function allocate(plot) {
  const { edges, points } = plot;
  const property = convexPieces(anticlockwise(points));
  const zones = edges.map((edge, i) => {
    const previous = edges[(i + edges.length - 1) % edges.length],
      next = edges[(i + 1) % edges.length];
    const reach = depths[edge.beyond] ?? 3000;
    const overhang = Math.max(0, ...points.map((p) => depth(edge, p)));
    const exposed = overhang < 0.01;
    // A continuation only makes sense at a free end. On a skewed frontage
    // stop before the next garden instead of running a road through its house.
    function extension(adjacent) {
      if (
        !isStreet(edge) ||
        isStreet(adjacent) ||
        !exposed ||
        dot(edge.inward, adjacent.inward) > 1e-6
      )
        return 0;
      return edge.beyond === "ROAD" ? 28000 : 15000;
    }
    const start = -extension(previous),
      end = edge.length + extension(next);
    return {
      edge,
      previous,
      next,
      reach,
      overhang,
      exposed,
      start,
      end,
      outline: strip(edge, start, end, 0, reach),
      left: 0,
      right: 0,
    };
  });
  for (const z of zones) {
    const { edge, outline, reach } = z;
    z.shadows = z.exposed
      ? []
      : property
          .map((p) => clipConvex(p, outline))
          .filter((p) => area(p) > 1)
          .map((p) => shadow(edge, p, reach));
    z.visible = z.shadows.reduce(
      (pieces, cut) => pieces.flatMap((p) => subtractConvex(p, cut)),
      [outline],
    );
  }
  for (const z of zones) {
    const { edge, outline } = z;
    const blocked = [...z.shadows];
    for (const other of zones) {
      if (other === z || !overlap(outline, other.outline)) continue;
      // A right of way has priority over decorative planting. Split two
      // streets (or two garden strips) where their offsets meet.
      if (isStreet(edge) && !isStreet(other.edge)) continue;
      for (const piece of other.visible) {
        const cut =
          isStreet(other.edge) && !isStreet(edge)
            ? piece
            : nearer(piece, other.edge, edge);
        if (area(cut) > 1) blocked.push(cut);
      }
    }
    z.pieces = [outline];
    const gaps = [];
    for (const poly of blocked) {
      const intersection = clipConvex(outline, poly);
      if (area(intersection) <= 1) continue;
      z.pieces = z.pieces.flatMap((p) => subtractConvex(p, poly));
      const coords = intersection.map((p) => along(edge, p));
      gaps.push([Math.min(...coords), Math.max(...coords)]);
    }
    z.clipped = gaps.length > 0;
    // Actors need full lane width, not merely an intact centreline.
    let ranges = [[z.start, z.end]];
    for (const [low, high] of gaps)
      ranges = ranges.flatMap(([a, b]) =>
        [
          [a, Math.min(b, low)],
          [Math.max(a, high), b],
        ].filter(([x, y]) => y - x > 1),
      );
    z.clear = ranges.sort(([a, b], [c, d]) => d - c - (b - a))[0] ?? [0, 0];
  }
  // A ravine widens into a free corner only if the added triangle is
  // disjoint from every other strip. Keep each ground cut a simple polygon.
  const land = zones.flatMap((z) => z.pieces);
  const occupied = property.concat(land);
  const open = (poly) => occupied.every((p) => !overlap(poly, p));
  const cliffs = zones.filter((z) => z.edge.beyond === "CLIFF");
  // Share the distant panorama on split and nearly parallel frontages.
  // Start it beyond nearby lots even on the inner sides of a deep notch.
  const ridges = [];
  for (const z of cliffs.toSorted((a, b) => b.edge.length - a.edge.length)) {
    if (!ridges.some((e) => dot(e.inward, z.edge.inward) > 0.8)) {
      ridges.push(z.edge);
      z.ridgeOffset = 0;
      for (const ring of occupied)
        for (const p of ring)
          z.ridgeOffset = Math.max(z.ridgeOffset, depth(z.edge, p) / 1000 - 32);
    }
  }
  for (const z of cliffs) {
    if (!z.exposed || z.clipped) continue;
    const e = z.edge;
    for (const sign of [-1, 1]) {
      const adjacent = sign < 0 ? z.previous : z.next;
      if (isStreet(adjacent) || Math.abs(dot(e.inward, adjacent.inward)) > 1e-5)
        continue;
      const u = sign < 0 ? 0 : e.length;
      // Neighbouring ravines fan out towards their shared diagonal.
      // Keep a planted saddle between them. A wider fan fits a lone cliff.
      const extra = 36000 * (adjacent.beyond === "CLIFF" ? 0.74 : 1.28);
      const triangle = anticlockwise([
        atEdge(e, u, 3000),
        atEdge(e, u, 39000),
        atEdge(e, u + sign * extra, 39000),
      ]);
      if (open(triangle)) {
        if (sign < 0) z.left = extra;
        else z.right = extra;
        occupied.push(triangle);
      }
    }
    const inset = Math.min(12, e.length * 0.05);
    z.hole = anticlockwise([
      atEdge(e, inset, 3000),
      atEdge(e, e.length - inset, 3000),
      atEdge(e, e.length + z.right - inset, 39000),
      atEdge(e, -z.left + inset, 39000),
    ]);
  }
  // Bound each exterior corner independently. Concave corners are already
  // filled by the trimmed strips. A far side of a U can limit a convex corner.
  for (const z of zones) {
    const { edge: e, next } = z;
    if (depth(e, next.end) >= -0.01) continue;
    const a = e.inward,
      b = next.inward;
    const corner = (x, y) => ({
      x: e.end.x - a.x * x - b.x * y,
      y: e.end.y - a.y * x - b.y * y,
    });
    const following = zones[(zones.indexOf(z) + 1) % zones.length];
    if (isStreet(e) && isStreet(next)) {
      const r = e.beyond === next.beyond ? depths[e.beyond] : 2500;
      const turn = Math.atan2(a.x * b.y - a.y * b.x, dot(a, b));
      const points = [e.end],
        steps = Math.ceil(18 * Math.abs(turn));
      const start = Math.atan2(-a.y, -a.x);
      for (let i = 0; i <= steps; i++) {
        const t = start + (turn * i) / steps;
        points.push({
          x: e.end.x + r * Math.cos(t),
          y: e.end.y + r * Math.sin(t),
        });
      }
      if (open(points)) {
        z.bend = true;
        occupied.push(anticlockwise(points));
      }
      continue;
    }
    if (z.end > e.length || following.start < 0) continue;
    const wing = (x) => (Math.max(0, x - 3000) * z.right) / 36000;
    const other = (y) => (Math.max(0, y - 3000) * following.left) / 36000;
    for (let r = 26000; r >= 2000; r *= 0.65) {
      const quad = anticlockwise([
        corner(0, 0),
        corner(r, wing(r)),
        corner(r + other(r), r + wing(r)),
        corner(other(r), r),
      ]);
      if (open(quad)) {
        z.corner = r / 1000;
        z.cornerBounds = quad;
        occupied.push(quad);
        break;
      }
    }
  }
  return new Map(zones.map((z) => [z.edge.index, z]));
}
export function neighbourhoodLayout(plot) {
  let result = layouts.get(plot);
  if (!result) {
    result = allocate(plot);
    layouts.set(plot, result);
  }
  return result;
}

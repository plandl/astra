import { SLAB_THICKNESS } from "@plandl/core/geometry";

// Work from the compiler's exposed triangles in mm. The direction of a
// run is chosen so the downhill side is on the right, even on mirrored sites.
export function roofRuns(roof) {
  const runs = [];
  for (const { material, positions: p } of roof.surfaces ?? []) {
    if (material !== "roof-tile" && material !== "roof") continue;
    let low = Infinity,
      high = -Infinity;
    for (let i = 2; i < p.length; i += 3) {
      low = Math.min(low, p[i]);
      high = Math.max(high, p[i]);
    }
    if (high - low < 1) continue;
    const edges = new Map();
    for (let i = 0; i < p.length; i += 9) {
      for (let j = 0; j < 3; j++) {
        const a = i + 3 * j,
          b = i + 3 * ((j + 1) % 3),
          c = i + 3 * ((j + 2) % 3);
        const z = p[a + 2];
        if (p[b + 2] !== z || (z !== low && z !== high) || p[c + 2] === z)
          continue;
        const x = p[a],
          y = p[a + 1],
          u = p[b],
          v = p[b + 1];
        const length = Math.hypot(u - x, v - y);
        if (length < 1) continue;
        const id = [
          Math.min(x, u),
          Math.min(y, v),
          Math.max(x, u),
          Math.max(y, v),
          z,
        ].join(",");
        if (edges.has(id)) {
          edges.get(id).shared = true;
          continue;
        }
        const flip = (u - x) * (p[c + 1] - y) < (v - y) * (p[c] - x);
        const dx = ((u - x) / length) * (flip ? -1 : 1),
          dy = ((v - y) / length) * (flip ? -1 : 1);
        edges.set(id, {
          x: flip ? u : x,
          y: flip ? v : y,
          z,
          dx,
          dy,
          length,
          ridge: z === high,
        });
      }
    }
    // Two pitches meet at a ridge. A shed's high edge is a flashing, not a ridge.
    for (const edge of edges.values())
      if (edge.ridge === !!edge.shared) runs.push(edge);
  }
  return runs;
}

function local(run, point) {
  const x = point.x - run.x,
    y = point.y - run.y;
  return { u: x * run.dx + y * run.dy, d: x * run.dy - y * run.dx };
}

// A usable bracket line needs uninterrupted masonry all the way down,
// or one of the posts that actually supports this terrace. A window's
// head and sill alone cannot carry the pipe across the opening.
export function outlet(run, roof, solids) {
  const postPrefix = roof.id.match(
    /^(.*(?:terrace-roof|carport):[^:]+:)roof:/,
  )?.[1];
  const supports = [],
    obstacles = [];
  const prefix = roof.id.slice(0, roof.id.lastIndexOf("/") + 1);
  let base = Infinity;
  for (const s of solids) {
    if (!s.id.startsWith(prefix)) continue;
    if (s.kind === "roof" && s !== roof && s.top < run.z && s.surfaces) {
      obstacles.push(s.footprint.map((p) => local(run, p)));
      continue;
    }
    if (
      postPrefix
        ? s.kind !== "post" || !s.id.startsWith(postPrefix + "post:")
        : s.kind !== "wall" || s.sides !== "outer-wall" || !s.outdoors?.length
    )
      continue;
    if (s.top <= 0 || s.bottom >= run.z) continue;
    base = Math.min(base, Math.max(0, s.bottom));
    const poly = s.footprint.map((p) => local(run, p));
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length];
      if (Math.abs(a.d - b.d) > 1 || a.d > 1 || a.d < -1600) continue;
      if (!poly.every((p) => p.d <= a.d + 1)) continue;
      if (
        !postPrefix &&
        !s.outdoors.some((o) => {
          const p = local(run, o);
          return Math.abs(p.u - (a.u + b.u) / 2) < 1 && Math.abs(p.d - a.d) < 1;
        })
      )
        continue;
      const pad = postPrefix ? 0 : 78;
      const lo = Math.max(180, Math.min(a.u, b.u) + pad),
        hi = Math.min(run.length - 180, Math.max(a.u, b.u) - pad);
      if (lo <= hi)
        supports.push({
          lo,
          hi,
          face: a.d,
          top: s.top,
          bottom: s.bottom,
          storey: s.storey,
        });
    }
  }
  const choices = [];
  for (const { lo, hi, face, bottom } of supports) {
    if (bottom > base + 2) continue;
    const inset = Math.min(120, (hi - lo) / 2);
    for (const u of [lo + inset, hi - inset, (hi + lo) / 2]) {
      const d = face + 68;
      // Avoid a lower porch or secondary roof under the offset bends.
      if (
        obstacles.some(
          (poly) =>
            poly.some((p) => p.u < u + 65) &&
            poly.some((p) => p.u > u - 65) &&
            poly.some((p) => p.d > d - 66) &&
            poly.some((p) => p.d < 135),
        )
      )
        continue;
      let end = base,
        storey;
      const pieces = supports
        .filter((p) => u >= p.lo && u <= p.hi && Math.abs(face - p.face) < 2)
        .sort((a, b) => a.bottom - b.bottom);
      for (const p of pieces)
        if (
          p.bottom <= end + 2 ||
          (p.storey === storey + 1 &&
            Math.abs(p.bottom - end - SLAB_THICKNESS) < 1)
        ) {
          end = Math.max(end, p.top);
          storey = p.storey;
        }
      // Reach at least the first clamp below the angled offset.
      if (end < run.z - 425 - Math.abs(68 - d) * 0.45) continue;
      choices.push({
        u,
        d,
        base,
        score: Math.min(u, run.length - u) - face * 0.25,
      });
    }
  }
  return choices.sort((a, b) => a.score - b.score)[0];
}

const arc = (r, n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (Math.PI * i) / n;
    return [68 - r * Math.cos(a), -12 - r * Math.sin(a)];
  });
const profiles = {
  Modern: [
    [1, 0],
    [1, -88],
    [135, -88],
    [135, 0],
  ],
  "Art Deco": [
    [1, 0],
    [1, -93],
    [89, -93],
    [89, -75],
    [108, -75],
    [108, -53],
    [125, -53],
    [125, -28],
    [144, -28],
    [144, 0],
  ],
  Country: [[1, 0], ...arc(67, 12), [135, 0]],
};

export function rainwater(roof, solids, style) {
  const faces = [];
  const modern = style === "Modern",
    country = style === "Country";
  const metal = modern ? "dark" : country ? "copper" : "metal";
  const trim = modern ? "flashing" : country ? "copper" : "fascia";
  const runs = roofRuns(roof);
  for (const run of runs) {
    const { x, y, z, dx, dy, length: L } = run;
    if (L < 260) continue;
    const at = (u, d, h) => [x + dx * u + dy * d, y + dy * u - dx * d, z + h];
    let p;
    function part(material, props = {}) {
      p = [];
      faces.push({ rainwater: true, positions: p, material, ...props });
    }
    const quad = (a, b, c, d) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
    // Mitre adjacent runs on hipped roofs at convex and re-entrant
    // corners. The outer lip travels farther than the edge by the fascia.
    const joint = (u) => {
      const endpoint = at(u, 0, 0);
      for (const other of runs) {
        if (other === run || other.ridge || other.length < 260 || other.z !== z)
          continue;
        const edge = u === 0 ? other.length : 0;
        if (
          Math.hypot(
            other.x + other.dx * edge - endpoint[0],
            other.y + other.dy * edge - endpoint[1],
          ) > 0.1
        )
          continue;
        const dot = dx * other.dx + dy * other.dy;
        if (dot > -0.5) return (dx * other.dy - dy * other.dx) / (1 + dot);
      }
      return null;
    };
    const startJoint = run.ridge ? null : joint(0),
      endJoint = run.ridge ? null : joint(L);
    function channel(profile, start, end) {
      const point = (u, [d, h]) =>
        at(
          u + d * (u === 0 ? (startJoint ?? 0) : u === L ? (endJoint ?? 0) : 0),
          d,
          h,
        );
      for (let i = 1; i < profile.length; i++) {
        const a = profile[i - 1],
          b = profile[i];
        quad(point(start, a), point(end, a), point(end, b), point(start, b));
      }
    }
    if (run.ridge) {
      // A rounded ridge cover with raised overlaps along individual tiles.
      const cap = (r) =>
        arc(r, 10)
          .map(([d, h]) => [d - 68, -h - 30])
          .reverse();
      part(country ? "clay" : metal, { ridge: z });
      channel(cap(86), -8, L + 8);
      for (let u = 250; u < L - 20; u += country ? 340 : 1200)
        channel(cap(92), u, u + 22);
      const section = cap(86);
      for (const u of [-8, L + 8])
        for (let i = 1; i < section.length; i++) {
          const a = at(u, ...section[i - 1]),
            b = at(u, ...section[i]);
          p.push(...at(u, 0, -18), ...a, ...b, ...at(u, 0, -18), ...b, ...a);
        }
      continue;
    }
    const outer = profiles[style];
    const inner = outer.map(([d, h]) => [68 + (d - 68) * 0.93, h * 0.93]);
    const profile = [...outer, ...inner.reverse(), outer[0]];
    part(metal);
    channel(profile, 0, L);
    const lip = outer.at(-1)[0];
    channel(
      [
        [lip - 7, -13],
        [lip + 6, -13],
        [lip + 6, 2],
        [lip - 7, 2],
        [lip - 7, -13],
      ],
      0,
      L,
    );
    // End plates seal the trough. Straps wrap its outer curve.
    for (const u of [0, L]) {
      if ((u === 0 ? startJoint : endJoint) !== null) continue;
      const c = at(u, 57, -16);
      for (let i = 1; i < outer.length; i++) {
        const a = at(u, ...outer[i - 1]),
          b = at(u, ...outer[i]);
        p.push(...c, ...a, ...b, ...c, ...b, ...a);
      }
    }
    part(trim);
    const strap = outer.map(([d, h]) => [68 + (d - 68) * 1.045, h * 1.055]);
    const count = Math.ceil(L / 840);
    for (let j = 0; j < count; j++) {
      const start = ((j + 0.5) * L) / count;
      channel(strap, start - 12, start + 12);
    }
    const drain = outlet(run, roof, solids);
    if (!drain) continue;
    const { u, d, base } = drain,
      low = base - z + 185;
    const bend = -300 - Math.abs(68 - d) * 0.45;
    if (low > bend - 290) continue;
    // Sweep a tube through the two offset elbows and turned-out shoe.
    // Rings at the bends bisect the adjacent axes so no joints are open.
    const n = modern ? 4 : 14;
    function pipe(points) {
      let last;
      for (let i = 0; i < points.length; i++) {
        const [y, h, r] = points[i],
          a = points[Math.max(0, i - 1)],
          b = points[Math.min(i + 1, points.length - 1)];
        const angle = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]);
        const tilt =
          i === 0
            ? angle(points[i], b)
            : i === points.length - 1
              ? angle(a, points[i])
              : (angle(a, points[i]) + angle(points[i], b)) / 2;
        const ring = Array.from({ length: n }, (_, j) => {
          const t = ((j + (modern ? 0.5 : 0)) * 2 * Math.PI) / n;
          const radius = modern ? r * 1.28 : r;
          return at(
            u + radius * Math.cos(t),
            y + radius * Math.sin(t) * Math.cos(tilt),
            h + radius * Math.sin(t) * Math.sin(tilt),
          );
        });
        if (last)
          for (let j = 0; j < n; j++) {
            const k = (j + 1) % n;
            quad(last[j], last[k], ring[k], ring[j]);
          }
        last = ring;
      }
    }
    part(metal, { downpipe: true, anchor: z - 70 });
    pipe([
      [68, -70, 56],
      [68, -124, 55],
      [68, -170, 43],
      [68, -224, 43],
      [d, bend, 43],
      [d, low + 52, 43],
      [d + 105, low - 26, 43],
    ]);
    part(trim, { downpipe: true, anchor: z - 70 });
    pipe([
      [68, -114, 60],
      [68, -138, 60],
    ]);
    for (let h = bend - 125; h > low + 95; h -= 1380) {
      pipe([
        [d, h, 49],
        [d, h - 26, 49],
      ]);
      channel(
        [
          [d - 39, h - 2],
          [d - 70, h - 2],
          [d - 70, h - 23],
          [d - 39, h - 23],
          [d - 39, h - 2],
        ],
        u - 16,
        u + 16,
      );
    }
  }
  return faces;
}

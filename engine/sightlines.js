import { EYE_HEIGHT } from "../node_modules/@plandl/3d/dist/walk.js";

// Optimise the whole gaze in the route worker. A correction calculated only
// at the current frame is too late to turn before reaching a door jamb.
const count = 128;
const step = (Math.PI * 2) / count;
const reach = 1250;

export function screens(solids) {
  const edges = [];
  for (const s of solids) {
    const panel = s.kind === "door" ? s.open?.[0] : s;
    if (!panel || !["door", "post", "wall", "furniture"].includes(s.kind))
      continue;
    const { footprint, bottom, top } = panel;
    let a = footprint.at(-1);
    for (const b of footprint) {
      edges.push({
        x: a.x,
        y: a.y,
        dx: b.x - a.x,
        dy: b.y - a.y,
        bottom,
        top,
        minX: Math.min(a.x, b.x) - reach,
        maxX: Math.max(a.x, b.x) + reach,
        minY: Math.min(a.y, b.y) - reach,
        maxY: Math.max(a.y, b.y) + reach,
        weight: s.kind === "wall" ? 1 : 0.009,
      });
      a = b;
    }
  }
  return edges;
}

function obstruction(edges, p, rays, wallsOnly = false) {
  const costs = new Float64Array(rays.length);
  const eye = p.z + EYE_HEIGHT,
    slope = Math.tan(p.pitch);
  for (const edge of edges) {
    if (wallsOnly && edge.weight < 1) continue;
    if (
      p.x < edge.minX ||
      p.x > edge.maxX ||
      p.y < edge.minY ||
      p.y > edge.maxY ||
      eye < edge.bottom ||
      eye + reach * slope > edge.top
    )
      continue;
    const { dx, dy } = edge,
      x = edge.x - p.x,
      y = edge.y - p.y;
    for (let i = 0; i < rays.length; i++) {
      const { u, v } = rays[i];
      const det = u * dy - v * dx;
      if (!det) continue;
      const t = (x * dy - y * dx) / det;
      if (t <= 0 || t >= reach) continue;
      const along = (x * v - y * u) / det;
      const z = eye + t * slope;
      if (along < 0 || along > 1 || z <= edge.bottom || z >= edge.top) continue;
      costs[i] = Math.max(costs[i], edge.weight * 1200 * (1 - t / reach) ** 4);
    }
  }
  return costs;
}

// Dynamic programming over possible bearings, with a hard speed limit of
// two steps per sample. Prefer the authored shot in open space. In tight
// corners, allow tracking sideways or backing away while looking into a room.
export function planGaze(shot, edges) {
  const n = Math.ceil(shot.duration / 0.065),
    dt = shot.duration / n;
  const initial = shot.pose(0).heading;
  const rays = Array.from({ length: count }, (_, i) => {
    const yaw = initial + i * step;
    return { u: Math.cos(yaw), v: Math.sin(yaw), yaw };
  });
  let cost = new Float64Array(count).fill(Infinity);
  cost[0] = 0;
  const moves = new Int8Array((n + 1) * count);
  for (let j = 1; j <= n; j++) {
    const p = shot.pose(j * dt),
      blocked = obstruction(edges, p, rays);
    const next = new Float64Array(count);
    // Check both sides of a bearing to avoid cutting a corner between samples.
    const conservative = blocked.map((c, i) =>
      Math.max(c, blocked[(i + 1) % count], blocked[(i + count - 1) % count]),
    );
    const near = Math.min(j, n + 1 - j);
    const speed = near <= 5 ? 0 : near <= 9 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      let best = Infinity;
      for (let k = -speed; k <= speed; k++) {
        const score = cost[(i - k + count) % count] + 0.085 * k * k;
        if (score < best) {
          best = score;
          moves[j * count + i] = k;
        }
      }
      const sides = blocked[(i + count - 4) % count] + blocked[(i + 4) % count];
      next[i] =
        best +
        conservative[i] +
        0.18 * sides +
        2 * (1 - Math.cos(rays[i].yaw - p.heading));
    }
    cost = next;
  }
  let i = cost.indexOf(Math.min(...cost));
  const yaw = new Float64Array(n + 1);
  for (let j = n; j > 0; j--) {
    const k = moves[j * count + i];
    yaw[j] = k * step;
    i = (i - k + count) % count;
  }
  yaw[0] = initial;
  for (let j = 1; j <= n; j++) yaw[j] += yaw[j - 1];
  // Ease quantised changes of direction and come to rest between chapters.
  // Twenty-five passes of this binomial filter give ~230 ms of smoothing.
  for (let pass = 0; pass < 25; pass++) {
    const prev = yaw.slice();
    for (let j = 2; j < n - 1; j++)
      yaw[j] = (prev[j - 1] + 2 * prev[j] + prev[j + 1]) / 4;
  }
  return yaw;
}

export function gazeAt(yaw, fraction) {
  const n = yaw.length - 1;
  const t = Math.max(0, Math.min(n, fraction * n)),
    i = Math.min(n - 1, Math.floor(t)),
    u = t - i;
  const a = yaw[i],
    b = yaw[i + 1],
    m = i ? (b - yaw[i - 1]) / 2 : 0,
    l = i + 1 < n ? (yaw[i + 2] - a) / 2 : 0;
  return (
    a + (b - a) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * m - u * l)
  );
}

// Centre-ray clearance to the nearest wall, capped at the lookahead radius.
export function wallDistance(edges, p) {
  const [cost] = obstruction(
    edges,
    p,
    [{ u: Math.cos(p.heading), v: Math.sin(p.heading) }],
    true,
  );
  return reach * (1 - (cost / 1200) ** 0.25);
}

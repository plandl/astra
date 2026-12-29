import { BufferGeometry, Float32BufferAttribute } from "three";
import { PLANT_KINDS } from "@plandl/3d";

// Fold each blade about a raised midrib. The same primitive makes the
// little sprays in the foundation borders and leaves on full-size shrubs.
export function blade(dst, base, angle, run, rise, width) {
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  const point = (t, w, h) => [
    base[0] + run * t * dx - w * dy,
    base[1] + run * t * dy + w * dx,
    base[2] + rise * t + h,
  ];
  const tip = point(1, 0, 0),
    mid = point(0.52, 0, width * 0.48);
  const l = point(0.46, width, 0),
    r = point(0.46, -width, 0);
  dst.push(
    ...base,
    ...r,
    ...mid,
    ...r,
    ...tip,
    ...mid,
    ...tip,
    ...l,
    ...mid,
    ...l,
    ...base,
    ...mid,
  );
}

export function twig(dst, from, to, r) {
  const step = (Math.PI * 2) / 4;
  const point = (p, a, w) => [
    p[0] + Math.cos(a) * w,
    p[1] + Math.sin(a) * w,
    p[2],
  ];
  for (let i = 0; i < 4; i++) {
    const a = i * step,
      b = a + step;
    const p = point(from, a, r),
      q = point(from, b, r),
      t = point(to, a, r * 0.47),
      u = point(to, b, r * 0.47);
    dst.push(...p, ...q, ...t, ...t, ...q, ...u);
  }
}

// Keep the compiler's centre, canopy extent, height, species and growth
// calendar. Each spray shares a seasonal pivot with the twig it grows on.
export function shrubParts(s) {
  const xs = s.footprint.map((p) => p.x),
    ys = s.footprint.map((p) => p.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2,
    y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const r = Math.min(Math.max(...xs) - x, Math.max(...ys) - y),
    h = s.top - s.bottom;
  const evergreen = s.plantType === "EVERGREEN";
  const flowering = s.plantType === "FLOWERING";
  let state = (Math.imul(x, 16381) ^ Math.imul(y, 131071)) >>> 0;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const wood = { material: "bark", faces: [] },
    parts = [wood];
  const count = Math.round(Math.min(104, 36 + r * 0.1));
  const origin = [x, y, s.bottom];
  // Spiral shoots over a dome, with short side shoots low on the skirt.
  for (let i = 0; i < count; i++) {
    const a = 2.39996 * i + rand() * 0.38;
    const t = (i + rand()) / count;
    const reach = (0.66 + rand() * 0.125) * Math.sin(1.56 * Math.sqrt(t));
    const z = (0.85 - 0.62 * t ** 1.6) * (0.9 + rand() * 0.1);
    const at = (dist, height, theta = a) => [
      x + r * dist * Math.cos(theta),
      y + r * dist * Math.sin(theta),
      s.bottom + h * height,
    ];
    const elbow = at(reach * 0.52, z * 0.45, a + 0.22);
    const end = at(reach, z);
    const thickness = Math.min(10, r * 0.012);
    twig(wood.faces, origin, elbow, thickness);
    twig(wood.faces, elbow, end, thickness * 0.53);
    const spray = (material, kind, pt) => {
      const item = { material, faces: [] };
      if (kind !== undefined)
        item.plant = { x: pt[0], y: pt[1], z: pt[2], kind, seed: rand() };
      parts.push(item);
      return item.faces;
    };
    const leaves = spray(
      evergreen ? "evergreen" : rand() < 0.4 ? "leaf" : "foliage",
      evergreen ? undefined : PLANT_KINDS.bush,
      elbow,
    );
    const n = evergreen ? 18 : 13;
    for (let j = 0; j < n; j++) {
      const v = (j + 1) / n;
      const p = end.map((value, k) => elbow[k] + v * (value - elbow[k]));
      const angle = a + (j % 2 ? 1 : -1) * (0.42 + rand() * 1.52);
      const run = r * (0.11 + 0.086 * rand());
      blade(
        leaves,
        p,
        angle,
        run,
        h * (0.015 + rand() * (evergreen ? 0.122 : 0.085)),
        run * (evergreen ? 0.19 : 0.38),
      );
    }
    if (flowering && rand() < 0.42) {
      const petals = spray("blossom", PLANT_KINDS.flower, end);
      for (let j = 0; j < 3; j++) {
        const b = a + j * 2.4;
        const size = Math.min(r * 0.062, h * 0.05);
        const bud = [
          end[0] + size * Math.cos(b),
          end[1] + size * Math.sin(b),
          end[2] + size * (0.65 + j * 0.36),
        ];
        for (let k = 0; k < 5; k++) {
          const angle = b + k * Math.PI * 0.4;
          blade(
            petals,
            bud,
            angle,
            size * 0.88,
            size * (0.44 - 0.67 * Math.cos(angle - a)),
            size * 0.38,
          );
        }
      }
    }
  }
  return parts;
}

// Many small, instanced shrubs share a single inexpensive crown.
export function borderShrub() {
  const pos = [],
    colors = [];
  for (let i = 0; i < 64; i++) {
    const a = i * 2.39996,
      t = (i + 0.5) / 64;
    const r = 0.32 * Math.sqrt(t);
    const base = [r * Math.cos(a), r * Math.sin(a), 0.45 - 0.74 * t];
    blade(pos, base, a + Math.sin(i) * 0.65, 0.17, 0.2 - 0.17 * t, 0.079);
    const light = (1.32 - 0.66 * t) * (0.87 + 0.14 * Math.cos(i * 7.1));
    for (let j = 0; j < 12; j++) {
      const c = light * (j % 3 === 0 ? 0.62 : 1.16);
      colors.push(c, c, c * 0.88);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.userData.shrub = true;
  return g;
}

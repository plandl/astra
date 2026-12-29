import { BufferGeometry, Float32BufferAttribute } from "three";

function mesh(pos, colors) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// A clump shares a root but each folded ribbon curls towards its own tip.
export function grassTuft() {
  const pos = [],
    colors = [];
  for (let i = 0; i < 5; i++) {
    const a = 2.4 * i,
      h = 1 - i * 0.092;
    const p = (r, w, z) => [
      r * Math.cos(a) - w * Math.sin(a),
      r * Math.sin(a) + w * Math.cos(a),
      z * h - 0.45,
    ];
    const l = p(0.1, -0.21, 0),
      r = p(0.1, 0.21, 0),
      m = p(0.42, -0.14, 0.59),
      n = p(0.42, 0.14, 0.59),
      tip = p(1.25 + 0.19 * i, 0, 0.99);
    pos.push(...l, ...r, ...m, ...m, ...r, ...n, ...m, ...n, ...tip);
    for (const k of [0.42, 0.48, 0.95, 0.95, 0.48, 1, 0.95, 1, 1.36])
      colors.push(k, k, k * 0.9);
  }
  const g = mesh(pos, colors);
  g.userData.grass = true;
  return g;
}

export function autumnLeaf() {
  const pos = [],
    colors = [];
  const origin = [0, -0.22, 0.035];
  function triangle(a, b, c, k) {
    pos.push(...a, ...b, ...c);
    for (const v of [0.63, k, k + 0.08]) colors.push(v, v, v);
  }
  for (const sign of [-1, 1]) {
    const outline = [
      [0, -0.22],
      [0.43, -0.31],
      [0.36, -0.16],
      [0.76, 0.02],
      [0.6, 0.11],
      [0.69, 0.42],
      [0.36, 0.29],
      [0.41, 0.58],
      [0.19, 0.41],
      [0.22, 0.65],
      [0, 1],
    ];
    for (let i = 1; i < outline.length; i++) {
      const p = ([x, y]) => [x * sign, y, 0.13 * x + 0.04 * Math.sin(y * 9)];
      triangle(origin, p(outline[i - 1]), p(outline[i]), 0.86 + (i % 3) * 0.09);
    }
  }
  // A narrow raised midrib, side veins and petiole.
  for (const [x, y] of [
    [0, 1],
    [0.67, 0.4],
    [-0.67, 0.4],
    [0.65, 0.02],
    [-0.65, 0.02],
    [0, -0.83],
  ])
    triangle(
      [-0.025, -0.23, 0.047],
      [0.025, -0.23, 0.047],
      [x, y, 0.143],
      1.55,
    );
  return mesh(pos, colors);
}

// The compiler already clips these convex lawn pieces to paths and buildings.
// Sample triangles in proportion to their area so thin strips stay sparse.
export function seedLawn(model, rand, blade) {
  let budget = 19000;
  const lawns = model.solids.filter(
    (s) => s.material === "lawn" && s.id.startsWith("plot:"),
  );
  const beds = model.solids
    .filter((s) => s.fitting === "FLOWERS")
    .map((s) => s.footprint);
  const triangles = [];
  let total = 0;
  for (const s of lawns) {
    const [a, ...rest] = s.footprint;
    for (let i = 1; i < rest.length; i++) {
      const b = rest[i - 1],
        c = rest[i];
      const area =
        Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2e6;
      total += area;
      triangles.push({ a, b, c, area, z: (s.top - model.ground) / 1000 });
    }
  }
  const density = Math.min(27, budget / total);
  for (const { a, b, c, area, z } of triangles) {
    const count = Math.floor(area * density + rand());
    for (let i = 0; i < count; i++) {
      const u = Math.sqrt(rand()),
        v = rand();
      const coord = (k) =>
        ((1 - u) * a[k] + u * ((1 - v) * b[k] + v * c[k])) / 1000;
      const x = coord("x"),
        y = coord("y"),
        patch =
          0.5 + 0.25 * Math.sin(x * 3 + y) + 0.25 * Math.cos(0.45 * x - 2 * y);
      // Beds sit on the lawn. Exclude the planted rectangle, even on a
      // diagonal fence, so grass blades cannot poke through the mulch.
      if (
        beds.some((points) => {
          const [a, b, , d] = points;
          return [b, d].every((p) => {
            const dx = p.x - a.x,
              dy = p.y - a.y;
            const dot = (1000 * x - a.x) * dx + (1000 * y - a.y) * dy;
            return dot >= 0 && dot <= dx * dx + dy * dy;
          });
        })
      )
        continue;
      const height = 0.02 + (0.035 + 0.072 * patch) * rand() ** 2;
      blade(
        x,
        y,
        z + height * 0.41,
        0.017,
        0.017,
        height,
        patch > rand() ? 0x869b4a : 0x607e37,
        rand() * 6.28,
      );
    }
  }
}

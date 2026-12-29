import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { blade, twig } from "./shrubs.js";

// Give petals a cupped base and a broad, rolled tip. Tilt each whole
// flower about its own stem so it reads from the path as well as above.
function flower(stalk, petals, pollen, root, head, size, angle, shape) {
  const [count, cup, layers] = shape;
  twig(stalk, root, head, size * 0.088);
  for (const t of [0.35, 0.62]) {
    const node = root.map((v, i) => v + (head[i] - v) * t);
    blade(stalk, node, angle + 9 * t, size * 1.12, size * 0.75, size * 0.25);
  }
  const tilt = 0.38 + 0.28 * Math.sin(3 * angle);
  function point(theta, along, across, h) {
    const x = along * Math.cos(theta) - across * Math.sin(theta);
    const y = along * Math.sin(theta) + across * Math.cos(theta);
    return [
      head[0] + size * x,
      head[1] + size * y,
      head[2] + size * (h - tilt * (x * Math.cos(angle) + y * Math.sin(angle))),
    ];
  }
  for (let j = 0; j < layers; j++) {
    for (let i = 0; i < count; i++) {
      const a = angle + ((i + j * 0.5) * 2 * Math.PI) / count;
      const length = (1 - 0.23 * j) * (0.94 + 0.06 * Math.cos(a * 3));
      const w = (2.15 * length) / count,
        rise = cup + 0.26 * j + 0.08 * Math.sin(i * 7 + angle);
      const m = point(a, 0.57 * length, 0, 0.2 * rise);
      const l = point(a, 0.67 * length, w, rise * 0.63 + 0.07),
        r = point(a, 0.67 * length, -w, rise * 0.63 + 0.07);
      const p = point(a, length, w * 0.6, rise),
        q = point(a, length, -w * 0.6, rise);
      petals.push(
        ...head,
        ...r,
        ...m,
        ...head,
        ...m,
        ...l,
        ...r,
        ...q,
        ...m,
        ...m,
        ...p,
        ...l,
        ...m,
        ...q,
        ...p,
      );
    }
  }
  const centre = point(0, 0, 0, 0.29);
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * Math.PI) / 9,
      b = ((i + 1) * 2 * Math.PI) / 9;
    pollen.push(
      ...centre,
      ...point(a, 0.29, 0, 0.07),
      ...point(b, 0.29, 0, 0.07),
    );
  }
}

// Keep PlanDL's planting centres, spacings and soil outline.
// The stalk, petals and pollen use the same growth pivot at soil level.
export function flowerParts(s, style) {
  const soil = s.parts.find((p) => p.material === "soil");
  const flowers = s.parts.filter(
    (p) => p.plant && (p.material === "bloom" || p.material === "petal"),
  );
  if (!soil || !flowers.length) return s.parts;
  const parts = [soil];
  for (const p of flowers) {
    const { x, y, seed } = p.plant,
      z = soil.top,
      h = Math.min(s.top - z, (p.top - z) * 1.64);
    const room = soil.footprint.map((a, i, points) => {
      const b = points[(i + 1) % points.length],
        dx = b.x - a.x,
        dy = b.y - a.y;
      return Math.abs((x - a.x) * dy - (y - a.y) * dx) / Math.hypot(dx, dy);
    });
    const radius = Math.min(
      ...room,
      Math.hypot(
        p.footprint[1].x - p.footprint[0].x,
        p.footprint[1].y - p.footprint[0].y,
      ) * 1.16,
    );
    if (!(h > 0 && radius > 0)) continue;
    const root = [x, y, z],
      plant = { ...p.plant, z };
    const add = (material) => {
      const faces = [];
      parts.push({ material, plant, faces });
      return faces;
    };
    const leaves = [add("leaf"), add("foliage")],
      stalk = add("stalk"),
      petals = add(p.material),
      pollen = add("pollen");
    const phase = seed * 19;
    const shape =
      style === "Modern"
        ? [6, 0.74, 1]
        : style === "Art Deco"
          ? [7, 0.32, 2]
          : p.material === "petal"
            ? [11, 0.08, 1]
            : [7, 0.25, 1];
    // Leaves spiral from the rosette. Outer blades curl away from the stalk.
    for (let i = 0; i < 22; i++) {
      const a = phase + i * 2.39996,
        t = (i + 0.5) / 22;
      const r = radius * (0.31 + 0.65 * Math.sqrt(t));
      const height = h * (0.68 - 0.38 * t + 0.08 * Math.cos(3 * a));
      const w = r * (style === "Modern" ? 0.13 : 0.21);
      blade(leaves[i % 2], root, a, r, height, w);
    }
    for (let i = 0; i < 6; i++) {
      const a = phase + i * ((2 * Math.PI) / 5),
        r = radius * (i === 0 ? 0.06 : 0.58);
      const size = Math.min(radius * (i === 0 ? 0.39 : 0.32), h * 0.21);
      const head = [
        x + r * Math.cos(a),
        y + r * Math.sin(a),
        z +
          h * (i === 0 ? 1 : 0.81 + 0.11 * Math.cos(a * 2)) -
          size * (shape[1] + 0.74),
      ];
      flower(stalk, petals, pollen, root, head, size, a, shape);
    }
  }
  return parts;
}

// Foundation borders without an authored plot can have hundreds of
// sprays. Instance two small meshes instead of copying their triangles.
export function borderFlower(cup) {
  const stalk = [],
    petals = [],
    pollen = [];
  flower(
    stalk,
    petals,
    pollen,
    [0, 0, 0],
    [0.17, 0.13, 0.9],
    0.145,
    0.37,
    cup ? [6, 0.66, 1] : [9, 0.17, 1],
  );
  const colors = [];
  for (const [faces, tint] of [
    [stalk, 0x5c852d],
    [petals, cup ? 0xb991eb : 0xfff3c6],
    [pollen, 0xf2ad32],
  ]) {
    const c = new Color(tint);
    for (let i = 0; i < faces.length; i += 3) colors.push(c.r, c.g, c.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([...stalk, ...petals, ...pollen], 3),
  );
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.userData.flower = true;
  return geometry;
}

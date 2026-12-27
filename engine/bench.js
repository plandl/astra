import { LocalFrame } from "../node_modules/@plandl/3d/dist/furniture.js";

// Only plain BENCH solids are tagged. Stock sauna tiers, shoe storage and
// benches attached to beds have separate PlanDL geometry.
export function benchParts(s, style) {
  if (!style || !s.bench || s.footprint.length !== 4) return s.parts;
  const [a, b, , d] = s.footprint;
  const w = Math.hypot(b.x - a.x, b.y - a.y);
  const depth = Math.hypot(d.x - a.x, d.y - a.y);
  const h = s.top - s.bottom;
  const frame = new LocalFrame(s.footprint, w, depth, s.bottom);
  const parts = [];
  function box(material, x0, y0, x1, y1, bottom, top, radius) {
    const form = radius ? { shape: "rounded", radius } : undefined;
    parts.push(frame.box(material, x0, y0, x1, y1, bottom, top, form));
  }
  function spindle(x, y) {
    return (material, radius, bottom, top, taper = 1) => {
      parts.push(
        frame.ellipse(
          material,
          x,
          y,
          r * radius,
          r * radius,
          bottom,
          top,
          { shape: "round", taper },
          16,
        ),
      );
    };
  }
  // Scale the joinery for small seats. Add trestles along long spans.
  const r = Math.min(36, w / 14, depth / 8);
  const supports = Math.max(2, Math.ceil(w / 1400) + 1);
  const country = style === "Country",
    deco = style === "Art Deco";
  const offset = r * (deco ? 2 : country ? 3 : 4);
  const xs = Array.from(
    { length: supports },
    (_, i) => offset + (i * (w - 2 * offset)) / (supports - 1),
  );
  const ys = [2 * r, depth - 2 * r];

  if (deco) {
    // Fluted velvet, a stepped walnut apron and a pair of brass reveals.
    const channels = Math.max(3, Math.round(w / 123)),
      pitch = w / channels;
    const trim = (material, inset, z0, z1, radius) =>
      box(
        material,
        inset,
        inset,
        w - inset,
        depth - inset,
        h - z0,
        h - z1,
        radius,
      );
    trim("metal", r, 161, 154, 2);
    trim("wood", r * 0.8, 154, 125, 4);
    trim("metal", r * 0.55, 125, 116, 3);
    trim("wood", r * 0.45, 116, 96, 5);
    trim("soft", r * 0.28, 96, 69, 10);
    for (let i = 0; i < channels; i++)
      box("soft", i * pitch, 0, (i + 1) * pitch, depth, h - 87, h, 33);
    for (const x of xs)
      for (const y of ys) {
        const post = spindle(x, y);
        post("metal", 0.48, 0, 48, 1.14);
        post("wood", 0.55, 48, h - 189, 1.5);
        post("metal", 0.88, h - 189, h - 161);
      }
  } else {
    // A broad plank seat on the painted farmhouse bench. Closely spaced
    // cedar slats and steel sleds leave a lighter silhouette in Modern.
    const boards = Math.max(2, Math.round(depth / (country ? 160 : 72)));
    const pitch = depth / boards,
      gap = Math.min(pitch / 6, country ? 7 : 11);
    const under = h - (country ? 52 : 38);
    for (let i = 0; i < boards; i++) {
      const start = i * pitch + (i ? gap / 2 : 0);
      const end = (i + 1) * pitch - (i === boards - 1 ? 0 : gap / 2);
      box("wood", 0, start, w, end, under, h, country ? 11 : 5);
      // Inset dark splines keep the joins legible in direct sunlight.
      if (i)
        box("dark", r / 2, start - gap, w - r / 2, start, under + 6, h - 3);
    }
    if (country) {
      // Apron, turned legs, and an H-stretcher with a stained centre rail.
      box(
        "lacquer",
        offset - r,
        r,
        w - offset + r,
        depth - r,
        under - 65,
        under,
        6,
      );
      for (const x of xs) {
        for (const y of ys) {
          const turn = spindle(x, y);
          turn("lacquer", 0.9, 0, 23, 1.05);
          turn("lacquer", 0.82, 23, 90, 0.8);
          turn("lacquer", 0.99, 90, 149);
          turn("lacquer", 0.62, 149, 246, 1.48);
          turn("lacquer", 1, 246, 267);
          turn("lacquer", 0.91, 267, under - 65, 0.8);
        }
        box("lacquer", x - r * 0.67, ys[0], x + r * 0.67, ys[1], 99, 140, 4);
      }
      box(
        "wood",
        offset,
        depth / 2 - r * 0.53,
        w - offset,
        depth / 2 + r * 0.53,
        95,
        144,
        5,
      );
    } else {
      // Rectangular steel loops with a concealed spine under the boards.
      for (const x of xs) {
        const left = x - r * 0.8,
          right = x + r * 0.8;
        box("dark", left, r, right, depth - r, 0, 31, 5);
        box("dark", left, r, right, depth - r, under - 31, under, 5);
        for (const y of [r, depth - 2 * r])
          box("dark", left, y, right, y + r, 31, under - 31, 4);
      }
      box(
        "dark",
        offset,
        depth / 2 - r * 0.6,
        w - offset,
        depth / 2 + r * 0.6,
        under - 60,
        under - 4,
        4,
      );
    }
  }
  return parts;
}

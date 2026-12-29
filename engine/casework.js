import { LocalFrame } from "../node_modules/@plandl/3d/dist/furniture.js";

const bevel = (radius) => ({ shape: "rounded", radius });
const knob = { shape: "roller", segments: 16 };

export function frameOf(s, reverse = false) {
  const [a, b, c, d] = s.footprint;
  return new LocalFrame(
    reverse ? [c, d, a, b] : s.footprint,
    Math.hypot(b.x - a.x, b.y - a.y),
    Math.hypot(d.x - a.x, d.y - a.y),
    s.bottom,
  );
}

// Doors use their own panel coordinates. All mouldings and hardware belong to the
// same hinge so they also travel together when the viewer opens a cupboard.
function panel(f, style, x0, x1, z0, z1, face, left, hinged) {
  const w = x1 - x0,
    h = z1 - z0;
  const deco = style === "Art Deco",
    country = style === "Country";
  const parts = [];
  const at = (mat, a, b, z, Z, d, D, form, turn) =>
    parts.push(
      f.box(
        mat,
        x0 + a,
        face + d,
        x0 + b,
        face + D,
        z0 + z,
        z0 + Z,
        form,
        turn,
      ),
    );
  const pullZ = z0 === 3 ? Math.min(66, h * 0.2) : h - Math.min(78, h * 0.24);
  const pullX = left ? w - Math.min(w * 0.25, 46) : Math.min(w * 0.25, 46);
  function frame(mat, offset, width, d) {
    for (const a of [offset, w - offset - width])
      at(mat, a, a + width, offset, h - offset, -6, d);
    for (const z of [offset, h - offset - width])
      at(mat, offset + width, w - offset - width, z, z + width, -6, d);
  }
  if (deco) {
    at("lacquer", 0, w, 0, h, -18, -6, bevel(3));
    frame("metal", w * 0.05, 4, -1);
    frame("metal", w * 0.05 + 9, 2, -3);
    for (const [r, d, D, mat] of [
      [28, -6, 1, "metal"],
      [22, 1, 3, "lacquer"],
      [8, 3, 17, "metal"],
      [16, 17, 23, "metal"],
    ])
      at(mat, pullX - r, pullX + r, pullZ - r, pullZ + r, d, D, knob, true);
  } else if (country) {
    at("wood", 0, w, 0, h, -18, -6, bevel(3));
    const rail = Math.min(44, w * 0.15, h * 0.13);
    frame("lacquer", 0, rail, 0);
    const boards = Math.max(2, Math.round((w - 2 * rail) / 74));
    const step = (w - 2 * rail) / boards;
    for (let i = 0; i < boards; i++)
      at(
        "frame",
        rail + step * i + 1,
        rail + step * (i + 1) - 1,
        rail,
        h - rail,
        -6,
        -3,
        bevel(1),
      );
    at(
      "metal",
      pullX - 10,
      pullX + 10,
      pullZ - 10,
      pullZ + 10,
      -3,
      10,
      knob,
      true,
    );
    at("sanitary", pullX - 17, pullX + 17, pullZ - 17, pullZ + 17, 7, 26, {
      shape: "ellipsoid",
    });
  } else {
    // A recessed finger channel runs behind a flush oak lip.
    const lower = z0 === 3;
    at("dark", 0, w, 0, h, -18, -8);
    at("lacquer", 0, w, lower ? 27 : 0, lower ? h : h - 27, -8, 0, bevel(2));
    at("wood", 0, w, lower ? 0 : h - 8, lower ? 8 : h, -8, 3, bevel(1));
  }
  if (hinged) {
    const dir = f.along.x * f.inward.y - f.along.y * f.inward.x;
    const hinge = f.at(left ? x0 : x1, face);
    const cabinetDoor = {
      side: left ? "left" : "right",
      hinge,
      angle: Math.sign(dir) * (left ? 1 : -1) * Math.PI * 0.47,
    };
    for (const p of parts) p.cabinetDoor = cabinetDoor;
  }
  return parts;
}

export function cabinetParts(s, style) {
  const island = s.fitting === "ISLAND";
  const upper = s.fitting === "WALL_CABINET";
  const f = frameOf(s, s.reverseBase);
  const { width: w, depth: d } = f;
  const top = s.top - s.bottom - (upper ? 0 : 40),
    bottom = upper ? 0 : 100;
  const inset = island ? 20 : 2;
  const count = Math.max(1, Math.ceil((w - 2 * inset) / 630));
  const bay = (w - 2 * inset) / count;
  if (bay < 125 || d < 100 || top - bottom < 210) return s.parts;
  // Preserve the original worktop geometry and its openings under inset appliances.
  // The island backing already respects the stool overhang. Dress just its fronts.
  const parts = s.parts.filter(
    (p) =>
      p.material === "stone" ||
      (!upper && p.bottom === s.bottom) ||
      (island && p.material === "lacquer"),
  );
  const material =
    style === "Art Deco" ? "wood" : style === "Modern" ? "lacquer" : "frame";
  if (!island) {
    const board = (x0, y0, x1, y1, z0, z1) =>
      parts.push(f.box(material, x0, y0, x1, y1, z0, z1));
    board(2, 1, w - 2, 13, bottom, top);
    board(2, 13, w - 2, d - 22, bottom, bottom + 17);
    if (upper) board(2, 13, w - 2, d - 22, top - 17, top);
    for (let i = 0; i <= count; i++) {
      const x = inset + bay * i;
      const z1 =
        (upper ? top - 17 : top) -
        (s.underSink && i > 0 && i < count ? 255 : 0);
      board(
        i === 0 ? 2 : x - (i === count ? 17 : 8),
        13,
        i === count ? w - 2 : x + (i === 0 ? 17 : 8),
        d - 22,
        bottom + 17,
        z1,
      );
    }
  }
  for (let i = 0; i < count; i++) {
    const a = inset + i * bay;
    const face = island ? d - 2 : d - 1;
    parts.push(
      ...panel(
        f,
        style,
        a + 2,
        a + bay - 2,
        bottom + 3,
        top - 3,
        face,
        i % 2 === 0,
        !island,
      ),
    );
    if (island) continue;
    const mid = a + bay / 2;
    const shelf = bottom + (top - bottom) * (s.underSink ? 0.36 : 0.48);
    parts.push(
      f.box(
        material,
        a + (i ? 8 : 17),
        16,
        a + bay - (i === count - 1 ? 17 : 8),
        d - 32,
        shelf - 17,
        shelf,
      ),
    );
    const radius = Math.min(107, (d - 74) / 2, (bay - 60) / 2);
    if (radius < 35) continue;
    const y = (d - 20) / 2;
    if (!s.underSink) {
      // Stacks of glazed dishes with rolled lips.
      const plates = Math.min(5, Math.floor((top - shelf - 30) / 17));
      for (let j = 0; j < plates; j++) {
        const z = shelf + 17 * j;
        parts.push(
          f.ellipse(
            "sanitary",
            mid,
            y,
            radius * 0.72,
            radius * 0.72,
            z,
            z + 12,
            { shape: "round", taper: 1.34 },
            20,
          ),
          f.ellipse(
            j === plates - 1 ? "sanitary" : material,
            mid,
            y,
            radius,
            radius,
            z + 12,
            z + 17,
            undefined,
            20,
          ),
        );
      }
    }
    if (shelf - bottom > 183) {
      // Graduated pantry jars. Keep the shelf under a basin clear for plumbing.
      const jars = bay > 340 ? 3 : 2,
        r = Math.min(radius * 0.55, (bay - 54) / (jars * 2.4));
      for (let j = 0; j < jars; j++) {
        const x = mid + (j - (jars - 1) / 2) * r * 2.32;
        const base = bottom + 17,
          h = 92 + (j % 3) * 20;
        parts.push(
          f.ellipse(
            j % 2 ? "stone" : "lacquer",
            x,
            y,
            r,
            r,
            base,
            base + h,
            undefined,
            16,
          ),
          f.ellipse(
            style === "Art Deco" ? "metal" : "wood",
            x,
            y,
            r + 2,
            r + 2,
            base + h,
            base + h + 12,
            undefined,
            16,
          ),
        );
      }
    }
  }
  return parts;
}

export function applianceParts(s, style) {
  const f = frameOf(s);
  const { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "Art Deco",
    country = style === "Country";
  const hardware = country ? "copper" : deco ? "metal" : "dark";
  const parts = [s.parts[0], ...s.parts.filter((p) => p.material === "stone")];
  const box = (mat, x, X, y, Y, z, Z, r) =>
    parts.push(f.box(mat, x, y, X, Y, z, Z, r ? bevel(r) : undefined));
  if (s.fitting === "FRIDGE") {
    const split = h * (country ? 0.69 : deco ? 0.37 : 0.32),
      twin = !country && w >= 580;
    for (const [z0, z1] of [
      [15, split - 5],
      [split + 5, h - 3],
    ]) {
      const n = twin && z0 > split ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const l = (i * w) / n + 3,
          r = ((i + 1) * w) / n - 3;
        const x = n === 2 ? (i ? l + 30 : r - 30) : r - 48;
        box(
          country ? "frame" : deco ? "lacquer" : "appliance",
          l,
          r,
          d - 30,
          d - 2,
          z0,
          z1,
          country ? 28 : deco ? 10 : 4,
        );
        if (country) {
          const z = z0 > split ? z0 + 110 : z1 - 110;
          box("copper", r - 215, r - 38, d + 15, d + 34, z - 11, z + 11, 8);
          for (const t of [r - 201, r - 52])
            box("metal", t - 8, t + 8, d - 2, d + 16, z - 10, z + 10, 5);
        } else if (deco) {
          for (const z of [z0 + 25, z1 - 31])
            box("metal", l + 10, r - 10, d - 2, d + 2, z, z + 6);
          const z = (z0 + z1) / 2;
          for (const direction of [-1, 1]) {
            const v = z + direction * 153;
            box("metal", x - 10, x + 10, d - 2, d + 19, v - 7, v + 7);
          }
          parts.push(f.ellipse("metal", x, d + 18, 10, 10, z - 173, z + 173));
        } else {
          box(
            "dark",
            l + 14,
            r - 14,
            d - 2,
            d + 5,
            z0 > split ? z0 + 13 : z1 - 37,
            z0 > split ? z0 + 37 : z1 - 13,
            3,
          );
          if (z0 > split && !i) {
            box(
              "black-glass",
              l + 33,
              l + 124,
              d - 2,
              d + 3,
              h * 0.72,
              h * 0.82,
              4,
            );
            for (let j = 0; j < 3; j++)
              box(
                "lens",
                l + 48 + j * 20,
                l + 58 + j * 20,
                d + 3,
                d + 5,
                h * 0.78,
                h * 0.79,
              );
          }
        }
      }
    }
  } else {
    parts.push(...panel(f, style, 5, w - 5, 40, h - 119, d + 8, true, false));
    box("black-glass", 8, w - 8, d - 10, d, h - 110, h - 12, 5);
    box("tint", w * 0.39, w * 0.61, d, d + 2, h - 92, h - 34);
    for (let i = 0; i < 3; i++)
      box(
        i === 0 ? "lens" : hardware,
        26 + 26 * i,
        40 + 26 * i,
        d,
        d + 3,
        h - 74,
        h - 60,
        3,
      );
    const r = country ? 22 : deco ? 17 : 12;
    parts.push(
      f.box(
        hardware,
        w - 53 - r,
        d,
        w - 53 + r,
        d + 10,
        h - 61 - r,
        h - 61 + r,
        knob,
        true,
      ),
    );
  }
  return parts;
}

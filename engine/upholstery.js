import { frameOf } from "./casework.js";

const bevel = (radius) => ({ shape: "rounded", radius });
const roller = { shape: "roller", segments: 16 };

export function bedding(s, style, base) {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "Art Deco",
    country = style === "Country";
  // The duvet folds back over the top edge of a separate throw.
  const parts = [
    ...base,
    f.box("linen", 6, d * 0.34, w - 6, d * 0.42, h - 12, h + 32, bevel(20)),
  ];
  const hem = d * (deco ? 0.71 : country ? 0.67 : 0.78);
  const cloth = country ? "lacquer" : "linen";
  parts.push(f.box(cloth, -8, hem, w + 8, d * 0.967, h - 8, h + 22, bevel(12)));
  if (country) {
    // Woven stripes along the selvedge and a fringed edge.
    for (let j = 0; j < 3; j++) {
      const y = hem + 22 + j * 23;
      parts.push(
        f.box("soft", 6, y, w - 6, y + (j === 1 ? 13 : 6), h + 21, h + 24),
      );
    }
    const count = Math.max(1, Math.floor(w / 33));
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) * w) / count;
      parts.push(
        f.box(
          "linen",
          x - 5,
          hem - 27,
          x + 5,
          hem + 3,
          h + 1,
          h + 11,
          bevel(4),
        ),
      );
    }
  } else if (deco) {
    for (const y of [hem + 32, d * 0.967 - 58])
      for (const offset of [0, 17])
        parts.push(
          f.box("soft", 8, y + offset, w - 8, y + offset + 6, h + 21, h + 24),
        );
    const mid = (hem + d * 0.967) / 2;
    const count = Math.max(1, Math.floor(w / 210)),
      step = w / count;
    for (let j = 0; j < count; j++) {
      const x = (j + 0.5) * step;
      for (const [r, m, z] of [
        [69, "soft", 23],
        [47, "linen", 25],
        [22, "soft", 27],
      ])
        parts.push(
          f.polygon(
            m,
            [
              { a: x - r, d: mid },
              { a: x, d: mid + r },
              { a: x + r, d: mid },
              { a: x, d: mid - r },
            ],
            h + z - 2,
            h + z,
          ),
        );
    }
  } else {
    const n = Math.max(2, Math.round(w / 145));
    for (let i = 1; i < n; i++) {
      const x = (i * w) / n;
      parts.push(
        f.box(
          "soft",
          x - 1.5,
          hem + 12,
          x + 1.5,
          d * 0.967 - 12,
          h + 21,
          h + 23,
        ),
      );
    }
  }
  // Independent lumbar cushions, sized to the actual compiled pillows.
  for (const p of s.parts.filter(
    (p) => p.material === "linen" && p.top > s.top,
  )) {
    const pillow = frameOf(p);
    const r = pillow.width * 0.31,
      x = pillow.width * 0.5,
      y = pillow.depth;
    parts.push(
      pillow.box(
        deco ? "soft" : country ? "frame" : "wood",
        x - r,
        y - 93,
        x + r,
        y + 39,
        20,
        207,
        deco ? roller : bevel(country ? 54 : 27),
      ),
    );
    if (deco)
      for (const sign of [-1, 1]) {
        const t = x + sign * (r - 19);
        parts.push(
          pillow.box("linen", t - 5, y - 96, t + 5, y + 42, 18, 209, roller),
        );
      }
  }
  return parts;
}

export function seating(s, style, base) {
  const deco = style === "Art Deco",
    country = style === "Country";
  const parts = [...base];
  for (const p of s.parts) {
    if (p.material !== "soft" || p.footprint.length !== 4) continue;
    const f = frameOf(p),
      { width: w, depth: d } = f,
      h = p.top - p.bottom;
    if (h === 130) {
      // Welt the front of each seat cushion, including the return of a corner sofa.
      const trim = country ? "linen" : deco ? "metal" : "soft";
      const welt = deco ? 6 : country ? 8 : 4;
      parts.push(
        f.box(
          trim,
          24,
          d - 2,
          w - 24,
          d + welt,
          h * 0.54,
          h * 0.54 + welt,
          bevel(2),
        ),
      );
      if (country) {
        for (const x of [w * 0.25, w * 0.75])
          parts.push(
            f.ellipse("wood", x, d * 0.65, 10, 10, h - 2, h + 3, undefined, 12),
          );
      }
    } else if (h === 550) {
      // Work in each arm's frame. A curved roll, inset channel, or flush rail.
      const rail = deco ? "metal" : country ? "wood" : "dark";
      const r = Math.min(66, w * 0.37);
      const armTop =
        (base.find((arm) => arm.footprint === p.footprint)?.top ?? p.top) -
        p.bottom;
      if (w >= d) continue;
      if (country)
        parts.push(
          f.box(
            "linen",
            w * 0.5 - r,
            25,
            w * 0.5 + r,
            d - 26,
            armTop - r,
            armTop + r,
            roller,
            true,
          ),
        );
      else if (deco) {
        for (let i = 0; i < 3; i++)
          parts.push(
            f.box(
              rail,
              w * (0.1 + i * 0.04),
              35,
              w * (0.9 - i * 0.04),
              d - 43,
              armTop - 3 + i * 8,
              armTop + 5 + i * 8,
            ),
          );
        parts.push(
          f.box(
            "soft",
            22,
            26,
            w - 22,
            d - 38,
            armTop + 21,
            armTop + 60,
            bevel(19),
          ),
        );
      } else
        parts.push(
          f.box(
            rail,
            12,
            20,
            w - 12,
            d - 24,
            armTop - 1,
            armTop + 10,
            bevel(5),
          ),
        );
    }
    if (h === 240) {
      // Slender shadow line, stepped brass stretcher or a broad timber base.
      const rail = deco ? "metal" : country ? "wood" : "dark";
      parts.push(
        f.box(
          rail,
          14,
          14,
          w - 14,
          d - 14,
          country ? -40 : -18,
          15,
          bevel(deco ? 6 : 3),
        ),
      );
      if (deco) parts.push(f.box("dark", 26, 26, w - 26, d - 26, -31, -18));
    }
  }
  return parts;
}

export function bedside(s, style) {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "Art Deco",
    country = style === "Country";
  const parts = s.parts.filter((p) => p.bottom >= s.top);
  const mat = country ? "wood" : "lacquer",
    trim = country ? "copper" : deco ? "metal" : "dark";
  const base = country ? 118 : deco ? 58 : 30;
  if (country) {
    for (const x of [28, w - 28])
      for (const y of [28, d - 28])
        parts.push(
          f.ellipse(
            "wood",
            x,
            y,
            17,
            17,
            0,
            base,
            { shape: "round", taper: 1.35 },
            16,
          ),
        );
  } else parts.push(f.box(trim, 15, 17, w - 15, d - 17, 0, base, bevel(9)));
  parts.push(
    f.box(mat, 0, 0, w, d - 19, base, h - 22, bevel(deco ? 28 : 6)),
    f.box(
      country ? "wood" : "stone",
      0,
      0,
      w,
      d,
      h - 22,
      h,
      bevel(deco ? 11 : 4),
    ),
  );
  const count = deco ? 3 : 2,
    step = (h - base - 22) / count;
  for (let j = 0; j < count; j++) {
    const z = base + step * j;
    parts.push(f.box(mat, 6, d - 19, w - 6, d, z + 3, z + step - 2, bevel(5)));
    if (deco || country) {
      if (deco)
        for (let i = 0; i < 12; i++) {
          const x = 18 + ((w - 36) * (i + 0.5)) / 12;
          parts.push(
            f.box(
              "wood",
              x - 11,
              d - 1,
              x + 11,
              d + 6,
              z + 9,
              z + step - 8,
              bevel(3),
            ),
          );
        }
      const r = deco ? 22 : 16;
      parts.push(
        f.box(
          trim,
          w / 2 - r,
          d,
          w / 2 + r,
          d + 17,
          z + step / 2 - r,
          z + step / 2 + r,
          roller,
          true,
        ),
      );
    } else
      parts.push(
        f.box(
          "dark",
          22,
          d - 1,
          w - 22,
          d + 3,
          z + step - 18,
          z + step - 8,
          bevel(2),
        ),
      );
  }
  return parts;
}

export function cotParts(s, style) {
  const deco = style === "Art Deco",
    country = style === "Country";
  const parts = s.parts.map((p) => {
    if (p.material !== "wood") return p;
    const f = frameOf(p);
    if (f.width <= 20 && f.depth <= 20)
      return deco || country
        ? f.ellipse(
            country ? "wood" : "metal",
            f.width / 2,
            f.depth / 2,
            country ? 8 : 7,
            country ? 8 : 7,
            0,
            p.top - p.bottom,
            undefined,
            12,
          )
        : { ...p, material: "lacquer" };
    return p;
  });
  for (const post of s.parts.filter((p) => p.bottom === s.bottom)) {
    const f = frameOf(post),
      h = post.top - post.bottom;
    if (country)
      parts.push(
        f.box("wood", 0, 0, 45, 45, h - 3, h + 42, { shape: "ellipsoid" }),
      );
    else if (deco) {
      for (const [i, inset] of [0, 5, 10].entries())
        parts.push(
          f.box(
            i === 1 ? "lacquer" : "metal",
            inset,
            inset,
            45 - inset,
            45 - inset,
            h + i * 8,
            h + i * 8 + 8,
          ),
        );
    } else parts.push(f.box("lacquer", 0, 0, 45, 45, h - 1, h + 12, bevel(4)));
  }
  return parts;
}

export function stool(s, style) {
  const deco = style === "Art Deco",
    country = style === "Country";
  const f = frameOf(s),
    c = f.width / 2,
    h = s.top - s.bottom;
  const parts = country ? [] : s.parts.slice(0, 4);
  if (country) {
    for (const x of [c * 0.42, c * 1.58])
      for (const y of [c * 0.42, c * 1.58]) {
        parts.push(
          f.ellipse(
            "wood",
            x,
            y,
            18,
            18,
            0,
            h - 49,
            { shape: "round", taper: 1.22 },
            12,
          ),
        );
        parts.push(f.ellipse("metal", x, y, 21, 21, 0, 32, undefined, 12));
      }
    for (const x of [c * 0.42, c * 1.58])
      parts.push(f.box("wood", x - 10, c * 0.42, x + 10, c * 1.58, 181, 201));
    parts.push(
      f.box("wood", c * 0.42, c * 0.42 - 12, c * 1.58, c * 0.42 + 12, 181, 201),
    );
    parts.push(
      f.box("wood", 5, 5, c * 2 - 5, c * 2 - 5, h - 50, h - 24, bevel(10)),
      f.box("linen", 11, 11, c * 2 - 11, c * 2 - 11, h - 24, h, bevel(12)),
    );
  } else if (deco) {
    parts.push(
      f.ellipse("metal", c, c, c - 8, c - 8, h - 50, h - 37),
      f.ellipse("soft", c, c, c - 11, c - 11, h - 37, h, {
        shape: "round",
        taper: 0.95,
      }),
    );
    for (let i = 0; i < 8; i++) {
      const theta = (i * Math.PI) / 4;
      parts.push(
        f.ellipse(
          "linen",
          c + Math.sin(theta) * c * 0.63,
          c + Math.cos(theta) * c * 0.63,
          6,
          6,
          h - 1,
          h + 3,
          undefined,
          10,
        ),
      );
    }
  } else
    parts.push(
      f.box("dark", 9, 9, c * 2 - 9, c * 2 - 9, h - 50, h - 21, bevel(12)),
      f.box("soft", 12, 12, c * 2 - 12, c * 2 - 12, h - 21, h, bevel(10)),
    );
  return parts;
}

export function officeChair(s, style) {
  const deco = style === "Art Deco",
    country = style === "Country";
  // Preserve the five-wheel base and the moulded, curved back.
  return s.parts.flatMap((p) => {
    if (p.footprint.length !== 4 || p.top - p.bottom !== 22) return p;
    const f = frameOf(p),
      { width: w, depth: d } = f;
    return [
      {
        ...p,
        material: deco ? "metal" : country ? "wood" : "dark",
        form: bevel(country ? 7 : 3),
      },
      f.box(
        country ? "linen" : "soft",
        0,
        5,
        w,
        d - 5,
        21,
        deco ? 50 : country ? 40 : 33,
        bevel(deco ? 14 : 5),
      ),
    ];
  });
}

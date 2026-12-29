import { coatRack, shoeBench } from "./entryway.js";
import { frameOf } from "./casework.js";

const rounded = (radius) => ({ shape: "rounded", radius });
const roller = { shape: "roller", segments: 16 };

// Trim follows the actual glass and leaves the reflective plane untouched.
// Oval vanity mirrors use the compiler's lofted outer moulding.
export function mirrorParts(s, style) {
  const deco = style === "Art Deco",
    country = style === "Country";
  const mat = country ? "wood" : deco ? "metal" : "dark";
  const parts = [];
  for (const p of s.parts) {
    if (p.material !== "metal" || p.footprint.length !== 4) {
      parts.push(p);
      continue;
    }
    const f = frameOf(p),
      { width: w, depth: d } = f,
      h = p.top - p.bottom;
    parts.push({ ...p, material: mat });
    if (p.form?.shape === "loft") {
      // Extrude only the rim, never the glass.
      parts.push({
        ...p,
        footprint: p.footprint.map((point, i) => {
          const extra = country ? 12 : deco ? 7 : 2;
          return f.at(i === 1 || i === 2 ? w : 0, i < 2 ? d : d + extra);
        }),
        material: country ? "wood" : deco ? "metal" : "trim",
      });
      continue;
    }
    if (w < 5 || h < 5) continue;
    const horizontal = w > h;
    function bead(inset, size, depth, material) {
      parts.push(
        f.box(
          material,
          horizontal ? 0 : inset,
          d,
          horizontal ? w : inset + size,
          d + depth,
          horizontal ? inset : 0,
          horizontal ? inset + size : h,
          rounded(Math.min(3, size / 3)),
        ),
      );
    }
    const size = Math.min(w, h);
    if (country) {
      bead(0, size, 10, mat);
      if (horizontal) parts.push(f.box("wood", 0, d, w, d + 22, 0, h, roller));
    } else if (deco) {
      bead(0, size * 0.25, 9, mat);
      bead(size * 0.28, size * 0.41, 5, "lacquer");
      bead(size * 0.72, size * 0.28, 9, mat);
    } else bead(size * 0.38, size * 0.24, 2, "trim");
  }
  return parts;
}

// The panel, bezel and pedestal are one appliance. Only the cabinetry
// underneath changes with the interior style. Work in panel coordinates
// so the inset glass and the physical frame share the compiled face.
function televisionParts(s, panel) {
  const f = frameOf(panel);
  const w = f.width,
    d = f.depth,
    h = panel.top - panel.bottom;
  const foot = s.top - panel.bottom,
    mid = w / 2;
  const base = Math.min(w * 0.17, 212);
  const parts = [
    panel,
    f.box(
      "dark",
      mid - base,
      -d,
      mid + base,
      d * 3.4,
      foot,
      foot + 10,
      rounded(4),
    ),
    f.box(
      "trim",
      mid - base + 4,
      -d + 3,
      mid + base - 4,
      d * 3.4 - 3,
      foot + 10,
      foot + 13,
      rounded(1),
    ),
    f.box(
      "dark",
      mid - 39,
      -d * 0.46,
      mid + 39,
      d * 0.65,
      foot + 13,
      55,
      rounded(4),
    ),
    f.box("dark", w * 0.18, -d * 0.72, w * 0.82, 0, 17, h * 0.43, rounded(6)),
    f.box("black-glass", 4, d, w - 4, d + 3, 2, 17, rounded(1)),
    f.box("trim", 7, d + 2, w - 7, d + 4, 2, 4),
    f.box("trim", mid - 15, d + 3, mid + 15, d + 4, 8, 11),
    f.box("black-glass", 1, d, 8, d + 3, 17, h - 8),
    f.box("black-glass", w - 8, d, w - 1, d + 3, 17, h - 8),
    f.box("black-glass", 4, d, w - 4, d + 3, h - 8, h - 2),
  ];
  for (const side of [0.22, 0.78]) {
    for (let i = 0; i < 12; i++) {
      const x = side * w + (i - 5.5) * w * 0.008;
      parts.push(
        f.box(
          "black-glass",
          x - 1.6,
          -d * 0.72 - 1,
          x + 1.6,
          -d * 0.72,
          h * 0.32,
          h * 0.395,
        ),
      );
    }
  }
  return parts;
}

export function mediaParts(s, style) {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "Art Deco",
    country = style === "Country";
  const panel = s.parts.find(
    (p) =>
      p.material === "dark" &&
      p.bottom > s.top &&
      p.top - p.bottom > 100 &&
      p.footprint.length === 4,
  );
  const parts = s.parts.filter(
    (p) =>
      p.material !== "dark" ||
      (!panel && p.bottom >= s.top) ||
      p.bottom === s.bottom,
  );
  if (panel) parts.push(...televisionParts(s, panel));
  const n = Math.max(2, Math.round(w / 560)),
    step = w / n;
  for (let j = 0; j < n; j++) {
    const x = step * j;
    if (deco) {
      parts.push(f.box("lacquer", x + 2, d, x + step - 2, d + 8, 65, h - 5));
      for (let i = 0; i < 9; i++) {
        const a = x + ((i + 0.5) * step) / 9;
        parts.push(
          f.box(
            "wood",
            a - step / 21,
            d + 8,
            a + step / 21,
            d + 15,
            73,
            h - 13,
            rounded(3),
          ),
        );
      }
      const mid = x + step / 2;
      parts.push(
        f.box(
          "metal",
          mid - 29,
          d + 14,
          mid + 29,
          d + 24,
          h * 0.53 - 29,
          h * 0.53 + 29,
          roller,
          true,
        ),
      );
    } else if (country) {
      parts.push(f.box("lacquer", x + 3, d, x + step - 3, d + 6, 66, h - 6));
      for (const a of [x + 3, x + step - 32])
        parts.push(
          f.box("wood", a, d + 6, a + 29, d + 16, 66, h - 6, rounded(3)),
        );
      for (const z of [66, h - 35])
        parts.push(
          f.box(
            "wood",
            x + 32,
            d + 6,
            x + step - 32,
            d + 16,
            z,
            z + 29,
            rounded(3),
          ),
        );
      parts.push(
        f.box(
          "copper",
          x + step / 2 - 14,
          d + 6,
          x + step / 2 + 14,
          d + 26,
          h - 84,
          h - 56,
          roller,
          true,
        ),
      );
    } else {
      parts.push(f.box("dark", x + 2, d, x + step - 2, d + 6, 63, h - 4));
      for (let k = 0; k < 2; k++) {
        const half = (h - 67) / 2;
        parts.push(
          f.box(
            "lacquer",
            x + 3,
            d + 6,
            x + step - 3,
            d + 12,
            65 + half * k,
            65 + half * (k + 1) - 13,
          ),
        );
      }
    }
  }
  return parts;
}

// Use a part's local axes for accessories since the compiler can mirror,
// clip or rotate the containing item, particularly in placed buildings.
export function accessories(s, style) {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "Art Deco",
    country = style === "Country";
  const mat = country ? "wood" : deco ? "metal" : "dark";
  const parts = [...s.parts];
  if (s.fitting === "HOOKS") return coatRack(s, style);
  if (s.fitting === "SHOE_BENCH") return shoeBench(s, style);
  if (s.fitting === "HEATER") {
    const n = country ? 6 : deco ? 11 : 4;
    for (let j = 0; j < n; j++) {
      const x = ((w - 42) / n) * j + 21,
        b = (w - 42) / n;
      if (country)
        parts.push(
          f.box(
            "cast-iron",
            22,
            d,
            w - 22,
            d + 9,
            104 + j * 51,
            135 + j * 51,
            rounded(6),
          ),
        );
      else
        parts.push(
          f.box(
            deco ? "metal" : "trim",
            x,
            d,
            x + b * (deco ? 0.2 : 0.8),
            d + 7,
            110,
            h * 0.78 - 60,
            rounded(2),
          ),
        );
    }
    for (const x of [0.35, 0.65])
      parts.push(
        f.box(
          "metal",
          x * w - 12,
          d,
          x * w + 12,
          d + 15,
          h * 0.78 - 44,
          h * 0.78 - 20,
          roller,
          true,
        ),
      );
  } else if (s.fitting === "PLANTER") {
    const top = s.parts[0].top - s.bottom;
    if (country) {
      const n = Math.max(3, Math.round(w / 92));
      for (let i = 0; i < n; i++)
        parts.push(
          f.box(
            "wood",
            (i * w) / n + 2,
            d,
            ((i + 1) * w) / n - 2,
            d + 8,
            4,
            top - 4,
            rounded(3),
          ),
        );
    } else {
      const ys = deco ? [12, 25, top - 32, top - 19] : [top - 28];
      for (const z of ys)
        parts.push(f.box(mat, -2, -2, w + 2, d + 2, z, z + (deco ? 5 : 16)));
    }
  }
  return parts;
}

// Corner tubs, special basins and bidets have fixed rims and drains. Restyle
// their mixer stems independently, directly above the actual compiled deck.
export function fixtureTrim(s, style) {
  const deco = style === "Art Deco",
    country = style === "Country";
  const parts = [...s.parts];
  if (s.fitting === "TOILET" && s.parts.length > 4) {
    const tank = s.parts[7];
    if (tank?.footprint.length !== 4) return parts;
    const f = frameOf(tank),
      w = f.width,
      d = f.depth,
      h = tank.top - tank.bottom;
    parts.push(
      f.box(
        country ? "wood" : deco ? "metal" : "dark",
        2,
        0,
        w - 2,
        d + 3,
        h,
        h + (deco ? 16 : country ? 27 : 7),
        rounded(3),
      ),
    );
    return parts;
  }
  const tap = s.parts.find(
    (p) =>
      p.material === "metal" && p.footprint.length > 8 && p.top - p.bottom > 90,
  );
  if (!tap) return parts;
  const spout = s.parts.find(
    (p) =>
      p.material === "metal" &&
      p.footprint.length === 4 &&
      p.bottom > tap.bottom &&
      p.top <= tap.top,
  );
  if (!spout) return parts;
  const f = frameOf(spout),
    center = f.width / 2;
  const z = tap.bottom - spout.bottom;
  const material = country ? "copper" : deco ? "metal" : "dark";
  parts.splice(parts.indexOf(tap), 1, { ...tap, material });
  parts.splice(parts.indexOf(spout), 1, { ...spout, material });
  if (country) {
    for (const sign of [-1, 1]) {
      const x = center + sign * 55;
      parts.push(
        f.ellipse("copper", x, 0, 15, 15, z, z + 38),
        f.box("sanitary", x - 23, -7, x + 23, 7, z + 38, z + 48, rounded(4)),
        f.box("sanitary", x - 7, -23, x + 7, 23, z + 39, z + 49, rounded(4)),
      );
    }
  } else if (deco) {
    for (let i = 0; i < 3; i++)
      parts.push(
        f.ellipse(
          i === 1 ? "lacquer" : "metal",
          center,
          0,
          34 - i * 4,
          34 - i * 4,
          z + i * 9,
          z + i * 9 + 9,
          undefined,
          8,
        ),
      );
  } else
    parts.push(
      f.box("dark", center - 23, -23, center + 23, 23, z, z + 15, rounded(3)),
    );
  return parts;
}

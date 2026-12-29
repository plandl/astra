import { frameOf } from "./casework.js";

const round = (radius) => ({ shape: "rounded", radius });
const roller = { shape: "roller", segments: 12 };
const bulb = { shape: "ellipsoid" };

// Use the actual coat and peg positions in the compiled rack. A narrow
// rack without room for a garment keeps its empty hooks.
export function coatRack(s, style) {
  const f = frameOf(s),
    { width: w, depth: d } = f;
  const back = s.parts[0],
    board = frameOf(back).depth;
  const deco = style === "Art Deco",
    country = style === "Country";
  const fittings = deco ? "metal" : country ? "wood" : "dark";
  const parts = [{ ...back, material: deco ? "lacquer" : "wood" }];
  const height = back.top - s.bottom;
  const low = back.bottom - s.bottom;
  const along = (p) =>
    (p.x - f.start.x) * f.along.x + (p.y - f.start.y) * f.along.y;
  const centre = (p) =>
    p.footprint.reduce((n, v) => n + along(v), 0) / p.footprint.length;
  const rod = (mat, x, r, a, b, z) =>
    parts.push(f.box(mat, x - r, a, x + r, b, z - r, z + r, roller, true));
  if (d < 56 || w < 145) return s.parts;
  if (country) {
    parts.push(f.box("wood", 0, 0, w, d - 8, height - 19, height, round(4)));
    for (const x of [34, w - 34])
      parts.push(
        f.box(
          "wood",
          x - 10,
          board,
          x + 10,
          d * 0.58,
          height - 51,
          height - 19,
          round(5),
        ),
      );
  } else if (deco) {
    for (const z of [low + 8, low + 17, height - 21, height - 12])
      parts.push(f.box("metal", 5, board, w - 5, board + 3, z, z + 4));
  } else {
    parts.push(f.box("dark", 0, board, w, board + 5, height - 11, height));
  }
  for (const p of s.parts.slice(1)) {
    const x = centre(p);
    if (p.material === "metal" && p.top - p.bottom === 16) {
      const z = p.top - s.bottom - 6;
      if (country) {
        rod("wood", x, 12, board, d - 19, z);
        rod("wood", x, 19, d - 19, d - 5, z + 3);
        rod("metal", x, 5, d - 5, d - 2, z + 3);
      } else {
        if (deco) {
          rod("metal", x, 26, board, board + 6, z);
          rod("dark", x, 19, board + 6, board + 8, z);
        } else {
          parts.push(
            f.box(
              "dark",
              x - 15,
              board,
              x + 15,
              board + 7,
              z - 29,
              z + 28,
              round(3),
            ),
          );
          for (const sign of [-1, 1])
            rod("metal", x, 3, board + 7, board + 10, z + sign * 18);
        }
        rod(fittings, x, 7, board + 6, d - 12, z);
        parts.push(
          f.box(fittings, x - 7, d - 21, x + 7, d - 7, z - 7, z + 31, round(5)),
        );
        if (deco)
          parts.push(
            f.box("metal", x - 11, d - 25, x + 11, d - 3, z + 22, z + 44, bulb),
          );
      }
    }
    if (p.form?.shape !== "round" || p.footprint.length < 8) continue;
    // Identify the central drape, excluding the two narrower sleeves.
    if (
      Math.max(...p.footprint.map(along)) -
        Math.min(...p.footprint.map(along)) <
      225
    )
      continue;
    const z0 = p.bottom - s.bottom;
    const high = low + 80;
    const fabric = p.material;
    const y = (t) => board + (d - board) * t;
    const z = (t) => z0 + t * (high - z0);
    function profile(mat, shape, from, to, inset = 0) {
      const sections = inset
        ? [
            [from, inset],
            [(from + to) / 2, 0],
            [to, inset],
          ]
        : [
            [from, 0],
            [to, 0],
          ];
      parts.push(
        f.loft(
          mat,
          sections.map(([depth, pad]) => ({
            d: y(depth),
            ring: shape.map(([a, b]) => ({ a: x + a * (1 - pad), z: z(b) })),
          })),
        ),
      );
    }
    // The hanger's curved neck terminates over the peg.
    const knots = [
      [-15, 0.52, -9],
      [-13, 0.52, 9],
      [0, 0.52, 16],
      [14, 0.52, 6],
      [0, 0.52, -24],
      [0, 0.52, -54],
    ].map(([u, v, h]) => ({ ...f.at(x + u, y(v)), z: s.bottom + high + h }));
    parts.push(
      f.box("metal", x - 18, y(0.45), x + 18, y(0.61), high - 58, high + 20, {
        shape: "hose",
        radius: 3,
        knots,
      }),
    );
    profile(
      "wood",
      [
        [-164, 0.807],
        [0, 0.956],
        [164, 0.807],
        [164, 0.786],
        [0, 0.912],
        [-164, 0.786],
      ],
      0.35,
      0.57,
    );
    const hem = deco ? 166 : country ? 151 : 147;
    profile(
      fabric,
      [
        [-hem, 0.015],
        [-85, 0],
        [0, 0.012],
        [79, 0],
        [hem, 0.015],
        [132, 0.46],
        [157, 0.8],
        [46, 0.913],
        [-46, 0.913],
        [-157, 0.8],
        [-132, 0.46],
      ],
      0.1,
      0.77,
      0.055,
    );
    for (const sign of [-1, 1]) {
      const mirror = (shape) => shape.map(([u, t]) => [u * sign, t]);
      profile(
        fabric,
        mirror([
          [124, 0.14],
          [186, 0.124],
          [197, 0.47],
          [180, 0.743],
          [148, 0.807],
          [119, 0.69],
          [137, 0.49],
        ]),
        0.16,
        0.85,
        0.05,
      );
      profile(
        fabric,
        mirror([
          [125, 0.14],
          [185, 0.122],
          [188, 0.173],
          [127, 0.19],
        ]),
        0.37,
        0.9,
      );
      const trim = country ? "linen" : fabric;
      profile(
        trim,
        mirror([
          [38, 0.918],
          [117, 0.834],
          [77, 0.776],
          [98, 0.75],
          [0, 0.526],
        ]),
        0.65,
        0.892,
      );
      profile(
        fabric,
        mirror([
          [55, 0.275],
          [104, 0.373],
          [110, 0.355],
          [62, 0.26],
        ]),
        0.763,
        0.84,
      );
      if (deco)
        for (let i = 0; i < 4; i++)
          rod("metal", x + sign * 23, 6, y(0.77), y(0.87), z(0.22 + i * 0.094));
    }
    if (!deco) {
      parts.push(
        f.box(
          country ? "wood" : "dark",
          x - 2,
          y(0.77),
          x + 2,
          y(0.81),
          z(0.015),
          z(0.535),
        ),
      );
      if (country)
        for (let i = 0; i < 4; i++)
          rod("wood", x, 8, y(0.81), y(0.9), z(0.16 + i * 0.112));
      else
        parts.push(
          f.box(
            "metal",
            x - 5,
            y(0.81),
            x + 5,
            y(0.93),
            z(0.476),
            z(0.526),
            round(2),
          ),
        );
    }
    if (deco)
      parts.push(
        f.box(
          "wood",
          x - 143,
          y(0.77),
          x + 143,
          y(0.85),
          z(0.39),
          z(0.435),
          round(3),
        ),
      );
    if (country) {
      profile(
        "soft",
        [
          [28, 0.825],
          [78, 0.845],
          [105, 0.333],
          [55, 0.311],
        ],
        0.89,
        0.96,
      );
      for (let j = 0; j < 2; j++)
        profile(
          "linen",
          [
            [54, 0.342 + j * 0.033],
            [104, 0.364 + j * 0.033],
            [103, 0.38 + j * 0.033],
            [53, 0.358 + j * 0.033],
          ],
          0.96,
          0.995,
        );
    }
  }
  return parts;
}

// Progress from the heel to a swept toe. Both shoes stay inside their
// original shelf space, including the raised welt and heel collar.
function footwear(parts, p, style, index) {
  const f = frameOf(p),
    w = f.width,
    d = f.depth,
    h = p.top - p.bottom;
  if (w < 36 || h < 36 || d < 100) {
    parts.push(p);
    return;
  }
  const deco = style === "Art Deco",
    country = style === "Country";
  const pair = Math.floor(index / 2);
  const upper = country
    ? pair % 3
      ? "wood"
      : "dark"
    : deco
      ? pair % 2
        ? "wood"
        : "dark"
      : p.material;
  const sole = deco || country ? "dark" : "linen";
  const welt = country ? "dark" : deco ? "wood" : "soft";
  const shift = index % 2 ? 1 : -1;
  const sections = [
    [0, 0.24, 0.61],
    [0.055, 0.39, 0.82],
    [0.2, 0.44, 0.78],
    [0.34, 0.405, 0.81],
    [0.42, 0.41, 0.95],
    [0.585, 0.475, 0.68],
    [0.73, 0.49, 0.53],
    [0.9, 0.413, 0.46],
    [0.98, 0.25, 0.36],
    [1, 0.095, 0.3],
  ];
  function loft(mat, form) {
    parts.push(
      f.loft(
        mat,
        sections.map(([t, r, top]) => ({
          d: d * t,
          ring: form(top).map(([u, v]) => ({
            a: w * (0.5 + u * r + shift * 0.047 * Math.max(0, t - 0.67)),
            z: h * v,
          })),
        })),
      ),
    );
  }
  loft(sole, () => [
    [-0.94, 0],
    [0.94, 0],
    [1, 0.065],
    [1, 0.16],
    [-1, 0.16],
    [-1, 0.065],
  ]);
  loft(welt, () => [
    [-1, 0.16],
    [1, 0.16],
    [1, 0.2],
    [-1, 0.2],
  ]);
  loft(upper, (top) => [
    [-0.96, 0.2],
    [0.96, 0.2],
    [0.94, top * 0.71],
    [0.75, top * 0.93],
    [0.47, top],
    [-0.47, top],
    [-0.75, top * 0.93],
    [-0.94, top * 0.71],
  ]);
  const box = (mat, x, y, X, Y, z, Z, r) =>
    parts.push(f.box(mat, x * w, y * d, X * w, Y * d, z * h, Z * h, round(r)));
  box("dark", 0.225, 0.074, 0.775, 0.34, 0.71, 0.824, 8);
  box(upper, 0.24, 0.326, 0.76, 0.462, 0.765, 0.991, 6);
  if (deco) {
    box("wood", 0.13, 0.5, 0.87, 0.572, 0.678, 0.822, 4);
    box("metal", 0.28, 0.523, 0.72, 0.549, 0.818, 0.86, 1.6);
  } else {
    for (let i = 0; i < 4; i++) {
      const t = 0.448 + i * 0.055,
        level = 0.95 - (t - 0.42) * 1.63;
      box(
        country ? "linen" : "trim",
        0.2,
        t,
        0.8,
        t + 0.019,
        level - 0.033,
        level + 0.037,
        2,
      );
    }
  }
}

export function shoeBench(s, style) {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const country = style === "Country",
    deco = style === "Art Deco";
  const parts = [];
  let shoes = 0;
  for (const [i, p] of s.parts.entries()) {
    if (p.form?.radius === 30) footwear(parts, p, style, shoes++);
    else if (i < 3) {
      // Rebate the front before adding the edge trim. The seat and side
      // boards keep their exact width and don't fight the applied metal.
      const panel = frameOf(p);
      parts.push(
        panel.box(
          p.material,
          0,
          0,
          panel.width,
          panel.depth - 3,
          0,
          p.top - p.bottom,
          p.form,
        ),
      );
    } else if (p.material !== "soft") parts.push(p);
  }
  const n = deco ? Math.max(3, Math.round(w / 108)) : country ? 2 : 1;
  const pitch = (w - 20) / n;
  const seat = country ? "linen" : "soft";
  for (let j = 0; j < n; j++) {
    const left = 11 + j * pitch,
      right = 9 + (j + 1) * pitch;
    parts.push(
      f.box(
        seat,
        left,
        10,
        right,
        d - 10,
        h - 40,
        h,
        round(deco ? 18 : country ? 15 : 10),
      ),
    );
    if (!deco)
      parts.push(
        f.box(
          seat,
          left + 7,
          d - 13,
          right - 7,
          d - 7,
          h - 24,
          h - 19,
          round(2),
        ),
      );
  }
  const accent = deco ? "metal" : country ? "wood" : "dark";
  parts.push(f.box(accent, 5, d - 4, w - 5, d, h - 58, h - 52));
  for (const x of [9, w - 9]) {
    if (country)
      for (const z of [40, h - 72])
        parts.push(
          f.box("wood", x - 5, d - 6, x + 5, d, z - 5, z + 5, roller, true),
        );
    else
      parts.push(
        f.box(accent, x - 7, d - 12, x + 7, d, 3, deco ? h - 61 : 33, round(3)),
      );
  }
  return parts;
}

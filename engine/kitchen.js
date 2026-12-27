import { cooktopGlass, cooktopZones, sinkBowl } from "@plandl/core/geometry";
import { LocalFrame } from "../node_modules/@plandl/3d/dist/furniture.js";

const bevel = (radius) => ({ shape: "rounded", radius });
const roller = { shape: "roller", segments: 20 };

// A set-in sink and a freestanding one have different solid bottoms. Use
// the worktop (hood underside for a hood) as the common local datum.
export function kitchenParts(s, style) {
  const [a, b, c, d] = s.footprint;
  const w = Math.hypot(b.x - a.x, b.y - a.y),
    depth = Math.hypot(d.x - a.x, d.y - a.y);
  const f = new LocalFrame(
    s.reversed ? [c, d, a, b] : s.footprint,
    w,
    depth,
    s.kitchen === "HOOD" ? s.bottom : s.top,
  );
  if (s.kitchen === "HOOD") return hood(f, style, s.top - s.bottom);
  if (s.kitchen === "SINK") return sink(f, style, s);
  // Keep the actual cabinets and the compiler's continuous stone worktop.
  const parts = s.parts.filter(
    (p) =>
      p.top <= s.top &&
      (s.kitchen === "COOKTOP" ||
        p.material === "stone" ||
        p.material === "lacquer" ||
        p.bottom === s.bottom),
  );
  if (s.kitchen === "OVEN") parts.push(...oven(f, style));
  if (s.hob) parts.push(...hob(f, style));
  return parts;
}

function hood(f, style, h) {
  const { width: w, depth: d } = f;
  const deco = style === "Art Deco",
    country = style === "Country";
  const band = deco ? "metal" : country ? "wood" : "trim";
  const body = deco ? "lacquer" : country ? "frame" : "dark";
  const parts = [];
  // The canopy and the chimney share a back edge against the wall.
  const tier = (mat, width, depth, lo, hi, r = 2) => {
    if (lo < h)
      parts.push(
        f.box(
          mat,
          (w - width) / 2,
          0,
          (w + width) / 2,
          depth,
          lo,
          Math.min(h, hi),
          bevel(r),
        ),
      );
  };
  const neck = Math.min(340, w * (country ? 0.55 : 0.45)),
    back = d * 0.49;
  tier(body, w - 8, d - 4, 4, 52, 5);
  tier(band, w, d, 51, 61);
  if (country) {
    tier("wood", w - 5, d - 4, 60, 110, 5);
    tier("wood", w, d, 109, 124, 4);
    // A plaster bell, drawn with the same curved profile on both sides.
    const height = Math.min(h, 510);
    if (height > 124) {
      const sections = [
        [0, 1],
        [0.48, 1],
        [0.52, 0.76],
        [0.63, 0.46],
        [0.79, 0.2],
        [0.95, 0],
      ].map(([v, t]) => {
        const wide = w * 0.46,
          narrow = neck / 2 + (wide - neck / 2) * (1 - t) ** 2,
          top = 122 + (height - 122) * t;
        return {
          d: v * d,
          ring: [
            { a: w / 2 - wide, z: 122 },
            { a: w / 2 + wide, z: 122 },
            { a: w / 2 + narrow, z: top },
            { a: w / 2 - narrow, z: top },
          ],
        };
      });
      parts.push(f.loft(body, sections));
    }
    tier(body, neck, back, height - 1, h, 5);
    tier("wood", neck + 24, back + 12, height - 11, height + 9, 4);
  } else if (deco) {
    tier(body, w * 0.91, d * 0.87, 60, 123);
    tier(band, w * 0.92, d * 0.88, 120, 131);
    tier(body, w * 0.78, d * 0.73, 130, 193);
    tier(band, w * 0.79, d * 0.74, 190, 199);
    tier(body, neck, back, 198, h, 8);
    if (h > 200)
      for (let i = -2; i <= 2; i++) {
        const x = w / 2 + i * neck * 0.16;
        parts.push(
          f.box(
            band,
            x - 5,
            back - 3,
            x + 5,
            back + 6,
            198,
            Math.min(h, 500 - 85 * Math.abs(i)),
            bevel(3),
          ),
        );
      }
  } else {
    tier(body, neck, back, 59, h, 5);
    parts.push(f.box("black-glass", 6, d - 6, w - 6, d - 2, 14, 46, bevel(2)));
  }
  // Baffle filters, task lights and recessed switches.
  parts.push(f.box("cast-iron", w * 0.1, d * 0.1, w * 0.9, d * 0.72, 2, 6));
  for (let i = 1; i < 12; i++) {
    const x = w * (0.1 + (0.8 * i) / 12);
    parts.push(f.box("trim", x - 4, d * 0.12, x + 4, d * 0.7, 0, 3));
  }
  for (const x of [0.24, 0.76])
    parts.push(
      f.box("lens", w * x - 44, d * 0.8, w * x + 44, d * 0.85, 0, 6, bevel(2)),
    );
  for (let i = -1; i <= 1; i++)
    parts.push(
      f.box(
        band,
        w / 2 + 24 * i - 6,
        d - 6,
        w / 2 + 24 * i + 6,
        d,
        21,
        33,
        roller,
        true,
      ),
    );
  return parts;
}

function oven(f, style) {
  const { width: w, depth: d } = f;
  const deco = style === "Art Deco",
    country = style === "Country";
  const edge = deco ? "metal" : country ? "copper" : "trim";
  const finish = country ? "frame" : deco ? "lacquer" : "black-glass";
  const inset = w * (country ? 0.15 : deco ? 0.12 : 0.075),
    r = country ? 22 : deco ? 9 : 4;
  const parts = [
    f.box(finish, 5, d - 22, w - 5, d - 6, -793, -42, bevel(r)),
    f.box(edge, inset - 7, d - 8, w - inset + 7, d - 2, -693, -272, bevel(3)),
    f.box("black-glass", inset, d - 3, w - inset, d + 1, -686, -279, bevel(2)),
    f.box(
      "smoked",
      inset + 10,
      d + 7,
      w - inset - 10,
      d + 10,
      -673,
      -292,
      bevel(1),
    ),
    f.box(deco ? "metal" : "cast-iron", 12, d - 9, w - 12, d - 4, -164, -159),
    f.box("black-glass", w * 0.39, d - 7, w * 0.61, d - 3, -143, -64, bevel(2)),
  ];
  for (const y of [-560, -451])
    parts.push(f.box("trim", inset + 30, d, w - inset - 30, d + 4, y, y + 5));
  for (const y of [-753, -734])
    parts.push(f.box("cast-iron", w * 0.14, d - 8, w * 0.86, d - 4, y, y + 7));
  for (const t of [0.14, 0.86]) {
    const x = t * w;
    parts.push(
      f.box(edge, x - 12, d - 9, x + 12, d + 18, -226, -198, bevel(5)),
    );
  }
  parts.push(
    f.box(
      country ? "wood" : edge,
      w * 0.09,
      d + 9,
      w * 0.91,
      d + 35,
      -226,
      -198,
      country || deco ? roller : bevel(5),
    ),
  );
  const controls = country || deco ? [0.1, 0.26, 0.74, 0.9] : [0.14, 0.86];
  for (const t of controls) {
    const x = w * t,
      k = Math.min(1, w / 480);
    for (const [mat, radius, y, z] of [
      [edge, 31, -7, 0],
      [country ? "cast-iron" : edge, 24, 0, 21],
      [finish, 19, 21, 23],
    ]) {
      const u = radius * k;
      parts.push(
        f.box(
          mat,
          x - u,
          d + y,
          x + u,
          d + z,
          -103 - u,
          -103 + u,
          roller,
          true,
        ),
      );
    }
    parts.push(
      f.box(
        edge,
        x - 1.7,
        d + 22,
        x + 1.7,
        d + 25,
        -103 + 6 * k,
        -103 + 17 * k,
      ),
    );
  }
  return parts;
}

function hob(f, style) {
  const { width: w, depth: d } = f;
  const { a0, d0, a1, d1 } = cooktopGlass(w, d);
  const country = style === "Country",
    deco = style === "Art Deco";
  const surface = country ? "frame" : "black-glass",
    edge = deco ? "metal" : country ? "copper" : "appliance";
  const parts = [
    f.box(edge, a0, d0, a1, d1, -2, 4, bevel(2)),
    f.box(surface, a0 + 4, d0 + 4, a1 - 4, d1 - 4, 3, 7, bevel(2)),
  ];
  for (const { a, d: y, r } of cooktopZones(w, d)) {
    const disk = (mat, radius, lo, hi) =>
      parts.push(
        f.ellipse(mat, a, y, radius, radius, lo, hi, { shape: "round" }, 40),
      );
    if (country) {
      disk("metal", r * 0.63, 6, 11);
      disk("copper", r * 0.43, 11, 21);
      disk("cast-iron", r * 0.46, 21, 26);
      // Four raised pan supports and the frame they sit on.
      for (const sign of [-1, 1]) {
        const q = sign * r * 0.9,
          m = sign * r * 0.64;
        parts.push(
          f.box(
            "cast-iron",
            a - r * 0.9,
            y + q - 5,
            a + r * 0.9,
            y + q + 5,
            7,
            23,
            bevel(2),
          ),
          f.box(
            "cast-iron",
            a + q - 5,
            y - r * 0.9,
            a + q + 5,
            y + r * 0.9,
            7,
            22,
            bevel(2),
          ),
          f.box(
            "cast-iron",
            a - 7,
            y + m - r * 0.31,
            a + 7,
            y + m + r * 0.31,
            22,
            38,
            bevel(3),
          ),
          f.box(
            "cast-iron",
            a + m - r * 0.31,
            y - 7,
            a + m + r * 0.31,
            y + 7,
            21,
            38,
            bevel(3),
          ),
        );
      }
    } else {
      // Print hollow rings on one plane. Stacked, overlapping discs
      // obscure the far edge when the hob is seen at eye height.
      const circle = (radius) =>
        f.ellipse(edge, a, y, radius, radius, 6, 8, undefined, 40).footprint;
      for (const radius of deco ? [r, r * 0.68] : [r]) {
        parts.push({
          material: edge,
          footprint: circle(radius),
          bottom: f.floor + 6,
          top: f.floor + 8,
          form: { shape: "rim", hole: circle(radius - 4) },
        });
      }
      if (!deco) {
        parts.push(
          f.box(edge, a - 12, y - 1, a + 12, y + 1, 7, 8),
          f.box(edge, a - 1, y - 12, a + 1, y + 12, 7, 8.2),
        );
      }
    }
  }
  if (!country)
    for (let i = -4; i <= 4; i++) {
      const x = w / 2 + i * Math.min(16, w / 14);
      parts.push(f.box(edge, x - 3, d1 - 28, x + 3, d1 - 20, 7, 8));
    }
  return parts;
}

// Rounded rectangular contours in the worktop plane. Keep the outer
// opening square to match even a sink cut from a separate island solid.
function contour(f, hole, inset, r) {
  const x0 = hole.a0 + inset,
    x1 = hole.a1 - inset,
    y0 = hole.d0 + inset,
    y1 = hole.d1 - inset;
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  const points = [];
  for (const [i, [x, y]] of [
    [x1 - r, y1 - r],
    [x0 + r, y1 - r],
    [x0 + r, y0 + r],
    [x1 - r, y0 + r],
  ].entries()) {
    for (let j = 0; j <= (r ? 6 : 0); j++) {
      const t = ((i + j / 6) * Math.PI) / 2;
      points.push(f.at(x + r * Math.cos(t), y + r * Math.sin(t)));
    }
  }
  return points;
}

function sink(f, style, s) {
  const { width: w, depth: d } = f;
  const hole = sinkBowl(w, d);
  const country = style === "Country",
    deco = style === "Art Deco";
  const basin = country ? "sanitary" : deco ? "lacquer" : "appliance";
  const trim = country ? "copper" : deco ? "metal" : "trim";
  const radius = country ? 55 : deco ? 32 : 12,
    wall = country ? 22 : 10;
  const lip = country ? 17 : deco ? 7 : 3;
  // The compiler appends the bowl (floor, four sides) and two tap parts
  // after any doors, pulls and worktop. Inset sinks have no cabinet here.
  const parts = s.parts.slice(0, -7);
  const inside = contour(f, hole, wall, radius);
  const rim = (material, outer, inner, lo, hi) =>
    parts.push({
      material,
      footprint: outer,
      bottom: s.top + lo,
      top: s.top + hi,
      form: { shape: "rim", hole: inner },
    });
  const { a0, d0, a1, d1 } = hole;
  parts.push(f.box(basin, a0, d0, a1, d1, -200, -180));
  rim(basin, contour(f, hole, 0, 0), inside, -180, 0);
  rim(
    country ? basin : trim,
    contour(f, hole, -(country ? 18 : 10), country ? 40 : 14),
    inside,
    0,
    lip,
  );
  const x = w / 2,
    y = d0 * 0.62;
  const disc = (mat, x, y, r, lo, hi, taper = 1) =>
    parts.push(
      f.ellipse(mat, x, y, r, r, lo, hi, { shape: "round", taper }, 28),
    );
  const drain = (d0 + d1) / 2;
  disc(trim, x, drain, 39, -180, -177);
  disc("black-glass", x, drain, 31, -177, -175);
  disc(trim, x, drain, 24, -175, -173);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    disc(
      "cast-iron",
      x + 16 * Math.cos(a),
      drain + 16 * Math.sin(a),
      3,
      -173,
      -172,
    );
  }
  const reach = drain - y,
    tap = country ? "copper" : deco ? "metal" : "cast-iron";
  if (country || deco) {
    const spread = Math.min(w * 0.2, country ? 104 : 145);
    for (const u of [x - spread, x + spread]) {
      disc(tap, u, y, 32, 0, 13, 0.8);
      disc(tap, u, y, 21, 13, 83, 0.76);
      disc(tap, u, y, 11, 83, 115);
      if (country) {
        parts.push(
          f.box("sanitary", u - 36, y - 7, u + 36, y + 7, 108, 122, roller),
          f.box(
            "sanitary",
            u - 7,
            y - 36,
            u + 7,
            y + 36,
            108,
            122,
            roller,
            true,
          ),
        );
        disc(tap, u, y, 12, 106, 127);
      } else {
        disc(tap, u, y, 23, 99, 115, 1.12);
        disc("black-glass", u, y, 22, 115, 124);
        const v = u + Math.sign(u - x) * 52;
        parts.push(
          f.box(
            tap,
            Math.min(u, v),
            y - 8,
            Math.max(u, v),
            y + 8,
            106,
            114,
            bevel(4),
          ),
        );
      }
    }
    if (country)
      parts.push(
        f.box(tap, x - spread, y - 12, x + spread, y + 12, 44, 68, roller),
      );
    else {
      disc(tap, x, y, 40, 0, 9);
      disc(tap, x, y, 33, 9, 27);
      disc(tap, x, y, 29, 27, 65, 0.66);
    }
    disc(tap, x, y, 18, country ? 39 : 61, 185, 0.79);
    disc(tap, x, y, 21, 161, 176);
  } else {
    disc(tap, x, y, 32, 0, 7);
    disc(tap, x, y, 24, 7, 134);
    parts.push(
      f.box(trim, x + 17, y - 18, x + 45, y + 18, 63, 99, roller),
      f.box(tap, x + 35, y - 5, x + 45, y + 5, 78, 186, bevel(4)),
    );
  }
  const knots = (
    country || deco
      ? [
          [0, 180],
          [0, 252],
          [0.12, 318],
          [0.42, 354],
          [0.76, 344],
          [0.97, 303],
          [1, 252],
        ]
      : [
          [0, 122],
          [0, 254],
          [0.03, 284],
          [0.13, 294],
          [0.86, 294],
          [0.98, 286],
          [1, 247],
        ]
  ).map(([t, z]) => ({ ...f.at(x, y + reach * t), z: f.floor + z }));
  parts.push(
    f.box(tap, x - 14, y - 14, x + 14, drain + 14, 120, 370, {
      shape: "hose",
      knots,
      radius: country ? 11 : 13,
    }),
  );
  disc(tap, x, drain, country ? 23 : 18, 214, 264, country ? 0.62 : 1);
  disc(trim, x, drain, 17, 209, 214);
  disc("cast-iron", x, drain, 13, 208, 209);
  return parts;
}

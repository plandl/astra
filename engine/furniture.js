import { bathroomParts } from "./bathroom.js";
// Recut the visible parts only. The compiler's footprints, clearances and
// walk collision model stay unchanged. Work along the long axis after rotation.
function slice(part, a, b) {
  const points = part.footprint;
  const range = (k) =>
    Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  const key = range("x") > range("y") ? "x" : "y";
  const low = Math.min(...points.map((p) => p[key])),
    span = range(key);
  return {
    ...part,
    footprint: points.map((p) => ({
      ...p,
      [key]: low + span * a + (p[key] - low) * (b - a),
    })),
  };
}
function round(part, radius) {
  return { ...part, form: { shape: "rounded", radius } };
}
function oval(part, scale = 1) {
  const points = part.footprint;
  function axis(k) {
    const min = Math.min(...points.map((p) => p[k])),
      max = Math.max(...points.map((p) => p[k]));
    return [(min + max) / 2, (max - min) / 2];
  }
  const [x, w] = axis("x"),
    [y, h] = axis("y");
  return {
    ...part,
    form: { shape: "round" },
    footprint: Array.from({ length: 40 }, (_, i) => ({
      x: x + w * scale * Math.cos((i * Math.PI) / 20),
      y: y + h * scale * Math.sin((i * Math.PI) / 20),
    })),
  };
}
function flutes(part, n, step) {
  return Array.from({ length: n }, (_, i) => {
    const height = step * Math.min(i, n - 1 - i);
    return round(
      { ...slice(part, i / n, (i + 1) / n), top: part.top + height },
      24,
    );
  });
}
// The first edge faces the table. Loft across the width so each section
// can lean back and wrap forward at the shoulders without moving the chair.
function diningChair(s, deco, country) {
  const [frontLeft, frontRight, backRight, backLeft] = s.footprint;
  // A tight bounding box also keeps the projected backrest shadow behind the seat.
  const halfway = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const floor = s.bottom;
  const seat = s.parts[0];
  // Stop the seat inside the backrest. Its rear face meets the rail below
  // the seat and only starts wrapping forward above the cushion.
  const cushion = seat.footprint.map((p, i) => {
    if (i < 2) return p;
    const front = seat.footprint[3 - i];
    return {
      x: p.x + (front.x - p.x) * 0.112,
      y: p.y + (front.y - p.y) * 0.112,
    };
  });
  const fabric = country ? "linen" : "soft";
  const frame = deco ? "metal" : country ? "wood" : "dark";
  const parts = [
    ...s.parts.slice(1, 5).map((leg) => ({
      ...oval(leg),
      material: frame,
      top: floor + 365,
      form: { shape: "round", taper: 1.26 },
    })),
    round(
      { ...seat, material: frame, bottom: floor + 348, top: floor + 386 },
      14,
    ),
    round(
      {
        ...seat,
        footprint: cushion,
        material: fabric,
        bottom: floor + 378,
        top: floor + 465,
      },
      39,
    ),
  ];
  // Normalised depth and height of a softly rounded, reclined cushion.
  const profile = [
    [0.23, 0],
    [0.73, 0],
    [0.94, 0.025],
    [1, 0.08],
    [1, 0.92],
    [0.94, 0.975],
    [0.73, 1],
    [0.26, 1],
    [0.06, 0.978],
    [0, 0.92],
    [0, 0.08],
    [0.06, 0.025],
  ];
  const height = deco ? 410 : country ? 435 : 385;
  const steps = deco ? 60 : 24;
  const sections = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      v = (15 + 420 * t) / 450;
    const side = (2 * v - 1) ** 2;
    const curl = side * (country ? 0.075 : deco ? 0.025 : 0.225);
    const edge = Math.max(0, 1 - Math.min(t, 1 - t) * 18);
    // Shallow channels in one continuous upholstered back.
    const seam = deco ? 0.011 * Math.pow(Math.cos(5 * Math.PI * t), 12) : 0;
    const ring = profile.map(([u, w]) => {
      const rise = Math.max(0, (w - 0.2) / 0.8);
      // Carry the Deco curve up from the base. Taper the padding at
      // shoulder height so both faces recline inside the chair footprint.
      const lean = deco
        ? (0.103 - 0.071 * u) * rise - curl
        : (0.029 - curl) * rise;
      const depth =
        0.8 +
        0.166 * u +
        lean +
        ((deco ? 0.018 : 0.03) * edge + seam) * (1 - 2 * u);
      const crown = (deco ? 0.085 : country ? 0.07 : 0.12) * side;
      return [2 * depth - 1, 0.025 * edge + w * (1 - crown - 0.05 * edge)];
    });
    return { v, ring };
  });
  parts.push({
    material: fabric,
    bottom: floor + 377,
    top: floor + 434 + height,
    footprint: [
      halfway(frontLeft, backLeft),
      backLeft,
      backRight,
      halfway(frontRight, backRight),
    ],
    form: { shape: "loft", sections },
  });
  if (country) {
    const back = s.parts[5];
    for (const start of [0, 0.915])
      parts.push(
        round(
          {
            ...slice(back, start, start + 0.085),
            bottom: floor + 378,
            top: floor + 869,
          },
          10,
        ),
      );
    parts.push(round({ ...back, bottom: floor + 844, top: floor + 890 }, 11));
  }
  return parts;
}

export function furnitureParts(s, style) {
  const parts = s.parts;
  if (!parts || s.kind !== "furniture" || !style) return parts;
  if (s.bathFixture) return bathroomParts(s, style);
  const deco = style === "Art Deco",
    country = style === "Country";
  if (
    s.id.includes(":chair:") &&
    parts.length === 6 &&
    s.footprint.length === 4
  )
    return diningChair(s, deco, country);
  const bed =
    s.material === "soft" && parts.some((p) => p.material === "linen");
  const table =
    parts.length === 6 &&
    parts.every((p) => p.material === "wood") &&
    parts[0].footprint.length === 4;
  if (table && deco) {
    const top = parts[0],
      foot = parts[2];
    return [
      oval(top),
      ...[0.26, 0.74].flatMap((t) => [
        oval(
          {
            ...slice(top, t - 0.09, t + 0.09),
            bottom: foot.bottom + 65,
            top: top.bottom,
          },
          0.46,
        ),
        oval(
          {
            ...slice(top, t - 0.115, t + 0.115),
            bottom: foot.bottom,
            top: foot.bottom + 65,
            material: "metal",
          },
          0.64,
        ),
      ]),
    ];
  }
  return parts.flatMap((p, i) => {
    if (table && country && i === 0)
      return Array.from({ length: 6 }, (_, j) =>
        round({ ...slice(p, j / 6, (j + 1) / 6), bottom: p.bottom - 20 }, 6),
      );
    if (table && i > 0 && p.bottom === s.bottom)
      return country ? oval(p) : { ...p, material: "dark" };
    if (bed && p.material === "wood" && p.top - p.bottom > 600) {
      if (deco) return flutes({ ...p, material: "soft" }, 9, 65);
      if (country)
        return [
          ...Array.from({ length: 8 }, (_, j) =>
            round(slice(p, j / 8, (j + 1) / 8), 6),
          ),
          { ...p, bottom: p.top, top: p.top + 65 },
        ];
      return round({ ...p, top: p.top - 110 }, 20);
    }
    if (s.material === "soft" && p.material === "soft" && !bed) {
      const h = p.top - p.bottom;
      if (deco && h > 340 && h < 500) return flutes(p, 4, 12);
      if (country && h > 500) return round({ ...p, top: p.top + 75 }, 85);
      if (!country && !deco && h > 340)
        return round({ ...p, top: p.top - 70 }, 16);
      return round(p, deco ? 55 : country ? 44 : 14);
    }
    return p;
  });
}

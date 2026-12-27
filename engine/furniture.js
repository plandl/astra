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
export function furnitureParts(s, style) {
  const parts = s.parts;
  if (!parts || s.kind !== "furniture" || !style) return parts;
  const deco = style === "Art Deco",
    country = style === "Country";
  const chair = s.id.includes(":chair:");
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
    if (chair && i === 5) {
      if (country)
        return [
          ...Array.from({ length: 5 }, (_, j) =>
            slice(p, 0.02 + j * 0.21, 0.14 + j * 0.21),
          ),
          round({ ...p, bottom: p.top - 90, top: p.top + 45 }, 10),
        ];
      if (deco) return flutes({ ...p, material: "soft" }, 5, 45);
      return [
        slice(p, 0.02, 0.09),
        slice(p, 0.91, 0.98),
        round({ ...p, bottom: p.bottom + 155, top: p.top - 45 }, 10),
      ].map((q) => ({ ...q, top: p.top - 45 }));
    }
    if (chair && i === 0)
      return round({ ...p, material: country ? "wood" : "soft" }, 14);
    if ((table || chair) && i > 0 && p.bottom === s.bottom)
      return country ? oval(p) : { ...p, material: deco ? "metal" : "dark" };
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

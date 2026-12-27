// Colours modulate the stock seasonal vertex colours. Never replace species,
// canopy extents, plant positions, paths, gate clearances or terrain.
const outside = {
  Modern: [
    "#434e50",
    "#849598",
    "#c8c4b9",
    "#a4bbb0",
    "#d7eee4",
    "#bedcc5",
    "#3e6655",
    "#f0dfc1",
    "#f2f4dc",
    "#a97858",
    "#447479",
    "#578395",
    "#7e9091",
    "#34545b",
  ],
  "Art Deco": [
    "#153e40",
    "#d5ae67",
    "#c5af8b",
    "#9ab6a0",
    "#badcce",
    "#b2d6be",
    "#1b4943",
    "#de6578",
    "#efd092",
    "#1c574f",
    "#24716e",
    "#3e8685",
    "#b4996d",
    "#13483f",
  ],
  Country: [
    "#ebe0c3",
    "#936447",
    "#d69774",
    "#c6ca97",
    "#f6ecb8",
    "#dfedbd",
    "#5c793d",
    "#bd77bd",
    "#ffc64a",
    "#be6039",
    "#856450",
    "#578799",
    "#ada598",
    "#923c32",
  ],
};
const keys =
  "fence post terrace lawn leaf foliage evergreen bloom petal pot railing water concrete car".split(
    " ",
  );
export function gardenColors(style) {
  const colors = Object.fromEntries(keys.map((k, i) => [k, outside[style][i]]));
  return {
    ...colors,
    flower: colors.bloom,
    "flower-eye": colors.petal,
    potted: colors.evergreen,
    "potted-light": {
      Modern: "#769c7c",
      "Art Deco": "#538876",
      Country: "#95af5e",
    }[style],
    brick:
      style === "Country"
        ? "#d49c83"
        : style === "Art Deco"
          ? "#dbc3a6"
          : "#bcbdbb",
    carport: colors.post,
    duckboard: colors.terrace,
  };
}

// Stock open fences are translucent sheets. A rail or picket occupies only
// its compiled segment, leaving all gate gaps and corner angles intact.
export function fenceParts(s, style) {
  const points = s.footprint;
  const edges = points.map((p, i) => {
    const q = points[(i + 1) % 4];
    return { p, q, len: Math.hypot(p.x - q.x, p.y - q.y) };
  });
  const { p, q, len } = edges.sort((a, b) => b.len - a.len)[0];
  const center = points.reduce(
    (c, a) => ({ x: c.x + a.x / 4, y: c.y + a.y / 4 }),
    { x: 0, y: 0 },
  );
  const dx = (q.x - p.x) / len,
    dy = (q.y - p.y) / len;
  const out = [];
  function bar(from, to, bottom, top, depth, material = "fence") {
    if (to - from < 1 || top <= bottom) return;
    const at = (u, v) => ({
      x: center.x + dx * (u - len / 2) - dy * v,
      y: center.y + dy * (u - len / 2) + dx * v,
    });
    const r = depth / 2;
    out.push({
      material,
      footprint: [at(from, -r), at(to, -r), at(to, r), at(from, r)],
      bottom,
      top,
    });
  }
  const h = s.top,
    open = s.material === "railing",
    deco = style === "Art Deco",
    country = style === "Country";
  if (!open) {
    bar(0, len, s.bottom, h - 42, 52);
    if (style === "Modern") {
      for (let z = 95; z < h - 45; z += 130) bar(0, len, z, z + 8, 59, "post");
    } else {
      const step = len / Math.max(1, Math.round(len / (country ? 145 : 650)));
      for (let u = step; u < len - 1; u += step)
        bar(u - 9, u + 9, 0, h - 42, 64, country ? "wood" : "post");
    }
  } else if (style === "Modern") {
    const count = Math.max(2, Math.round(h / 200));
    const spacing = (h - 230) / (count - 1);
    for (let k = 0; k < count; k++)
      bar(0, len, 82 + k * spacing, 150 + k * spacing, 24);
  } else {
    const n = Math.max(1, Math.round(len / (country ? 130 : 100)));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * len) / n,
        r = Math.min((len / n) * 0.38, country ? 35 : 10);
      bar(x - r, x + r, 45, country ? h : h - 42, 29);
      if (deco && i % 3 === 1)
        bar(
          Math.max(0, x - 26),
          Math.min(len, x + 26),
          h - 295,
          h - 180,
          38,
          "post",
        );
    }
    for (const z of [190, h - 210]) bar(0, len, z, z + 46, 40);
  }
  if (!open || !country) bar(0, len, h - 42, h, 70, deco ? "post" : "fence");
  return out;
}

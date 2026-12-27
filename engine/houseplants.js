// Each turn of the pot ends at a fraction of the original soil height.
// The two radii are fractions of PlanDL's pot rim, not of the foliage.
const profiles = {
  Modern: [
    // An oak foot and recessed shadow line under a soft stoneware cylinder.
    ["wood", 0.12, 0.8, 0.8],
    ["dark", 0.14, 0.76, 0.76],
    ["lacquer", 0.17, 0.83, 0.93],
    ["lacquer", 0.22, 0.93, 0.98],
    ["lacquer", 0.28, 0.98, 1],
    ["lacquer", 0.99, 1, 1],
    ["lacquer", 1, 1, 0.98],
  ],
  "Art Deco": [
    // Fluted emerald fan between stepped brass rings.
    ["metal", 0.05, 0.79, 0.79],
    ["lacquer", 0.12, 0.73, 0.73],
    ["metal", 0.15, 0.67, 0.67],
    ["lacquer", 0.84, 0.65, 0.97, true],
    ["metal", 0.87, 0.98, 0.98],
    ["lacquer", 0.94, 0.95, 0.95],
    ["metal", 0.98, 1, 1],
    ["metal", 1, 1, 0.96],
  ],
  Country: [
    // Terracotta saucer, glazed cream slip bands and a rolled lip.
    ["pot", 0.09, 0.76, 0.86],
    ["pot", 0.12, 0.86, 0.86],
    ["pot", 0.62, 0.65, 0.84],
    ["frame", 0.64, 0.84, 0.85],
    ["pot", 0.68, 0.85, 0.86],
    ["frame", 0.72, 0.86, 0.88],
    ["pot", 0.81, 0.88, 0.91],
    ["pot", 0.85, 0.93, 1],
    ["pot", 0.97, 1, 1],
    ["pot", 1, 1, 0.96],
  ],
};

// Keep the stem, attachment points and leaf envelope. PlanDL lofts the
// blades in four (upright) or seven sections, and stalks in five.
function blade(part, style, index) {
  const sections = part.form?.sections;
  if (
    (part.material !== "potted" && part.material !== "potted-light") ||
    !(sections?.length === 4 || sections?.length === 7)
  )
    return part;

  const shaped = sections.map(({ v, ring }) => {
    if (v === 0 || v === 1) return { v, ring };
    // Taper modern leaves to a lance, pleat Art Deco blades down the
    // midrib and introduce a slight, repeatable twist to Country leaves.
    const halfWidth = ring[0][0] - 0.5;
    const thickness = ring[1][1] - ring[4][1];
    const twist = Math.sin(index * 2.4 + v * Math.PI);
    return {
      v,
      ring: ring.map(([u, z]) => {
        const side = (u - 0.5) / halfWidth;
        if (style === "Modern") return [0.5 + (u - 0.5) * (1 - 0.32 * v), z];
        const lift =
          style === "Art Deco" ? 0.9 * side * side : 0.65 * twist * side;
        return [u, Math.max(0, Math.min(1, z + thickness * lift))];
      }),
    };
  });
  return { ...part, form: { ...part.form, sections: shaped } };
}

export function houseplantParts(s, style) {
  const [base, rim, soil, ...plant] = s.parts;
  if (
    base?.material !== "pot" ||
    rim?.material !== "pot" ||
    soil?.material !== "compost" ||
    !Object.hasOwn(profiles, style)
  )
    return s.parts;

  const points = rim.footprint;
  const a = points[0],
    b = points[points.length / 2];
  const x = (a.x + b.x) / 2,
    y = (a.y + b.y) / 2;
  const height = rim.top - base.bottom;
  let bottom = base.bottom;
  const pot = profiles[style].map(([material, end, from, to, fluted]) => {
    const footprint = points.map((p, i) => {
      const r = fluted && i % 2 ? from * 0.92 : from;
      return { x: x + (p.x - x) * r, y: y + (p.y - y) * r };
    });
    const top = base.bottom + height * end;
    const form = { taper: to / from };
    if (!fluted) form.shape = "round";
    const part = { material, footprint, bottom, top, form };
    bottom = top;
    return part;
  });
  return [...pot, soil, ...plant.map((p, i) => blade(p, style, i))];
}

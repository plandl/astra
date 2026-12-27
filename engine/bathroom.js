// PlanDL assigns a furniture solid the line number of its compiled item.
// Annotate a copy so other uses of the same fixture (e.g. kitchen sinks)
// and the original compiler output remain unchanged.
export function bathroomModel(model, plan) {
  const ids = new Map(
    plan.furniture
      .filter((f) =>
        plan.rooms.some(
          (r) =>
            r.roomType === "BATHROOM" &&
            r.name === f.room &&
            r.storey === f.storey,
        ),
      )
      .map((f) => [(f.prefix ?? "") + "furniture@" + f.location.line, f.type]),
  );
  return {
    ...model,
    solids: model.solids.map((s) =>
      ids.has(s.id) ? { ...s, bathFixture: ids.get(s.id) } : s,
    ),
  };
}

// Map normalized sections onto the fixture's own axes, including rotated rooms.
function point(rect, u, v) {
  const [a, b, , d] = rect;
  return {
    x: a.x + (b.x - a.x) * u + (d.x - a.x) * v,
    y: a.y + (b.y - a.y) * u + (d.y - a.y) * v,
  };
}
function contour(rect, shape, inset = 0) {
  const [a, b, , d] = rect;
  const dx = inset / Math.hypot(b.x - a.x, b.y - a.y),
    dy = inset / Math.hypot(d.x - a.x, d.y - a.y);
  const at = (x, y) => point(rect, 0.5 + x * (0.5 - dx), 0.5 + y * (0.5 - dy));
  if (shape === "facet")
    return [
      [-0.8, -1],
      [0.8, -1],
      [1, -0.63],
      [1, 0.63],
      [0.8, 1],
      [-0.8, 1],
      [-1, 0.63],
      [-1, -0.63],
    ].map(([x, y]) => at(x, y));
  return Array.from({ length: 40 }, (_, i) => {
    const a = (i * Math.PI) / 20;
    const curve = (x) =>
      Math.sign(x) * Math.pow(Math.abs(x), shape === "oval" ? 1 : 0.47);
    return at(curve(Math.cos(a)), curve(Math.sin(a)));
  });
}
function boxAround(p) {
  const xs = p.footprint.map((q) => q.x),
    ys = p.footprint.map((q) => q.y);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    X = Math.max(...xs),
    Y = Math.max(...ys);
  return [
    { x, y },
    { x: X, y },
    { x: X, y: Y },
    { x, y: Y },
  ];
}
function band(rect, shape, outer, inner, bottom, top, material = "sanitary") {
  const a = contour(rect, shape, outer),
    b = contour(rect, shape, inner);
  return a.map((p, i) => {
    const j = (i + 1) % a.length;
    return { material, bottom, top, footprint: [p, a[j], b[j], b[i]] };
  });
}
function block(rect, x, y, w, d, bottom, top, material) {
  const footprint = [
    [x, y],
    [x + w, y],
    [x + w, y + d],
    [x, y + d],
  ].map(([u, v]) => point(rect, u, v));
  return { material, bottom, top, footprint };
}
export function bathroomParts(s, style) {
  const deco = style === "Art Deco",
    country = style === "Country";
  const shape = country ? "oval" : deco ? "facet" : "squared";
  const p = s.parts,
    rect = s.footprint,
    z = s.bottom;
  // Keep shaped showers, half baths and alternate basins as compiled.
  const count = { SHOWER: 7, BATHTUB: 7, TOILET: 4, SINK: 17 }[s.bathFixture];
  if (!count || p.length !== count || rect.length !== 4) return p;
  if (
    s.bathFixture === "SHOWER" &&
    (p[2].material !== "glass" ||
      p[3].material !== "glass" ||
      p[6].material !== "metal")
  )
    return p;
  switch (s.bathFixture) {
    case "BATHTUB": {
      const base = z + (country ? 105 : deco ? 75 : 0);
      const result = [
        {
          material: "sanitary",
          footprint: contour(rect, shape, 20),
          bottom: base,
          top: base + 95,
        },
        ...band(rect, shape, 20, 84, base + 95, z + 510),
        ...band(rect, shape, 0, 84, z + 510, z + 550),
        ...p.slice(5),
      ];
      if (country) {
        for (const x of [0.21, 0.79])
          for (const y of [0.23, 0.77]) {
            const foot = block(
              rect,
              x - 0.045,
              y - 0.08,
              0.09,
              0.16,
              z,
              base,
              "metal",
            );
            result.push({
              ...foot,
              footprint: contour(foot.footprint, "oval"),
              form: { shape: "round", taper: 0.78 },
            });
          }
      } else if (deco) {
        result.push(
          {
            material: "dark",
            footprint: contour(rect, shape, 45),
            bottom: z,
            top: base,
          },
          ...band(rect, shape, 9, 20, z + 460, z + 482, "metal"),
        );
      }
      return result;
    }
    case "SINK": {
      const basin = boxAround(p[10]);
      const result = [...p.slice(5, 9), ...p.slice(15)];
      if (country) {
        for (const x of [0.03, 0.88])
          for (const y of [0.045, 0.795]) {
            const leg = block(rect, x, y, 0.09, 0.16, z, z + 650, "wood");
            result.push({
              ...leg,
              footprint: contour(leg.footprint, "oval"),
              form: { shape: "round", taper: 1.26 },
            });
          }
        result.push(
          block(rect, 0.02, 0.025, 0.96, 0.95, z + 171, z + 205, "wood"),
          block(rect, 0.01, 0.01, 0.98, 0.98, z + 640, z + 860, "wood"),
        );
      } else {
        const base = z + (deco ? 135 : 330);
        result.push({
          ...block(rect, 0.015, 0.015, 0.97, 0.97, base, z + 860, "lacquer"),
          form: { shape: "rounded", radius: deco ? 38 : 9 },
        });
        if (deco) {
          result.push(block(rect, 0.075, 0.07, 0.85, 0.86, z, base, "dark"));
          for (let i = 0; i < 13; i++)
            result.push({
              ...block(
                rect,
                0.045 + 0.071 * i,
                0.94,
                0.058,
                0.06,
                base + 24,
                z + 834,
                "wood",
              ),
              form: { shape: "rounded", radius: 12 },
            });
          result.push({ ...p[9], bottom: z + 700, top: z + 732 });
        } else
          result.push(
            block(rect, 0.02, 0.982, 0.96, 0.012, z + 575, z + 590, "dark"),
          );
      }
      const rim = z + (country ? 999 : deco ? 980 : 944);
      result.push(
        { ...p[10], bottom: z + 858, top: z + 900, material: "stone" },
        {
          footprint: contour(basin, shape),
          bottom: z + 900,
          top: z + 907,
          material: "sanitary",
        },
        ...band(basin, shape, 0, 17, z + 907, rim),
        ...band(basin, shape, 0, 17, rim, rim + 8, deco ? "metal" : "sanitary"),
      );
      return result;
    }
    case "TOILET": {
      const tank = {
        ...p[0],
        form: { shape: "rounded", radius: country ? 60 : deco ? 24 : 8 },
      };
      const bowl = p.slice(2).map((a, i) => ({
        ...a,
        footprint: contour(boxAround(a), shape),
        bottom: i === 0 && !country && !deco ? z + 145 : a.bottom,
        form: { shape: "round", taper: i === 0 ? 1.15 : 1 },
      }));
      if (!country && !deco)
        bowl.push(
          block(rect, 0.32, 0.18, 0.36, 0.29, z + 172, z + 352, "sanitary"),
        );
      return [tank, p[1], ...bowl];
    }
    case "SHOWER": {
      const result = p.slice(0, 6);
      const head = p[6];
      result.push({
        ...head,
        footprint: contour(boxAround(head), shape),
        form: { shape: "round", taper: country ? 0.62 : 1 },
      });
      if (deco || country)
        for (const pane of p.slice(2, 4)) {
          for (const h of deco ? [100, 870, 1740, 1970] : [100, 1970])
            result.push({
              ...pane,
              material: deco ? "metal" : "dark",
              bottom: p[0].bottom + h,
              top: p[0].bottom + h + 30,
              footprint: pane.footprint.map((q, i) => {
                const center = pane.footprint[(i + 2) % 4];
                return {
                  x: q.x + Math.sign(q.x - center.x) * 2,
                  y: q.y + Math.sign(q.y - center.y) * 2,
                };
              }),
            });
        }
      return result;
    }
    default:
      return p;
  }
}

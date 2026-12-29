import { LocalFrame } from "../node_modules/@plandl/3d/dist/furniture.js";

// Give the room side of the reveal and casing its own material. At an
// entrance, split the jamb at the closed leaf so the facade is unchanged.
export function doorLinings(model) {
  const leaves = new Map(
    model.solids
      .filter((s) => s.kind === "door" && (s.hinge || s.slide))
      .map((s) => [s.id.split(":leaf:")[0], s]),
  );
  const exterior = new Map((model.entrances ?? []).map((e) => [e.id, e.out]));
  return (s) => {
    const id = s.id.split(":")[0];
    if (
      !leaves.has(id) ||
      !/(^|\/)door@\d+:(head|jamb:\d+)$/.test(s.id) ||
      !s.parts
    )
      return s;
    const out = exterior.get(id);
    const coat = "door-lining";
    if (!out)
      return { ...s, parts: s.parts.map((p) => ({ ...p, material: coat })) };
    const project = (p) => out.x * p.x + out.y * p.y;
    const leaf = leaves.get(id).footprint;
    const line = leaf.reduce((total, p) => total + project(p), 0) / leaf.length;
    return {
      ...s,
      parts: s.parts.flatMap((p) => {
        const [a, b, c, d] = p.footprint;
        const low = project(a),
          high = project(d);
        if (Math.max(low, high) <= line) return [{ ...p, material: coat }];
        if (Math.min(low, high) >= line) return [p];
        const t = (line - low) / (high - low);
        const mid = (a, b) => ({
          x: a.x + t * (b.x - a.x),
          y: a.y + t * (b.y - a.y),
        });
        const l = mid(a, d),
          r = mid(b, c);
        return [
          {
            ...p,
            material: low < line ? coat : p.material,
            footprint: [a, b, r, l],
          },
          {
            ...p,
            material: high < line ? coat : p.material,
            footprint: [l, r, c, d],
          },
        ];
      }),
    };
  };
}

// The compiler owns the opening, hinge, swing, glazing, lock and handles.
// Recess both faces within the leaf so even a pocket door slides freely.
export function roomDoorParts(s, style, entrances = []) {
  if (
    !/(^|\/)door@\d+(:leaf:\d+)?$/.test(s.id) ||
    !(s.hinge || s.slide) ||
    s.footprint.length !== 4
  )
    return s.parts;
  const [first, ...hardware] = s.parts;
  const glazed = first?.material === "pane";
  if (!glazed && first?.material !== "door") return s.parts;
  const [a, b, , d] = s.footprint;
  const w = Math.hypot(b.x - a.x, b.y - a.y),
    depth = Math.hypot(d.x - a.x, d.y - a.y);
  const h = first.top - first.bottom;
  if (w < 360 || h < 750 || depth < 24 || w < depth) return s.parts;
  const f = new LocalFrame(s.footprint, w, depth, first.bottom);
  const entrance = entrances.find((e) => e.id === s.id.split(":leaf:")[0]);
  const modern = style === "Modern",
    country = style === "Country";
  const inside = modern || country ? "lacquer" : "door";
  const parts = glazed
    ? s.parts.map((p) =>
        modern && !entrance && p.material === "frame"
          ? { ...p, material: inside }
          : p,
      )
    : [...hardware];
  const onRight = (p) =>
    (p.x - a.x) * f.along.x + (p.y - a.y) * f.along.y > w / 2;
  const hingeRight = s.hinge
    ? onRight(s.hinge.pivot)
    : !onRight(hardware.at(-1)?.footprint[0] ?? a);
  const recess = modern ? 5 : 8;
  if (!glazed)
    parts.push(
      f.box(country ? "door" : inside, 0, recess, w, depth - recess, 0, h),
    );
  for (const side of [-1, 1]) {
    const outer =
      entrance &&
      side * ((d.x - a.x) * entrance.out.x + (d.y - a.y) * entrance.out.y) > 0;
    const coat = outer ? "door" : inside;
    // Distances measured back from the finished surface on each face.
    function piece(mat, x0, x1, z0, z1, front = 0, back = recess) {
      const [l, r] = hingeRight ? [w - x1, w - x0] : [x0, x1];
      parts.push(
        f.box(
          mat,
          l,
          side < 0 ? front : depth - back,
          r,
          side < 0 ? back : depth - front,
          z0,
          z1,
        ),
      );
    }
    function border(mat, x, z0, z1, rail, front, back) {
      for (const u of [x, w - x - rail])
        piece(mat, u, u + rail, z0, z1, front, back);
      for (const z of [z0, z1 - rail])
        piece(mat, x + rail, w - x - rail, z, z + rail, front, back);
    }
    if (glazed) {
      // Glazing beads sit inside the reveal. Leave the glass and view clear.
      const pane = first.footprint;
      const gap = Math.min(
        ...pane.map((p) => (p.x - a.x) * f.along.x + (p.y - a.y) * f.along.y),
      );
      if (gap < 1 || gap > w / 2 - 36) continue;
      const back = depth / 2 - 4;
      if (modern) border(entrance ? "frame" : inside, gap, 0, h, 7, 4, back);
      else if (country) {
        border("frame", gap, 0, h, 18, 1, back);
        border("frame", gap + 18, 18, h - 18, 9, 6, back);
      } else {
        border("metal", gap, 0, h, 9, 2, back);
        border("frame", gap + 9, 9, h - 9, 8, 5, back);
      }
      continue;
    }
    if (modern) {
      const x = w * 0.115,
        span = Math.min(160, w * 0.2);
      piece(coat, 0, x, 0, h);
      piece(coat, x + span, w, 0, h);
      for (const z of [0, h - 24]) piece(coat, x, x + span, z, z + 24);
      const count = 5,
        step = span / count;
      for (let i = 0; i < count; i++) {
        const u = x + i * step;
        // The fluting is cut from the same painted surface as the face.
        const left = hingeRight ? w - u - step : u;
        parts.push(
          f.box(
            coat,
            left + 3,
            side < 0 ? 0 : depth - recess,
            left + step - 3,
            side < 0 ? recess : depth,
            24,
            h - 24,
            { shape: "rounded", radius: 2.3 },
          ),
        );
      }
    } else if (country) {
      const stile = Math.min(108, 0.18 * w),
        mid = h * 0.43;
      for (const x of [0, w - stile]) piece(coat, x, x + stile, 0, h);
      for (const [lo, hi] of [
        [0, 125],
        [mid - 50, mid + 50],
        [h - 100, h],
      ])
        piece(coat, stile, w - stile, lo, hi);
      for (const [lo, hi] of [
        [125, mid - 50],
        [mid + 50, h - 100],
      ]) {
        border(outer ? "wood" : "door", stile, lo, hi, 5, 2, recess);
        border(coat, stile + 5, lo + 5, hi - 5, 11, 3, recess);
        const n = Math.ceil((w - stile * 2 - 32) / 105),
          step = (w - stile * 2 - 32) / n;
        for (let i = 0; i < n; i++) {
          const u = stile + 16 + i * step;
          piece(coat, u + 1.6, u + step - 1.6, lo + 16, hi - 16, 5, recess);
        }
      }
    } else {
      const x = Math.min(112, w * 0.23);
      border(coat, 0, 0, h, x, 0, recess);
      border("metal", x, x, h - x, 10, 1, recess);
      border(coat, x + 10, x + 10, h - x - 10, 24, 4, recess);
      border("metal", x + 34, x + 34, h - x - 34, 5, 2, recess);
      const inset = x + 39;
      piece(coat, inset, w - inset, inset, h - inset, 5, recess);
      for (const z of [inset, h - inset - 18]) {
        piece("metal", w * 0.39, w * 0.61, z, z + 18, 2, 5);
        piece(
          "metal",
          w * 0.465,
          w * 0.535,
          z === inset ? z + 18 : z - 36,
          z === inset ? z + 54 : z,
          2,
          5,
        );
      }
    }
  }
  return parts;
}

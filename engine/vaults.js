import {
  area,
  anticlockwise,
  clipConvex,
  spaceOutline,
  subtractConvex,
} from "@plandl/core/geometry";

const liningDepth = 85;

// All geometry stays in PlanDL mm. Read the underside triangles, including
// hips, valleys, orientation and site elevation, rather than fitting a second
// roof to the bounding box.
function triangles(face) {
  const p = face.positions,
    out = [];
  for (let i = 0; i < p.length; i += 9)
    out.push(
      [i, i + 3, i + 6].map((j) => ({ x: p[j], y: p[j + 1], z: p[j + 2] })),
    );
  return out;
}
function plane(tri, depth = liningDepth) {
  const [a, b, c] = tri,
    x = b.x - a.x,
    y = b.y - a.y,
    u = c.x - a.x,
    v = c.y - a.y;
  const det = x * v - y * u;
  if (Math.abs(det) < 1) return;
  const dx = ((b.z - a.z) * v - (c.z - a.z) * y) / det,
    dy = ((c.z - a.z) * x - (b.z - a.z) * u) / det;
  return {
    outline: anticlockwise(tri),
    height: (p) => a.z + dx * (p.x - a.x) + dy * (p.y - a.y) - depth,
  };
}
function contains(poly, p) {
  return poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -0.01;
  });
}
export function vaultPatch(vaults, room, p) {
  return vaults?.find((v) => v.room === room && contains(v.outline, p));
}
export function vaultHeight(vaults, room, p) {
  const patch = vaultPatch(vaults, room, p);
  return (
    patch && patch.z + patch.dx * (p.x - patch.x) + patch.dy * (p.y - patch.y)
  );
}

// The standard cover grid stores the lowest underside of a roof across
// its whole footprint. Raise only cells inside the open living space to
// the actual soffit height so rain and snow stay above the sloped lining.
export function shelterVaults(grid, vaults) {
  if (!vaults?.length) return;
  const { minX, minY, sizeX, sizeY, width, height, data } = grid;
  const cellX = (1000 * sizeX) / width,
    cellY = (1000 * sizeY) / height;
  const x0 = 1000 * minX,
    y0 = 1000 * minY;
  for (const patch of vaults) {
    const xs = patch.outline.map((p) => p.x),
      ys = patch.outline.map((p) => p.y);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / cellX));
    const i1 = Math.min(width - 1, Math.floor((Math.max(...xs) - x0) / cellX));
    const j0 = Math.max(0, Math.floor((Math.min(...ys) - y0) / cellY));
    const j1 = Math.min(height - 1, Math.floor((Math.max(...ys) - y0) / cellY));
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * cellY;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cellX;
        if (!contains(patch.outline, { x, y })) continue;
        const soffit =
          patch.z +
          patch.dx * (x - patch.x) +
          patch.dy * (y - patch.y) +
          liningDepth;
        const index = j * width + i;
        data[index] = Math.max(data[index], soffit / 1000);
      }
    }
  }
}
function cut(pieces, hole) {
  return pieces.flatMap((poly) =>
    area(clipConvex(poly, hole)) > 0.01
      ? subtractConvex(poly, hole).filter((p) => area(p) > 0.01)
      : [poly],
  );
}
function fan(buffer, points, both = false) {
  for (let i = 1; i + 1 < points.length; i++) {
    buffer.push(...points[0], ...points[i], ...points[i + 1]);
    if (both) buffer.push(...points[0], ...points[i + 1], ...points[i]);
  }
}
// Vertical sections use (distance along a world axis, elevation). Keep the
// holes in the outer gable and inner lining precisely registered.
function panel(u, line, points) {
  const v = u === "x" ? "y" : "x";
  const point = ({ x, y }, depth = 0) =>
    u === "x" ? [x, line + depth, y] : [line + depth, x, y];
  return { u, v, line, point, pieces: [anticlockwise(points)] };
}
function levelAt(poly, x) {
  let height = -Infinity;
  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length];
    if (x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x) || a.x === b.x)
      continue;
    height = Math.max(height, a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
  }
  return height;
}
function lightBand(opening, outer, inner, eave, buffers, windows) {
  const u = opening.start.x === opening.end.x ? "y" : "x",
    v = u === "x" ? "y" : "x";
  const sign = ["BOTTOM", "LEFT"].includes(opening.side) ? -1 : 1;
  const line = opening.start[v],
    face = line + sign * opening.faces.outside;
  const front = outer.filter((g) => g.u === u && Math.abs(g.line - face) < 1);
  const back = inner.filter((g) => g.u === u && Math.abs(g.line - line) < 1);
  if (!front.length || !back.length) return;
  const x0 = Math.min(opening.start[u], opening.end[u]),
    x1 = Math.max(opening.start[u], opening.end[u]);
  const sill = eave + 60;
  const head = (x) =>
    Math.min(
      ...[front, back].map((group) =>
        Math.max(...group.map((g) => levelAt(g.profile, x))),
      ),
    ) - 140;
  // A compact light can span the ridge with a pentagonal head. On wide
  // openings keep a structural mullion at each change of slope.
  const cuts = [
    x0,
    x1,
    ...front
      .flatMap((g) => g.profile.map((p) => p.x))
      .filter((x) => x > x0 + 1 && x < x1 - 1),
  ].sort((a, b) => a - b);
  const peak = cuts[1];
  const peaked =
    cuts.length === 3 &&
    x1 - x0 <= 1550 &&
    head(peak) - sill <= 1550 &&
    peak - x0 > 100 &&
    x1 - peak > 100 &&
    head(peak) > Math.max(head(x0 + 12), head(x1 - 12)) &&
    Math.min(head(x0 + 12), head(x1 - 12)) >= sill + 300;
  if (peaked) cuts.splice(1, 1);
  const project = (p, d) => back[0].point(p, d * sign);
  const depth = opening.faces.outside;
  for (let j = 1; j < cuts.length; j++) {
    const length = cuts[j] - cuts[j - 1],
      count = Math.ceil(length / 1550);
    for (let k = 0; k < count; k++) {
      let a = cuts[j - 1] + (length * k) / count + 12,
        b = cuts[j - 1] + (length * (k + 1)) / count - 12;
      const low = sill + (x1 - x0 <= 1550 ? 155 : 300),
        za = head(a),
        zb = head(b);
      if (!Number.isFinite(za + zb) || Math.max(za, zb) < low) continue;
      if (za < low) a += ((b - a) * (low - za)) / (zb - za);
      if (zb < low) b -= ((b - a) * (low - zb)) / (za - zb);
      if (
        b - a < 380 ||
        Math.max(head(a), head(b), head((a + b) / 2)) <= sill + 300
      )
        continue;
      const outline = (d) => [
        { x: a + d, y: sill + d },
        { x: b - d, y: sill + d },
        { x: b - d, y: head(b - d) - d },
        ...(peaked ? [{ x: peak, y: head(peak) - d }] : []),
        { x: a + d, y: head(a + d) - d },
      ];
      const hole = outline(0),
        glass = outline(54);
      // Skip an opening if a partial roof or a setback interrupts its width.
      if ([...Array(5)].some((_, i) => head(a + ((b - a) * i) / 4) < low - 1))
        continue;
      for (const g of [...front, ...back]) g.pieces = cut(g.pieces, hole);
      const mid = depth * 0.48;
      for (let i = 0; i < hole.length; i++) {
        const j = (i + 1) % hole.length,
          h = hole[i],
          t = hole[j],
          r = glass[i],
          s = glass[j];
        fan(
          buffers.lining,
          [project(h, 0), project(t, 0), project(t, depth), project(h, depth)],
          true,
        );
        for (const d of [mid - 32, mid + 32])
          fan(
            buffers.frame,
            [h, t, s, r].map((p) => project(p, d)),
            true,
          );
        fan(
          buffers.frame,
          [
            project(r, mid - 32),
            project(s, mid - 32),
            project(s, mid + 32),
            project(r, mid + 32),
          ],
          true,
        );
      }
      fan(
        buffers.pane,
        glass.map((p) => project(p, mid)),
        true,
      );
      windows.push({
        room: opening.room,
        base: sill,
        top: Math.max(...hole.map((p) => p.y)),
        width: b - a,
        centre: { [u]: (a + b) / 2, [v]: line },
      });
    }
  }
}

function addVault(roof, rooms, plan, model, vaults, windows) {
  const slopes = roof.surfaces
    .filter((f) => f.material === "soffit")
    .flatMap(triangles)
    .map((triangle) => plane(triangle))
    .filter(Boolean);
  const front = [],
    back = [],
    patches = [],
    regions = [];
  const buffers = { ceiling: [], lining: [], frame: [], pane: [], gable: [] };
  for (const face of roof.surfaces.filter((f) => f.material === "outer-wall")) {
    for (const tri of triangles(face)) {
      const u = tri.every((p) => p.y === tri[0].y)
        ? "x"
        : tri.every((p) => p.x === tri[0].x)
          ? "y"
          : null;
      if (!u) {
        fan(
          buffers.gable,
          tri.map((p) => [p.x, p.y, p.z]),
        );
        continue;
      }
      const line = tri[0][u === "x" ? "y" : "x"];
      const g = panel(
        u,
        line,
        tri.map((p) => ({ x: p[u], y: p.z })),
      );
      g.profile = g.pieces[0];
      front.push(g);
    }
  }
  if (!front.length) return;
  const level = model.storeys[roof.storey];
  const eave =
    (rooms[0].floor ?? level.elevation) + (rooms[0].roomHeight ?? level.height);
  for (const room of rooms) {
    const polygon = anticlockwise(spaceOutline(room));
    const faces = [];
    for (const slope of slopes) {
      const outline = clipConvex(polygon, slope.outline);
      if (area(outline) > 1)
        faces.push({
          room: room.name,
          outline: anticlockwise(outline),
          height: slope.height,
        });
    }
    // Leave a normal ceiling intact if the compiler fell back to a partial roof.
    if (
      Math.abs(faces.reduce((s, f) => s + area(f.outline), 0) - area(polygon)) >
      5
    )
      continue;
    patches.push(...faces);
    regions.push(polygon);
    for (const { outline, height } of faces) {
      fan(buffers.ceiling, outline.map((p) => [p.x, p.y, height(p)]).reverse());
      for (const [i, a] of outline.entries()) {
        const b = outline[(i + 1) % outline.length];
        const along = polygon.some((p, j) => {
          const q = polygon[(j + 1) % polygon.length];
          const on = (r) =>
            Math.abs((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) < 1;
          return on(a) && on(b);
        });
        if (!along || Math.hypot(a.x - b.x, a.y - b.y) < 0.1) continue;
        // Merged spaces have no separating wall. Split edges at their actual
        // wall segments so no phantom partition crosses the open room.
        const u = Math.abs(a.x - b.x) < 0.01 ? "y" : "x",
          v = u === "x" ? "y" : "x";
        if (Math.abs(a[v] - b[v]) > 0.01) {
          fan(
            buffers.lining,
            [
              [a.x, a.y, eave - 2],
              [b.x, b.y, eave - 2],
              [b.x, b.y, height(b)],
              [a.x, a.y, height(a)],
            ],
            true,
          );
          continue;
        }
        for (const w of plan.walls) {
          if (
            !w.rooms.includes(room.name) ||
            Math.abs(w.start[v] - a[v]) > 0.01 ||
            Math.abs(w.end[v] - a[v]) > 0.01
          )
            continue;
          const l = Math.max(
            Math.min(a[u], b[u]),
            Math.min(w.start[u], w.end[u]),
          );
          const r = Math.min(
            Math.max(a[u], b[u]),
            Math.max(w.start[u], w.end[u]),
          );
          if (r - l < 0.01) continue;
          const z = (x) => height({ [u]: x, [v]: a[v] });
          const g = panel(u, a[v], [
            { x: l, y: eave - 2 },
            { x: r, y: eave - 2 },
            { x: r, y: z(r) },
            { x: l, y: z(l) },
          ]);
          g.profile = g.pieces[0];
          back.push(g);
        }
      }
    }
  }
  if (!patches.length) return;
  const names = new Set(patches.map((p) => p.room));
  for (const o of plan.openings)
    if (o.type === "WINDOW" && o.faces && names.has(o.room))
      lightBand(o, front, back, eave, buffers, windows);
  for (const g of [...front, ...back])
    for (const poly of g.pieces)
      fan(
        front.includes(g) ? buffers.gable : buffers.lining,
        poly.map((p) => g.point(p)),
        true,
      );
  // Keep only plain numeric data on the scene. The tour worker receives a
  // structured clone and cannot accept a function or a Three material.
  recordPatches(patches, vaults);
  const surfaces = roof.surfaces.filter((f) => f.material !== "outer-wall");
  for (const [name, material] of Object.entries({
    gable: "outer-wall",
    lining: "inner-wall",
    ceiling: "ceiling",
    pane: "pane",
    frame: "frame",
  })) {
    if (buffers[name].length)
      surfaces.push({ material, positions: buffers[name], vault: true });
  }
  return { regions, solid: { ...roof, surfaces } };
}

function recordPatches(patches, vaults) {
  for (const { room, outline, height, attic } of patches) {
    const { x, y } = outline[0],
      z = height({ x, y });
    vaults.push({
      room,
      ...(attic && { attic: true }),
      outline,
      x,
      y,
      z,
      dx: height({ x: x + 1, y }) - z,
      dy: height({ x, y: y + 1 }) - z,
    });
  }
}

// Keep the complete soffit available for collision and roof queries. Split
// only the drawn triangles at the room boundaries so there is no coincident
// plaster over the wood, and no wood on the inside of the attic.
function atticSurfaces(roof, rooms, vaults) {
  return roof.surfaces.flatMap((face) => {
    if (face.material !== "soffit") return [face];
    const ceiling = [], eaves = [], uvs = [];
    for (const [index, tri] of triangles(face).entries()) {
      const slope = plane(tri, 0);
      if (!slope) continue;
      const points = (outline) => anticlockwise(outline).reverse()
        .map((p) => [p.x, p.y, slope.height(p)]);
      let exposed = [slope.outline];
      for (const { room, polygon } of rooms) {
        const outline = clipConvex(slope.outline, polygon);
        if (area(outline) < 0.01) continue;
        recordPatches([{ room, outline, height: slope.height, attic: true }], vaults);
        fan(ceiling, points(outline));
        exposed = cut(exposed, polygon);
      }
      // Preserve the overhang texture coordinates at newly cut edges.
      const uv = face.uvs && [0, 1].map((axis) => plane(tri.map((p, i) => ({
        ...p, z: face.uvs[index * 6 + i * 2 + axis],
      })), 0).height);
      for (const part of exposed) {
        const vertices = points(part);
        fan(eaves, vertices);
        if (uv) fan(uvs, vertices.map(([x, y]) => uv.map((f) => f({ x, y }))));
      }
    }
    if (!ceiling.length) return [face];
    const result = [{ material: "ceiling", positions: ceiling, vault: true }];
    if (eaves.length) result.push({ ...face, positions: eaves, ...(face.uvs && { uvs }) });
    return result;
  });
}

// Only Astra's display copy is altered. Keep the resolved plan, WalkWorld
// and flat roofs above other rooms unchanged.
export function vaultedRooms(model, plan) {
  const vaults = [],
    windows = [],
    replace = new Map(),
    cuts = [];
  const buildings = plan.plans?.length ? plan.plans : [{ plan }];
  for (const { plan: p, name } of buildings) {
    const prefix = name ? name + "/" : "";
    // PlanDL already cuts the attic walls. Read those exact slopes for
    // lighting, weather and trim, including a house placed on a site.
    const attic = p.roofs?.find((r) => r.kneeWall !== undefined);
    if (attic) {
      const indoor = (q) => [
        ...q.rooms, ...(q.voids ?? []), ...(q.stairs ?? []).filter(s => !s.stair?.outside),
      ];
      const names = new Set(indoor(p).filter(r => r.storey === attic.storey)
        .map(r => prefix + r.name));
      const regions = indoor(plan).filter(r => names.has(r.name)).map(r => ({
        polygon: spaceOutline(r), room: r.name,
        level: r.levelIndex ?? model.storeys.findIndex(s => s.name === r.storey),
      }));
      for (const roof of model.solids) {
        if (!roof.surfaces || !roof.id.startsWith(prefix + "roof:")) continue;
        const rooms = regions.filter(r => r.level === roof.storey);
        if (rooms.length) replace.set(roof, {
          ...roof, displaySurfaces: atticSurfaces(roof, rooms, vaults),
        });
      }
      continue;
    }
    if (
      (p.storeys?.length ?? 1) > 1 ||
      !p.roofs?.some((r) => r.type === "GABLE" || r.gables?.length)
    )
      continue;
    const living = plan.rooms.filter(
      (r) => (r.prefix ?? "") === prefix && r.roomType === "LIVING",
    );
    const rooms = plan.rooms.filter(
      (r) =>
        (r.prefix ?? "") === prefix &&
        living.some(
          (l) => l === r || l.merge?.some((x) => prefix + x === r.name),
        ),
    );
    if (!rooms.length) continue;
    for (const roof of model.solids) {
      if (
        !roof.id.startsWith(prefix + "roof:") ||
        !roof.ceiling ||
        !roof.surfaces
      )
        continue;
      const vault = addVault(roof, rooms, plan, model, vaults, windows);
      if (vault) {
        replace.set(roof, vault.solid);
        cuts.push({ prefix, storey: roof.storey, regions: vault.regions });
      }
    }
  }
  if (!replace.size) return model;
  const solids = model.solids.flatMap((s) => {
    if (replace.has(s)) return [replace.get(s)];
    if (!s.ceiling || s.kind !== "roof" || s.surfaces) return [s];
    const parts = cuts.find(
      (c) => s.storey === c.storey && s.id.startsWith(c.prefix + "slab:"),
    );
    if (!parts) return [s];
    // The ring beam stays above the walls. Its newly exposed indoor edges
    // and the edge of the remaining flat slab need a plaster finish.
    const pieces = s.id.includes(":over:")
      ? [s.footprint]
      : parts.regions.reduce(cut, [anticlockwise(s.footprint)]);
    return pieces.map((footprint, i) => {
      const lined = [];
      for (const [j, a] of footprint.entries()) {
        const b = footprint[(j + 1) % footprint.length];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (parts.regions.some((poly) => contains(poly, mid))) lined.push(mid);
      }
      return {
        ...s,
        footprint,
        id: i ? s.id + ":flat:" + i : s.id,
        // Over-wall strips are inset by 1 mm on the compiler's closed
        // slab. Without the slab that seam would leak daylight.
        ...(lined.length && s.id.includes(":over:")
          ? { bottom: s.bottom - 1, top: s.top + 1 }
          : {}),
        ...(lined.length
          ? { lined, lining: "inner-wall", finish: "inner-wall" }
          : {}),
      };
    });
  });
  return { ...model, solids, vaults, gableWindows: windows };
}

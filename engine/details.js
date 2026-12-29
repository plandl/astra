import { BoxGeometry, InstancedMesh, Matrix4 } from "three";
import { openingInward } from "@plandl/core/geometry";

// The plan supplies the outward direction and wall faces. Pane solids supply
// the actual span and elevation after placement, split glazing and floor offsets.
export function exteriorWindows(plan, model) {
  const openings = new Map(
    plan.openings
      .filter((o) => o.type === "WINDOW")
      .map((o) => [(o.prefix ?? "") + "window@" + o.location.line, o]),
  );
  const windows = [];
  for (const s of model.solids) {
    // Gable glazing already carries its sloped head and reveals in the mesh.
    if (s.kind !== "window" || s.surfaces) continue;
    const o = openings.get(s.id.replace(/(~\d+|:over)$/, ""));
    if (!o) continue;
    const normal = openingInward(o),
      nx = -normal.x,
      ny = -normal.y;
    const tx = -ny,
      ty = nx;
    const projection = (p) => p.x * tx + p.y * ty;
    const us = s.footprint.map(projection);
    const low = Math.min(...us),
      high = Math.max(...us);
    const mid = (high + low) / 2;
    const point = (u, v) => ({
      x:
        (o.start.x + tx * (mid - projection(o.start))) / 1000 + tx * u + nx * v,
      y:
        (o.start.y + ty * (mid - projection(o.start))) / 1000 + ty * u + ny * v,
    });
    const line = (p) => nx * (p.x - o.start.x) + ny * (p.y - o.start.y);
    const walls = plan.walls.filter(
      (w) =>
        w.storey === o.storey &&
        w.prefix === o.prefix &&
        Math.abs(line(w.start)) < 2 &&
        Math.abs(line(w.end)) < 2,
    );
    if (
      !walls.some(
        (w) =>
          w.type === "OUTER" &&
          Math.min(projection(w.start), projection(w.end)) <= mid + 1 &&
          Math.max(projection(w.start), projection(w.end)) >= mid - 1,
      )
    )
      continue;
    let gap = 1000;
    for (const other of plan.openings) {
      if (
        other === o ||
        other.storey !== o.storey ||
        other.prefix !== o.prefix ||
        Math.abs(line(other.start)) > 2 ||
        Math.abs(line(other.end)) > 2
      )
        continue;
      const a = projection(other.start),
        b = projection(other.end);
      gap = Math.min(
        gap,
        Math.max(Math.min(a, b) - high, low - Math.max(a, b), 0),
      );
    }
    windows.push({
      id: s.id,
      point,
      angle: Math.atan2(ty, tx),
      width: (high - low) / 1000,
      h: (s.top - s.bottom) / 1000,
      z: s.bottom / 1000,
      face: o.faces.outside / 1000,
      glass: (o.faces.outside - o.faces.inside) / 2000,
      gap: gap / 1000,
      tall: !!o.tall,
      combined: !!o.doors,
    });
  }
  return windows;
}

export function reveals(windows, material) {
  const transforms = [];
  for (const { point, angle, width, h, z, face, tall, combined } of windows) {
    if (combined) continue;
    function bar(u, v, w, d, height) {
      // Seat the casing on the facade. Extending it back into the wall
      // puts its inside edge on the same plane as the plaster return.
      const { x, y } = point(u, face + d / 2);
      transforms.push(
        new Matrix4()
          .makeRotationZ(angle)
          .scale({ x: w, y: d, z: height })
          .setPosition(x, y, z + v),
      );
    }
    for (const sign of [-1, 1])
      bar(sign * (width / 2 + 0.033), h / 2, 0.066, 0.1025, h);
    bar(0, h + 0.045, width + 0.19, 0.11, 0.09);
    // Floor-height glazing already has a bottom rail. A projecting sill
    // below that rail would put its top face flush with the terrace tiles.
    if (!tall) bar(0, -0.035, width + 0.23, 0.16, 0.07);
  }
  const detail = new InstancedMesh(
    new BoxGeometry(),
    material,
    transforms.length,
  );
  transforms.forEach((m, i) => detail.setMatrixAt(i, m));
  detail.castShadow = detail.receiveShadow = true;
  return detail;
}

// Locate the main pedestrian entrance of each building, excluding plot gates.
export function elevations(plan, model) {
  const entries = new Map(),
    bands = [];
  for (const e of model.entrances) {
    const o = plan.openings.find(
      (o) => (o.prefix ?? "") + "door@" + o.location.line === e.id,
    );
    if (!o || e.rank < 0 || entries.has(o.prefix)) continue;
    const door = model.solids.find((s) => s.id === e.id);
    if (!door) continue;
    const angle = Math.atan2(e.out.x, -e.out.y);
    const point = (d) => ({
      x: e.x / 1000 + e.out.x * d,
      y: e.y / 1000 + e.out.y * d,
    });
    entries.set(o.prefix, {
      point,
      angle,
      width: e.width / 1000,
      face: o.faces.outside / 1000,
      head: door.top / 1000,
    });
  }
  for (const w of plan.walls) {
    if (w.type !== "OUTER") continue;
    const level =
      model.storeys[
        w.levelIndex ?? model.storeys.findIndex((s) => s.name === w.storey)
      ];
    if (!level) continue;
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      length = Math.hypot(dx, dy);
    if (!length) continue;
    const sign = w.interiorSide === "LEFT" ? 1 : -1;
    const nx = (sign * dy) / length,
      ny = (-sign * dx) / length;
    const room = plan.rooms.find(
      (r) => r.name === w.rooms[0] && r.storey === w.storey,
    );
    const floor = room?.floor ?? level.elevation,
      height = room?.roomHeight ?? level.height;
    const z = floor + height - 180;
    // Leave clear any high opening crossing this course.
    if (
      plan.openings.some((o) => {
        if (o.prefix !== w.prefix || o.storey !== w.storey) return false;
        const dist = (p) => (p.x - w.start.x) * nx + (p.y - w.start.y) * ny;
        if (Math.abs(dist(o.start)) > 1 || Math.abs(dist(o.end)) > 1)
          return false;
        const u = (p) =>
          ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / length;
        if (
          Math.max(u(o.start), u(o.end)) <= 0 ||
          Math.min(u(o.start), u(o.end)) >= length
        )
          return false;
        const id =
          (o.prefix ?? "") + o.type.toLowerCase() + "@" + o.location.line;
        return model.solids.some((s) => s.id === id && s.top > z - 120);
      })
    )
      continue;
    const offset = w.outside + 24;
    bands.push({
      x: (w.start.x + dx / 2 + nx * offset) / 1000,
      y: (w.start.y + dy / 2 + ny * offset) / 1000,
      z: z / 1000,
      length: length / 1000,
      angle: Math.atan2(dy, dx),
    });
  }
  return { entries: [...entries.values()], bands };
}

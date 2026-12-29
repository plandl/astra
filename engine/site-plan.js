// The stock renderer prefixes solid IDs with the placed building's name.
// Use the same namespace for surfaces and room switches on multi-house sites.
export function sitePlan(plan, model) {
  if (!plan.plans?.length) return plan;
  const out = {
    ...plan,
    terraces: [...(plan.terraces ?? [])],
    voids: [...(plan.voids ?? [])],
    stairs: [...(plan.stairs ?? [])],
  };
  for (const key of ["rooms", "walls", "openings", "furniture"])
    out[key] = [...plan[key]];
  for (const { name, offset, plan: p } of plan.plans) {
    const prefix = name + "/";
    const move = ({ x, y }) => ({ x: x + offset.x, y: y + offset.y });
    function located(item) {
      const level = p.storeys?.find((s) => s.name === item.storey);
      const storey =
        (model.groundStorey ?? 0) +
        (level
          ? p.storeys.indexOf(level) -
            p.storeys.filter((s) => s.elevation < 0).length
          : 0);
      return {
        ...item,
        prefix,
        storey: model.storeys[storey]?.name,
        levelIndex: storey,
      };
    }
    for (const r of [
      ...p.rooms,
      ...(p.terraces ?? []),
      ...(p.voids ?? []),
      ...(p.stairs ?? []),
    ]) {
      const { minX, minY, maxX, maxY } = r.bounds;
      const room = located(r);

      // Child floor levels may be raised above the site or below grade.
      const slab = model.solids.find(
        (s) =>
          s.id.startsWith(prefix) &&
          s.kind === "slab" &&
          s.storey === room.levelIndex &&
          s.material === (r.type === "TERRACE" ? "terrace" : "floor"),
      );
      const spaces =
        r.type === "VOID"
          ? out.voids
          : r.type === "STAIR"
            ? out.stairs
            : r.type === "TERRACE"
              ? out.terraces
              : out.rooms;
      spaces.push({
        ...room,
        name: prefix + r.name,
        label: name + " · " + (r.label || r.name),
        floor: slab?.top,
        roomHeight:
          p.storeys?.find((s) => s.name === r.storey)?.height ??
          p.defaults?.height,
        bounds: {
          minX: minX + offset.x,
          maxX: maxX + offset.x,
          minY: minY + offset.y,
          maxY: maxY + offset.y,
        },
      });
    }
    for (const w of p.walls)
      out.walls.push({
        ...located(w),
        rooms: w.rooms.map((r) => prefix + r),
        start: move(w.start),
        end: move(w.end),
      });
    for (const o of p.openings)
      out.openings.push({
        ...located(o),
        room: prefix + o.room,
        start: move(o.start),
        end: move(o.end),
      });
    for (const f of p.furniture)
      out.furniture.push({ ...located(f), room: prefix + f.room });
  }
  return out;
}

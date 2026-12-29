import { doorLinings } from "./door-panels.js";
import { neighbourhoodLayout } from "./neighbourhood/layout.js";
import { treeSpecs } from "./trees.js";
import { vaultedRooms } from "./vaults.js";
import { shaftBases } from "./chimney.js";
import {
  FURNITURE_HEIGHTS,
  area,
  anticlockwise,
  clipConvex,
  subtractConvex,
  rectangle,
  spaceContains,
} from "@plandl/core/geometry";

// Split the top finish only. A single structural slab often spans the kitchen,
// hall and living room, and its underside may be another room's ceiling.
export function floorRegions(s, kitchens) {
  let wood = [anticlockwise(s.footprint)];
  const tiles = [];
  for (const k of kitchens) {
    if (k.level !== s.storey) continue;
    const next = [];
    for (const part of wood) {
      const overlap = clipConvex(part, k.polygon);
      if (area(overlap) < 0.01) {
        next.push(part);
        continue;
      }
      tiles.push(overlap);
      next.push(
        ...subtractConvex(part, k.polygon).filter((r) => area(r) > 0.01),
      );
    }
    wood = next;
  }
  return tiles.length ? { wood, tiles } : undefined;
}

export function siteFeatures(model, plan) {
  model = vaultedRooms(model, plan);
  // PlanDL 0.15.3 translates the wall footprint on a plot but leaves its
  // finish selectors in the building's coordinates. Keep the compiler model
  // untouched and translate only selectors that still use local coordinates.
  const placements = new Map(
    plan.plans?.map(({ name, offset }) => [name, offset]),
  );
  // Slab edge strips under and over walls have an exterior default.
  // Exposed faces looking into an atrium or a loft need plaster instead.
  const voids = new Map();
  for (const v of [...(plan.voids ?? []), ...(plan.stairs ?? [])]) {
    const level =
      v.levelIndex ?? model.storeys.findIndex((l) => l.name === v.storey);
    if (level <= (model.groundStorey ?? 0)) continue;
    if (!voids.has(level)) voids.set(level, []);
    voids.get(level).push(v);
  }
  // A stairwell can share the other face of a beam with a void.
  // Use the enclosing floor below for the inside/outside test there.
  for (const [level, spaces] of voids) {
    for (const room of plan.rooms) {
      const below =
        room.levelIndex ??
        model.storeys.findIndex((l) => l.name === room.storey);
      if (below === level - 1) spaces.push(room);
    }
  }
  const kitchenRooms = plan.rooms.filter(
    (r) =>
      r.roomType === "KITCHEN" ||
      (!r.roomType &&
        plan.rooms.some(
          (q) =>
            q.name === r.compound &&
            q.roomType === "KITCHEN" &&
            q.storey === r.storey,
        )),
  );
  // A kitchenette may also be part of an open living space.
  const cooking = new Set(["OVEN", "COOKTOP", "HOOD"]);
  const roomKey = (f) => JSON.stringify([f.storey, f.room]);
  const kitchenIds = new Set([
    ...kitchenRooms.map((r) => roomKey({ room: r.name, storey: r.storey })),
    ...plan.furniture.filter((f) => cooking.has(f.type)).map(roomKey),
  ]);
  const kitchens = kitchenRooms.map((r) => {
    const { minX, minY, maxX, maxY } = r.bounds;
    const polygon = rectangle(minX, minY, maxX, maxY);
    if (r.half) {
      const x = r.half.includes("LEFT") ? maxX : minX,
        y = r.half.includes("TOP") ? minY : maxY;
      polygon.splice(
        polygon.findIndex((p) => p.x === x && p.y === y),
        1,
      );
    }
    return {
      level:
        r.levelIndex ?? model.storeys.findIndex((s) => s.name === r.storey),
      polygon: anticlockwise(polygon),
    };
  });
  const furniture = new Map(
    plan.furniture.map((f) => [
      (f.prefix ?? "") + "furniture@" + f.location.line,
      f,
    ]),
  );
  // Extend the visible grass to the illustrative buildings without
  // extending the walkable area or changing the camera bounds.
  const lining = doorLinings(model);
  const backdrops = new Map();
  if (plan.plot)
    for (const zone of neighbourhoodLayout(plan.plot).values())
      backdrops.set("beyond:" + plan.plot.name + ":" + zone.edge.index, zone);
  // PlanDL lays the aprons around sockets before clipping paths against
  // them. Only the latter and entrance steps are cleared of snow.
  const aprons = (plan.sockets ?? []).reduce(
    (n, socket) => n + (socket.surround?.polygons.length ?? 0),
    0,
  );
  const trees = treeSpecs(plan, model);
  const bases = shaftBases(model.solids);
  const treeIds = new Set(trees.flatMap((t) => [t.id, t.id + ":trunk"]));
  const pools = new Set(
    model.solids
      .filter((s) => s.material === "water" && s.id.includes("/"))
      .map((s) => s.id.split("/")[0]),
  );
  return {
    ...model,
    trees,
    solids: model.solids.map((s) => {
      if (s.kind === "door" && s.material === "frame") return lining(s);
      // Terrain replaces the illustrative band visually. Keep its collision.
      const zone = backdrops.get(s.id);
      if (zone) {
        // One visible surface. Roads and sculpted land supply their own.
        if (zone.edge.beyond !== "NEIGHBOUR") return { ...s, parts: [] };
        if (!zone.clipped) return { ...s, visualFootprint: zone.outline };
        return {
          ...s,
          visualFootprint: zone.outline,
          parts: zone.pieces.map((footprint) => ({
            footprint,
            bottom: s.bottom,
            top: s.top,
            material: s.material,
          })),
        };
      }
      if (bases.has(s)) return { ...s, bottom: bases.get(s) };
      if (
        s.material === "terrace" &&
        ((s.id.startsWith("path:") &&
          Number(s.id.split(":").at(-2)) >= aprons) ||
          /(^|\/)steps:/.test(s.id))
      )
        return { ...s, finish: "path" };
      if (
        voids.size &&
        s.sides === "outer-wall" &&
        (s.kind === "slab" || s.kind === "roof")
      ) {
        const spaces = voids.get(s.storey + (s.ceiling ? 1 : 0));
        if (spaces) {
          const lined = [];
          for (const [i, a] of s.footprint.entries()) {
            const b = s.footprint[(i + 1) % s.footprint.length];
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            if (spaces.some((v) => spaceContains(v, mid))) lined.push(mid);
          }
          if (lined.length)
            s = {
              ...s,
              lined,
              lining: "inner-wall",
              ...(s.material === "roof" ? { finish: "inner-wall" } : {}),
            };
        }
      }
      if (
        placements.size &&
        (s.outdoors || s.lined) &&
        s.kind !== "roof" &&
        s.kind !== "slab"
      ) {
        const delta = placements.get(s.id.split("/")[0]);
        if (delta) {
          const place = ({ x, y }) => ({ x: x + delta.x, y: y + delta.y });
          const onEdge = (p) =>
            s.footprint.some((a, i) => {
              const b = s.footprint[(i + 1) % s.footprint.length];
              return (
                Math.hypot(p.x - (a.x + b.x) / 2, p.y - (a.y + b.y) / 2) < 1
              );
            });
          const located = (p) => (onEdge(p) ? p : place(p));
          return {
            ...s,
            outdoors: s.outdoors?.map(located),
            lined: s.lined?.map(located),
          };
        }
      }
      // Wardrobe doors are independent solids, keyed to their parent.
      const item = furniture.get(s.id.split(":door:")[0]);
      if (item && s.kind === "furniture") {
        s = { ...s, fitting: item.type };
        // The language fixes the border footprint. Allow flowering stalks
        // to rise above the stock renderer's 400 mm bedding plants.
        if (item.type === "FLOWERS") s.top = s.bottom + 660;
        if (item.type === "BUSH") s.plantType = item.plantType ?? "DECIDUOUS";
        if (item.type === "CABINET")
          s.underSink = item.insets?.some((inset) => inset.type === "SINK");
        if (item.type === "ISLAND")
          s.reverseBase = item.stools?.side === "FRONT";
      }
      if (item?.type === "WARDROBE") return { ...s, wardrobe: true };
      if (item?.type === "BENCH" && !item.tiers && s.footprint.length === 4)
        return { ...s, bench: true };
      if (item?.type === "DESK") return { ...s, desk: true };
      if (item?.type === "WASHER" && s.footprint.length === 4)
        return { ...s, washer: true };
      if (
        s.footprint.length === 4 &&
        s.parts &&
        !s.bathFixture &&
        (cooking.has(item?.type) ||
          (item?.type === "SINK" && kitchenIds.has(roomKey(item))))
      )
        return {
          ...s,
          kitchen: item.type,
          hob: item.hob !== false,
          reversed: item.setInto?.facing === "BACK",
        };
      if (item?.type === "DISHWASHER" && s.parts) {
        // Match the continuous 40 mm stone cap on PlanDL base units.
        const top = s.bottom + FURNITURE_HEIGHTS.CABINET;
        if (s.top <= top - 40)
          return {
            ...s,
            parts: [
              ...s.parts,
              {
                material: "stone",
                footprint: s.footprint,
                bottom: top - 40,
                top,
              },
            ],
          };
      }
      if (item?.type === "LOUNGER" && s.parts?.length === 7)
        return { ...s, lounger: true };
      if (treeIds.has(s.id))
        return {
          ...s,
          parts: s.parts.filter((p) =>
            ["litter", "blossom", "fruit"].includes(p.material),
          ),
        };
      if (s.material === "water" && s.parts)
        return {
          ...s,
          parts: s.parts.map((p) =>
            p.material === "stone" ? { ...p, material: "coping" } : p,
          ),
        };
      if (
        s.kind === "slab" &&
        s.material === "terrace" &&
        pools.has(s.id.split("/")[0])
      )
        return { ...s, material: "deck", sides: "coping" };
      if (
        s.kind === "slab" &&
        s.material === "floor" &&
        !s.finish &&
        kitchens.length
      ) {
        const regions = floorRegions(s, kitchens);
        if (regions) return { ...s, regions };
      }
      return s;
    }),
  };
}

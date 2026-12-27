import { treeSpecs } from "./trees.js";
import {
  FURNITURE_HEIGHTS,
  area,
  anticlockwise,
  clipConvex,
  subtractConvex,
  rectangle,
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
  const kitchens = plan.rooms
    .filter(
      (r) =>
        r.roomType === "KITCHEN" ||
        (!r.roomType &&
          plan.rooms.some(
            (q) =>
              q.name === r.compound &&
              q.roomType === "KITCHEN" &&
              q.storey === r.storey,
          )),
    )
    .map((r) => {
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
  const dishwashers = new Set(
    plan.furniture
      .filter((f) => f.type === "DISHWASHER")
      .map((f) => (f.prefix ?? "") + "furniture@" + f.location.line),
  );
  const loungers = new Set(
    plan.furniture
      .filter((f) => f.type === "LOUNGER")
      .map((f) => (f.prefix ?? "") + "furniture@" + f.location.line),
  );
  // Extend the visible grass to the illustrative buildings without
  // extending the walkable area or changing the camera bounds.
  const backdrops = new Map();
  for (const edge of plan.plot?.edges ?? []) {
    const depth =
      edge.beyond === "NEIGHBOUR"
        ? 12000
        : edge.beyond === "FOREST"
          ? 10000
          : 0;
    if (!depth) continue;
    const offset = (p) => ({
      x: p.x - edge.inward.x * depth,
      y: p.y - edge.inward.y * depth,
    });
    backdrops.set(
      "beyond:" + plan.plot.name + ":" + edge.index,
      anticlockwise([
        edge.start,
        edge.end,
        offset(edge.end),
        offset(edge.start),
      ]),
    );
  }
  const trees = treeSpecs(plan, model);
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
      if (dishwashers.has(s.id) && s.parts) {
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
      if (backdrops.has(s.id))
        return { ...s, visualFootprint: backdrops.get(s.id) };
      if (loungers.has(s.id) && s.parts?.length === 7)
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

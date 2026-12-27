import { treeSpecs } from "./trees.js";
import {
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

function gateLeaf(s, g) {
  const { start, end, inward } = g;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const dx = (end.x - start.x) / length,
    dy = (end.y - start.y) / length;
  const angle = (Math.sign(dx * inward.y - dy * inward.x) * Math.PI) / 2;
  const at = (u, v) => ({
    x: start.x + u * dx + v * inward.x,
    y: start.y + u * dy + v * inward.y,
  });
  function bar(material, x1, x2, y1, y2, bottom, top) {
    return {
      material,
      footprint: [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)],
      bottom,
      top,
    };
  }
  const parts = [
    bar("door", 12, length - 12, -23, 23, s.bottom, s.top),
    bar("post", 12, length - 12, -31, 31, s.top - 62, s.top),
    bar("metal", length - 174, length - 65, -63, 63, 780, 832),
  ];
  const open = parts.map((p) => ({
    ...p,
    footprint: p.footprint.map((q) => ({
      x: start.x - Math.sign(angle) * (q.y - start.y),
      y: start.y + Math.sign(angle) * (q.x - start.x),
    })),
  }));
  return {
    ...s,
    hinge: { pivot: start, angle },
    parts,
    open,
    grip: bar("metal", 0, length, -85, 85, s.bottom, s.top),
  };
}
export function siteFeatures(model, plan) {
  const gates = new Map(
    (plan.plot?.gates ?? []).map((g) => ["gate@" + g.location.line, g]),
  );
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
      if (gates.has(s.id)) return gateLeaf(s, gates.get(s.id));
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

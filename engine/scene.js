import { indexPlotBasements } from "./plot-levels.js";
import { gateLeaves } from "./gates.js";
// The viewer already resolved rotation, mirroring, option groups and referenced
// houses. Retain that exact plan alongside the scene, without parsing it again.
import { buildScene as compile } from "@plandl/3d";
export * from "@plandl/3d";

export function buildScene(plan, options) {
  const model = compile(plan, options);
  indexPlotBasements(model, plan);
  // Both renderers, collision handling and the sun study use this scene.
  // Only plot boundaries change. Terrace and stair railings keep their heights.
  if (plan.plot) {
    const { edges, fence, gates, name } = plan.plot;
    const heights = new Map(
      edges.map((e) => [e.index, e.beyond === "ROAD" ? 1200 : 1800]),
    );
    const openings = new Map(gates.map((g) => ["gate@" + g.location.line, g]));
    const tops = new Map(
      gates.map((g) => ["gate@" + g.location.line, heights.get(g.edge)]),
    );
    fence.forEach((piece, i) =>
      tops.set("fence:" + name + ":" + i, heights.get(piece.edge)),
    );
    // Adjacent runs share one corner post. Keep the taller one.
    const posts = new Map(),
      solids = [];
    for (const s of model.solids) {
      const height = tops.get(s.id.split(":post:")[0]);
      if (!height) {
        solids.push(s);
        continue;
      }
      const top = height + (s.kind === "post" ? 100 : 0);
      model.bounds.max.z = Math.max(model.bounds.max.z, top);
      if (s.kind === "post") {
        const key = JSON.stringify(s.footprint);
        const existing = posts.get(key);
        if (existing && existing.top >= top) continue;
        posts.set(key, { ...s, top });
      } else if (openings.has(s.id))
        solids.push(...gateLeaves({ ...s, top }, openings.get(s.id)));
      else solids.push({ ...s, top });
    }
    model.solids = solids.concat([...posts.values()]);
  }
  Object.defineProperty(model, "resolvedPlan", { value: plan });
  return model;
}

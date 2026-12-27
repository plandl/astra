import { groundCuts } from "@plandl/core/geometry";

// PlanDL places each building relative to ground, so a basement has a
// negative storey in a compiled plot. The picker and WalkWorld both index
// floors from the bottom. Share one translation across the drawing and scene.
export function groundIndex(plan) {
  if (plan.plans?.length)
    return Math.max(0, ...plan.plans.map(({ plan }) => groundIndex(plan)));
  return plan.storeys?.filter((s) => s.basement).length ?? 0;
}

export function atStorey(child, relative) {
  return child.storeys?.[groundIndex(child) + relative];
}

export function indexPlotBasements(model, plan) {
  if (!plan.plans?.length) return;
  const shift = groundIndex(plan);
  if (!shift) return;
  const deepest = plan.plans.find((p) => groundIndex(p.plan) === shift);
  const levels = deepest.plan.storeys
    .slice(0, shift)
    .map(({ name, label, elevation, height }) => ({
      name,
      label,
      elevation,
      height,
      basement: true,
    }));
  model.storeys = [...levels, ...model.storeys];
  model.groundStorey = shift;
  for (const parts of [
    model.solids,
    model.lamps,
    model.glows,
    model.beams,
    model.mirrors,
    model.festive,
  ]) {
    for (const part of parts) part.storey += shift;
  }
  if (shift < 2) return;
  // Excavate a lower cutaway at each basement ceiling, using the placed
  // footprints rather than the building's original local coordinates.
  model.groundCuts = levels.slice(0, -1).map((level) => ({
    level: level.elevation + level.height + model.ground,
    holes: [],
  }));
  for (const { plan: child, offset } of plan.plans) {
    const base = shift - groundIndex(child);
    for (const [i, cut] of groundCuts(child).entries()) {
      const target = model.groundCuts[base + i];
      target.level = Math.min(target.level, cut.level);
      for (const ring of cut.holes)
        target.holes.push(
          ring.map(({ x, y }) => ({
            x: x + offset.x,
            y: y + offset.y,
          })),
        );
    }
  }
}

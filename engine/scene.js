// The viewer already resolved rotation, mirroring, option groups and referenced
// houses. Retain that exact plan alongside the scene, without parsing it again.
import { buildScene as compile } from "@plandl/3d";
export * from "@plandl/3d";
export function buildScene(plan, options) {
  const model = compile(plan, options);
  Object.defineProperty(model, "resolvedPlan", { value: plan });
  return model;
}

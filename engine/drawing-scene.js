import { buildScene as build } from "./scene.js";
import { sunPatches as indoor, sunVector } from "@plandl/3d";
export * from "./scene.js";

// The viewer resolves a new plan object on every redraw, even on a change
// of time, labels or storey. Keep just the current drawing's scene. Compare
// the resolved content so placements, options and orientation all count.
let current;
export function buildScene(plan) {
  const key = JSON.stringify(plan);
  if (current?.key !== key) current = { key, scene: build(plan) };
  return current.scene;
}

// Keep the direction even when there are no sunlit windows. The native
// stage passes this list straight through to the SVG adapter.
export function sunPatches(plan, position, north = 0) {
  const patches = indoor(plan, position, north);
  if (plan.plot) patches.plotSun = sunVector(position, north);
  return patches;
}

// A redraw supersedes pending preparation. Let the new drawing paint first.
let prepare, latest;
export function onDrawing(callback) {
  prepare = callback;
  latest = undefined;
}
export function drawn(plan) {
  if (!prepare) return;
  latest = plan;
  requestAnimationFrame(() => {
    if (plan !== latest) return;
    const run = () => {
      if (plan === latest) prepare(plan);
    };
    if (window.requestIdleCallback)
      window.requestIdleCallback(run, { timeout: 800 });
    else setTimeout(run, 0);
  });
}

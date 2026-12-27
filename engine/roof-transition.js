import { ease } from "./assembly.js";

// Each roof travels with its fascia, soffit and chimney. Apply the offset
// for one draw only, so Walk, assembly and picking always see the real model.
export function roofPose(closed) {
  return { lift: 1.85 * ease(1 - closed), opacity: ease(closed, 0.12, 0.86) };
}

export function changeRoof(viewer, outside) {
  if (
    !viewer.model ||
    viewer.motion.matches ||
    viewer.isWalking ||
    outside === !!viewer.options.roof
  )
    return;
  const from = viewer.roofTransition?.closed ?? Number(!outside);
  viewer.roofTransition?.dispose();
  const to = Number(outside);
  const finishes = new Map();
  let start;
  viewer.roofTransition = {
    closed: from,
    dispose() {
      for (const material of finishes.values()) material.dispose();
      viewer.roofTransition = undefined;
    },
    draw(now) {
      start ??= now;
      const elapsed = (now - start) / 1180;
      if (
        elapsed >= Math.abs(to - from) ||
        viewer.isWalking ||
        viewer.motion.matches ||
        viewer.assembly ||
        viewer.exploded ||
        !!viewer.options.roof !== outside
      ) {
        this.dispose();
        return viewer.drawScene();
      }
      this.closed = from + Math.sign(to - from) * elapsed;
      const { lift, opacity } = roofPose(this.closed);
      const saved = [];
      try {
        for (const b of viewer.buckets) {
          if (!b.ceiling) continue;
          const m = b.mesh;
          saved.push([m, m.material, m.position.z, m.visible]);
          const source = viewer.materials.get(b.material);
          if (!finishes.has(source)) {
            const finish = source.clone();
            // Three's clone omits the snow and lighting shader hooks.
            finish.onBeforeCompile = source.onBeforeCompile;
            finish.customProgramCacheKey = source.customProgramCacheKey;
            finish.transparent = true;
            finishes.set(source, finish);
          }
          m.material = finishes.get(source);
          m.material.opacity = source.opacity * opacity;
          m.position.z += lift;
          m.visible = opacity > 0;
        }
        viewer.drawScene();
      } finally {
        for (const [mesh, material, z, visible] of saved) {
          mesh.material = material;
          mesh.position.z = z;
          mesh.visible = visible;
        }
      }
      viewer.render();
    },
  };
}

import { cutStorey } from "@plandl/3d";
import { VIEW_FLIGHT } from "./interaction.js";
import { movingParts, roofStart, roofEnd, setRoofPose } from "./origami.js";

// Play just the roof chapter of Paper to house alongside the native camera
// flight. Reversing halfway starts at the same point on the paper timeline.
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
  const levels = viewer.model.storeys;
  const previousCut = cutStorey(levels.length, viewer.options.storey);
  const parts = movingParts(viewer, [], true);
  let start;
  viewer.roofTransition = {
    closed: from,
    dispose() {
      parts.dispose();
      viewer.roofTransition = undefined;
    },
    draw(now) {
      start ??= now;
      const elapsed = (now - start) / VIEW_FLIGHT;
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
      const t = roofStart + (roofEnd - roofStart) * this.closed;
      const cut = outside
        ? cutStorey(levels.length, viewer.options.storey)
        : previousCut;
      parts.draw(t);
      const saved = [];
      try {
        for (const b of viewer.buckets) {
          if (!b.ceiling || b.storey > cut) continue;
          const m = b.mesh;
          saved.push([m, m.material, m.position.z, m.scale.z, m.visible]);
          m.material = viewer.materials.get(b.material);
          setRoofPose(m, levels[b.storey], t);
        }
        viewer.drawScene();
      } finally {
        for (const [mesh, material, z, scale, visible] of saved) {
          mesh.material = material;
          mesh.position.z = z;
          mesh.scale.z = scale;
          mesh.visible = visible;
        }
      }
      viewer.render();
    },
  };
}

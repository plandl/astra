import { dropsLeaves } from "./tree-regions.js";
import { autumnLeaf } from "./groundcover.js";
import * as T from "three";
import { smoothstep, underCover } from "@plandl/3d";

// Sample trajectories by movie time. Pausing, rewinding and skipping frames
// give the same leaf positions, without running a separate animation loop.
export function weather(model, garden, covers, plotTrees = []) {
  const group = new T.Group();
  let seed = 792;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const dummy = new T.Object3D();
  function particles(geometry, material, count) {
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.userData.noAO = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }

  const origins = garden?.userData.near ?? [];
  const crowns = origins
    .concat(model.trees ?? [], plotTrees)
    .filter((t) => dropsLeaves(t.type));
  // More individual leaves in the foreground than in the woodland behind.
  const foreground = crowns.filter((t) => t.type === "FRUIT");
  const leaves = particles(
    autumnLeaf(),
    new T.MeshStandardMaterial({
      roughness: 1,
      side: T.DoubleSide,
      vertexColors: true,
      emissive: 0x240900,
    }),
    Math.min(3200, crowns.length * 125),
  );
  const drops = [];
  const colors = [0xffbf36, 0xe86917, 0xc53613, 0xf59917];
  for (let i = 0; i < leaves.count; i++) {
    const pool = foreground.length && i % 2 ? foreground : crowns;
    const tree = pool[Math.floor(random() * pool.length)];
    const a = random() * 2 * Math.PI;
    const r = tree.r * Math.sqrt(random());
    const height = tree.base + (tree.h - tree.base) * (0.2 + 0.7 * random());
    drops.push({
      x: tree.x + Math.cos(a) * r,
      y: tree.y + Math.sin(a) * r,
      z: tree.z + 0.015 + random() * 0.018,
      a,
      height,
      release: 16.6 + random() * 3.8,
      // Small crowns get the same slow flutter as taller trees.
      flight: Math.max(3.6, height / (0.68 + random() * 0.48)),
      wind: (random() - 0.24) * 4,
      size: 0.047 + 0.049 * random(),
      color: new T.Color(colors[i % colors.length]),
    });
  }
  function drift({ season, seconds }, reduced, live = false) {
    const intensity = live ? Math.min(1, season.turn * 3) * season.leaves : 0;
    let count = 0;
    for (let i = 0; i < drops.length; i++) {
      const p = drops[i];
      let t = (seconds - p.release) / p.flight;
      if (live) {
        // Leave most of the litter in place. Stagger the other leaves so
        // that no two crowns empty together or restart at the same time.
        const phase = (p.release - 16.6) / 3.8;
        if (i % 4 === 0 && !reduced && intensity > 0) {
          const cycle = p.flight + 0.85 + 9 / (0.3 + intensity * 2);
          t = ((seconds + phase * cycle) % cycle) / p.flight;
          if (t > 1.35) continue;
        } else {
          if (phase >= season.fallen) continue;
          t = 2;
        }
      }
      if (t <= 0 || (reduced && t < 1)) continue;
      const f = Math.min(1, t);
      const swing = p.a + 4.25 * f;
      const x = p.x + p.wind * f + Math.sin(swing * 2) * 0.32;
      const y = p.y - f * 2.2 + Math.cos(swing) * 0.42;
      const z = p.z + p.height * (1 - f) * (1 + 0.02 * Math.sin(swing * 3));
      if (underCover(covers, x, y, z)) continue;
      const fade = live && t < 2 ? smoothstep(1.35, 1, t) : 1;
      const size = p.size * fade * smoothstep(0, 0.1, t) * (1 - season.snow);
      dummy.position.set(x, y, z);
      const spin = smoothstep(1, 0.88, f);
      dummy.rotation.set(
        spin * Math.sin(swing * 3),
        spin * Math.cos(swing * 2),
        swing,
      );
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      leaves.setColorAt(count, p.color);
      leaves.setMatrixAt(count++, dummy.matrix);
    }
    leaves.count = count;
    leaves.instanceMatrix.needsUpdate = true;
    if (count) leaves.instanceColor.needsUpdate = true;
  }

  // Walk and Outside use real seconds even when the calendar is paused.
  // Keep the seasonal demo deterministic when it scrubs or loops.
  group.live = (season, seconds, reduced) => {
    leaves.visible =
      drops.length > 0 &&
      season.snow < 1 &&
      (season.fallen > 0 || season.turn * season.leaves > 0);
    if (!leaves.visible) return false;
    drift({ season, seconds }, reduced, true);
    return !reduced && season.leaves > 0 && season.turn > 0;
  };

  // Weather owns the single outdoor precipitation field, including winter.
  group.update = (preview, reduced) => {
    const { seconds, season } = preview;
    leaves.visible = seconds > 16.6 && season.snow < 1;
    if (leaves.visible) drift(preview, reduced);
  };
  return group;
}

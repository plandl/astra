import * as T from "three";
import { smoothstep, underCover } from "@plandl/3d";

// Sample trajectories by movie time. Pausing, rewinding and skipping frames
// give the same leaf positions, without running a separate animation loop.
export function weather(model, garden, matrix, covers) {
  const group = new T.Group();
  let seed = 792;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const dummy = new T.Object3D();
  const point = new T.Vector3();
  function particles(geometry, material, count) {
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.userData.noAO = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }

  const origins = (garden?.userData.near ?? []).map((tree) => {
    const { x, y, z } = point.set(tree.x, tree.y, tree.z).applyMatrix4(matrix);
    return { ...tree, x, y, z };
  });
  const crowns = origins
    .concat(model.trees ?? [])
    .filter((t) => t.type !== "CONIFER" && t.type !== "PALM");
  // More individual leaves in the foreground than in the woodland behind.
  const foreground = origins.filter((t) => t.type === "FRUIT");
  const leaves = particles(
    new T.OctahedronGeometry(1).scale(1, 0.57, 0.12),
    new T.MeshStandardMaterial({ roughness: 1, emissive: 0x481300 }),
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
      flight: height / (1.5 + random() * 1.6),
      wind: (random() - 0.24) * 7,
      size: 0.074 + 0.063 * random(),
      color: new T.Color(colors[i % colors.length]),
    });
  }
  function drift({ season, seconds }, reduced) {
    let count = 0;
    for (const p of drops) {
      const t = (seconds - p.release) / p.flight;
      if (t <= 0 || (reduced && t < 1)) continue;
      const f = Math.min(1, t);
      const swing = p.a + 6 * f;
      const x = p.x + p.wind * f + Math.sin(swing * 2) * 0.47;
      const y = p.y - f * 3.6 + Math.cos(swing) * 0.63;
      const z = p.z + p.height * (1 - f) * (1 + 0.045 * Math.sin(swing * 3));
      if (underCover(covers, x, y, z)) continue;
      const size = p.size * smoothstep(0, 0.1, t) * (1 - season.snow);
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

  // Weather owns the single outdoor precipitation field, including winter.
  group.update = (preview, reduced) => {
    const { seconds, season } = preview;
    leaves.visible = seconds > 16.6 && season.snow < 1;
    if (leaves.visible) drift(preview, reduced);
  };
  return group;
}

import { planting } from "./engine/plotless.js";
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from "three";

export function landscape(viewer) {
  const plot = viewer.plan?.plot;
  const garden = viewer.demoGarden || plot ? null : planting(viewer.model);
  const group = new Group();
  const ground = viewer.model.ground / 1000;
  group.position.z = ground;
  viewer.scene.add(group);
  let seed = 203;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Collect transforms by geometry, then upload one instanced draw per shape.
  group.userData.paving = [];
  const batches = new Map(),
    dummy = new Object3D();
  function batch(geometry) {
    const items = [];
    batches.set(geometry, items);
    return (x, y, z, w, d, h, color, angle = 0, lean = 0) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, d, h);
      dummy.rotation.set(lean, 0, angle);
      dummy.updateMatrix();
      items.push([
        dummy.matrix.clone(),
        new Color(color).multiplyScalar(0.75 + rand() * 0.45),
      ]);
      return items.at(-1)[0];
    };
  }
  const pine = batch(new ConeGeometry(0.5, 1, 10).rotateX(Math.PI / 2));
  const trunk = batch(
    new CylinderGeometry(0.36, 0.5, 1, 8).rotateX(Math.PI / 2),
  );
  group.userData.near = [];
  function tree(x, y, h, nearby) {
    if (nearby ?? Math.hypot(x - 5, y - 5) < 26) {
      group.userData.near.push({
        x,
        y,
        z: ground,
        r: h * 0.29,
        h,
        base: h * 0.31,
        type: h > 6 ? "DECIDUOUS" : "CONIFER",
      });
      return;
    }
    trunk(x, y, h * 0.27, h * 0.045, h * 0.045, h * 0.54, 0x614b38);
    const color = [0x23483f, 0x315645, 0x365745, 0x45674d][
      Math.floor(rand() * 4)
    ];
    for (let j = 0; j < 8; j++) {
      const width = h * (0.49 - j * 0.046);
      pine(
        x,
        y,
        h * (0.32 + j * 0.084),
        width,
        width,
        h * 0.34,
        color,
        rand() * 6,
        rand() * 0.12 - 0.06,
      );
    }
  }
  if (plot) {
    // Keep the simple pines well behind the detailed trees and neighbours.
    // The plot itself gets no demo paths, beds or grass blades.
    const { minX, maxX, minY, maxY } = plot.bounds;
    const cx = (minX + maxX) / 2000,
      cy = (minY + maxY) / 2000;
    const radius = Math.hypot(maxX - minX, maxY - minY) / 2000;
    for (let i = 0; i < 480; i++) {
      const a = rand() * Math.PI * 2,
        r = radius + 32 + rand() * 46;
      tree(cx + r * Math.cos(a), cy + r * Math.sin(a), 3 + rand() * 8, false);
    }
    return finish(group, batches, viewer.masks.snowDepth);
  }
  const box = batch(new BoxGeometry());
  // Keep the approach separate from the snow-covered foundation beds.
  const paving = new BoxGeometry();
  paving.userData.cleared = true;
  const paver = batch(paving);
  const leaf = batch(new DodecahedronGeometry(0.5, 0));
  const blade = batch(new ConeGeometry(0.5, 1, 4).rotateX(Math.PI / 2));
  if (garden) {
    const { cx, cy, w, d, clear } = garden;
    for (const entry of viewer.elevation?.entries ?? []) {
      for (let j = 0; j < 18; j++) {
        const { x, y } = entry.point(entry.face + 0.365 + j * 0.73);
        const width = entry.width + 0.52;
        if (
          viewer.model.solids.some(
            (s) =>
              s.kind === "wall" &&
              s.bottom <= viewer.model.ground + 500 &&
              s.top > viewer.model.ground &&
              Math.min(...s.footprint.map((p) => p.x)) <
                x * 1000 +
                  Math.max(
                    350,
                    Math.abs(Math.cos(entry.angle)) * width * 500,
                  ) &&
              Math.max(...s.footprint.map((p) => p.x)) >
                x * 1000 -
                  Math.max(
                    350,
                    Math.abs(Math.cos(entry.angle)) * width * 500,
                  ) &&
              Math.min(...s.footprint.map((p) => p.y)) <
                y * 1000 +
                  Math.max(
                    350,
                    Math.abs(Math.sin(entry.angle)) * width * 500,
                  ) &&
              Math.max(...s.footprint.map((p) => p.y)) >
                y * 1000 -
                  Math.max(350, Math.abs(Math.sin(entry.angle)) * width * 500),
          )
        )
          break;
        if (viewer.plan && y < viewer.model.bounds.min.y / 1000 - 7.4) break;
        group.userData.paving.push(
          paver(x, y, 0.022, width, 0.69, 0.05, 0xbab3a1, entry.angle),
        );
      }
    }
    const radius = Math.hypot(w, d) / 2;
    for (let i = 0; i < 620; i++) {
      const angle = rand() * Math.PI * 2,
        r = radius * 2.4 + 18 + rand() * 55;
      tree(
        cx + r * Math.cos(angle),
        cy + r * Math.sin(angle),
        3 + rand() * 8,
        false,
      );
    }
    for (let i = 0; i < 74; i++) {
      const angle = i * 2.4 + rand() * 0.4;
      const x = cx + (w * 0.66 + 5 + rand() * 9) * Math.cos(angle);
      const y = cy + (d * 0.66 + 5 + rand() * 9) * Math.sin(angle);
      const h = 3 + rand() * 5;
      if (viewer.plan && y < viewer.model.bounds.min.y / 1000 - 7.4 + h * 0.29)
        continue;
      if (!clear(x, y, h * 0.29) || garden.inside(x, y)) continue;
      const gap = Math.hypot(
        Math.max(0, Math.abs(x - cx) - w / 2),
        Math.max(0, Math.abs(y - cy) - d / 2),
      );
      if (gap < h * 0.29 + 2) continue;
      // Keep the default front camera's line of sight open.
      if (y < cy && Math.abs(x - cx) < w * 0.56 + 2) continue;
      tree(x, y, h, true);
    }
  } else {
    for (let i = 0; i < 620; i++) {
      const a = rand() * Math.PI * 2,
        r = 29 + rand() * 60;
      tree(4.6 + r * Math.cos(a), 5 + r * Math.sin(a), 3 + rand() * 8);
    }
    for (let i = 0; i < 40; i++)
      tree(-7 + rand() * 24, 15 + rand() * 9, 3 + rand() * 5);
    for (let i = 0; i < 18; i++)
      tree(-4 - rand() * 6, rand() * 18 - 5, 4 + rand() * 5);
    for (let j = 0; j < 24; j++) {
      group.userData.paving.push(
        paver(4.8, -0.36 - j * 0.73, 0.022, 1.52, 0.69, 0.05, 0xbab3a1),
      );
    }
  }
  // Foundation beds with flowering perennials, low shrubs and ornamental grasses.
  for (const [x, y, w, d] of garden?.beds ?? [
    [1.8, -0.82, 3.65, 1.6],
    [7.45, -0.82, 3.7, 1.6],
    [10.05, 5, 1.5, 11],
    [-0.7, 5, 1.4, 11],
  ]) {
    box(x, y, 0.018, w, d, 0.04, 0x493725);
    for (let i = 0; i < w * d * 8; i++) {
      // Keep foliage, including its full radius, outside the side walls.
      const side = !garden && (x < 0 || x > 9.3);
      const u =
          x +
          (side ? Math.sign(x) * 0.23 : 0) +
          (rand() - 0.5) * (garden ? w - 0.48 : side ? w - 0.46 : w),
        v = y + (rand() - 0.5) * (garden ? d - 0.48 : d),
        s = 0.29 + rand() * 0.57;
      leaf(
        u,
        v,
        s * 0.32,
        s,
        s,
        s * 0.79,
        rand() < 0.5 ? 0x54672d : 0x36512c,
        rand() * 6,
      );
      if (rand() < 0.55)
        for (let k = 0; k < 14; k++) {
          const a = rand() * 6.28,
            r = rand() * s * 0.42;
          const f = u + Math.cos(a) * r,
            g = v + Math.sin(a) * r,
            h = s * (0.64 + rand() * 0.35);
          blade(f, g, h * 0.5, 0.035, 0.035, h, 0x68803c);
          leaf(
            f,
            g,
            h,
            0.049,
            0.049,
            0.13,
            i % 3 ? 0x9978c2 : 0xffebbf,
            a,
            0.2,
          );
        }
    }
  }
  for (let i = 0; i < 22000; i++) {
    const x = garden
        ? garden.cx + (rand() - 0.5) * (garden.w + 22)
        : rand() * 34 - 12,
      y = garden
        ? garden.cy + (rand() - 0.5) * (garden.d + 22)
        : rand() * 29 - 12;
    if (
      garden
        ? garden.inside(x, y) || !garden.clear(x, y)
        : (x > 0 && x < 9.3 && y > 0 && y < 10.8) ||
          (Math.abs(x - 4.8) < 0.78 && y < 0)
    )
      continue;
    if (garden && viewer.plan && y < viewer.model.bounds.min.y / 1000 - 7.4)
      continue;
    const h = 0.04 + rand() ** 3 * 0.19;
    blade(
      x,
      y,
      h * 0.38,
      0.028,
      0.026,
      h,
      rand() < 0.5 ? 0x87964c : 0x647739,
      rand() * 6,
      0.42,
    );
  }
  return finish(group, batches, viewer.masks.snowDepth);
}

function finish(group, batches, snow) {
  for (const [geometry, items] of batches) {
    const mesh = new InstancedMesh(
      geometry,
      new MeshStandardMaterial({ roughness: 1, flatShading: true }),
      items.length,
    );
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.forest =
      geometry.type === "CylinderGeometry" ||
      (geometry.type === "ConeGeometry" &&
        geometry.parameters.radialSegments === 10);
    mesh.userData.grass = mesh.userData.noAO = items.length > 15000;
    if (geometry.userData.cleared) {
      group.add(mesh);
      continue;
    }
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.coverSnow = snow;
      shader.fragmentShader =
        "uniform float coverSnow;\n" +
        shader.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
      float upFacing=inverseTransformDirection(normal,viewMatrix).z;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.94,.98),coverSnow*smoothstep(.08,.65,upFacing));`,
        );
    };
    group.add(mesh);
  }
  return group;
}

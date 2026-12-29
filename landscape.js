import { localTree, treeKind } from "./engine/tree-regions.js";
import { borderFlower } from "./engine/flowers.js";
import { borderShrub } from "./engine/shrubs.js";
import { grassTuft, seedLawn } from "./engine/groundcover.js";
import { frame } from "./engine/plot-trees.js";
import { coastField } from "./engine/beach.js";
import { planting } from "./engine/plotless.js";
import {
  BoxGeometry,
  DoubleSide,
  DodecahedronGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from "three";

export function landscape(viewer) {
  const plot = viewer.plan?.plot;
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
  const near = [],
    far = [];
  function tree(x, y, h, nearby) {
    const draw = rand();
    if (nearby) {
      near.push({
        x,
        y,
        z: ground,
        r: h * 0.29,
        h,
        base: h * 0.31,
        setting: h < 5 ? "garden" : "forest",
        draw,
      });
    } else far.push({ x, y, h, draw });
  }

  const snow = viewer.masks.snowDepth;
  // The horizon keeps the same planting positions and a handful of draws.
  // Replacing its instances must not regenerate the lawn, paths or borders.
  group.plant = (region) => {
    group.userData.near = near.map((t) => localTree(t, region));
    for (const mesh of [...group.children])
      if (mesh.userData.forest) {
        mesh.removeFromParent();
        mesh.dispose();
        mesh.material.dispose();
        mesh.geometry.dispose();
      }
    seed = 1307;
    const pine = batch(new ConeGeometry(0.5, 1, 9).rotateX(Math.PI / 2));
    const foliage = batch(new DodecahedronGeometry(0.5));
    const trunk = batch(
      new CylinderGeometry(0.33, 0.5, 1, 7).rotateX(Math.PI / 2),
    );
    for (const geometry of batches.keys()) geometry.userData.forest = true;
    for (const { x, y, h, draw } of far) {
      const type = treeKind(region, "forest", draw);
      const palm = type === "PALM",
        birch = type === "BIRCH",
        umbrella = type === "PINE";
      const ht = h * (palm ? 0.81 : umbrella ? 0.78 : 0.56);
      trunk(x, y, ht / 2, h * 0.04, h * 0.04, ht, birch ? 0xd6cec1 : 0x604732);
      if (type === "CONIFER" || type === "CYPRESS") {
        const slender = type === "CYPRESS";
        const green = slender ? 0x213f2d : draw < 0.5 ? 0x315645 : 0x3c6247;
        for (let i = 0; i < 6; i++) {
          const width = h * (slender ? 0.21 - i * 0.018 : 0.52 - i * 0.071);
          pine(
            x,
            y,
            h * (0.34 + 0.094 * i),
            width,
            width,
            h * 0.38,
            green,
            rand() * 6,
            rand() * 0.09 - 0.045,
          );
        }
      } else if (palm) {
        for (let i = 0; i < 8; i++) {
          const a = i * 2.4,
            r = h * 0.105;
          foliage(
            x + r * Math.sin(a),
            y - r * Math.cos(a),
            ht + h * 0.052,
            h * 0.09,
            h * 0.36,
            h * 0.075,
            0x547537,
            a,
            0.65 - 0.12 * i,
          );
        }
      } else {
        const color = birch
          ? 0x79964b
          : umbrella
            ? 0x466335
            : type === "EVERGREEN"
              ? 0x2e6138
              : 0x52733b;
        for (let i = 0; i < 5; i++) {
          const a = i * 2.4 + draw * 6,
            r = i === 0 ? 0 : h * (birch ? 0.09 : 0.148);
          const w = h * (birch ? 0.24 : 0.38);
          foliage(
            x + r * Math.cos(a),
            y + r * Math.sin(a),
            h * ((umbrella ? 0.85 : 0.65) + (i === 0 ? 0.08 : -0.035 * rand())),
            w,
            w,
            h * (umbrella ? 0.23 : birch ? 0.57 : 0.45),
            color,
            a,
            0.22,
          );
        }
      }
    }
    finish(group, batches, snow);
  };
  function plantedGarden() {
    finish(group, batches, snow);
    group.plant(viewer.region ?? "temperate");
    return group;
  }
  const blade = batch(grassTuft());
  if (plot) {
    // Keep the simple pines well behind the detailed trees and neighbours.
    const cliffs = plot.edges.filter((e) => e.beyond === "CLIFF").map(frame);
    const coast = coastField(plot);
    const { minX, maxX, minY, maxY } = plot.bounds;
    const cx = (minX + maxX) / 2000,
      cy = (minY + maxY) / 2000;
    const radius = Math.hypot(maxX - minX, maxY - minY) / 2000;
    for (let i = 0; i < 480; i++) {
      const a = rand() * Math.PI * 2,
        r = radius + 32 + rand() * 46;
      const x = cx + r * Math.cos(a),
        y = cy + r * Math.sin(a);
      if (
        (coast && coast(x, y) > -2) ||
        cliffs.some(
          ({ edge: { inward, start } }) =>
            (x - start.x / 1000) * inward.x + (y - start.y / 1000) * inward.y <
            0,
        )
      )
        continue;
      tree(x, y, 3 + rand() * 8, false);
    }
    seedLawn(viewer.model, rand, blade);
    return plantedGarden();
  }
  const bed = new BoxGeometry();
  bed.userData.mulch = viewer.materials?.get("soil")?.map;
  const box = batch(bed);
  // Keep the approach separate from the snow-covered foundation beds.
  const paving = new BoxGeometry();
  paving.userData.cleared = true;
  const paver = batch(paving);
  const shrub = batch(borderShrub());
  const flowers = [batch(borderFlower(false)), batch(borderFlower(true))];

  const garden = planting(viewer.model);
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
                Math.max(350, Math.abs(Math.cos(entry.angle)) * width * 500) &&
            Math.max(...s.footprint.map((p) => p.x)) >
              x * 1000 -
                Math.max(350, Math.abs(Math.cos(entry.angle)) * width * 500) &&
            Math.min(...s.footprint.map((p) => p.y)) <
              y * 1000 +
                Math.max(350, Math.abs(Math.sin(entry.angle)) * width * 500) &&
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
    // The primary entrance can be on any facade. Keep the crown out
    // of the sightline across that whole elevation, including its gable.
    const entry = viewer.model.entrances[0];
    const out = entry?.out;
    // Keep the oblique view into a recessed corner porch open as well.
    if (
      out &&
      (x - cx) * out.x + (y - cy) * out.y > 0 &&
      ((entry.x / 1000 - cx) * out.y - (entry.y / 1000 - cy) * out.x) *
        ((x - cx) * out.y - (y - cy) * out.x) >
        0 &&
      Math.abs((entry.x / 1000 - cx) * out.y - (entry.y / 1000 - cy) * out.x) >
        Math.min(w, d) * 0.18
    )
      continue;
    if (
      out &&
      (x - cx) * out.x + (y - cy) * out.y > 0 &&
      Math.abs((x - cx) * out.y - (y - cy) * out.x) <
        (Math.abs(out.y) * w + Math.abs(out.x) * d) * 0.58 + h * 0.5
    )
      continue;
    tree(x, y, h, true);
  }
  // Foundation beds with flowering perennials, low shrubs and ornamental grasses.
  for (const [x, y, w, d] of garden.beds) {
    box(x, y, 0.018, w, d, 0.04, bed.userData.mulch ? 0xffffff : 0x493725);
    for (let i = 0; i < w * d * 8; i++) {
      // Keep foliage, including its full radius, outside the side walls.
      const u = x + (rand() - 0.5) * (w - 0.48),
        v = y + (rand() - 0.5) * (d - 0.48),
        s = 0.29 + rand() * 0.57;
      shrub(
        u,
        v,
        s * 0.32,
        s,
        s,
        s * 0.79,
        rand() < 0.5 ? 0x54672d : 0x36512c,
        rand() * 6,
      );
      if (rand() < 0.85) {
        for (let k = 0; k < 8; k++) {
          const a = rand() * 2 * Math.PI,
            r = s * (0.08 + 0.23 * rand());
          const h = Math.min(0.94, s * (0.91 + rand() * 0.42) + 0.08);
          const width = Math.min(h, s * 1.09);
          flowers[i % 2](
            u + Math.cos(a) * r,
            v + Math.sin(a) * r,
            0.038,
            width,
            width,
            h,
            0xffffff,
            a,
          );
        }
      }
    }
  }
  for (let i = 0; i < 22000; i++) {
    const x = garden.cx + (rand() - 0.5) * (garden.w + 22),
      y = garden.cy + (rand() - 0.5) * (garden.d + 22);
    if (garden.inside(x, y) || !garden.clear(x, y)) continue;
    if (viewer.plan && y < viewer.model.bounds.min.y / 1000 - 7.4) continue;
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
  return plantedGarden();
}

function finish(group, batches, snow) {
  for (const [geometry, items] of batches) {
    if (!items.length) {
      geometry.dispose();
      continue;
    }
    const mesh = new InstancedMesh(
      geometry,
      new MeshStandardMaterial({
        roughness: 1,
        flatShading: true,
        map: geometry.userData.mulch ?? null,
        ...(geometry.userData.grass ||
        geometry.userData.shrub ||
        geometry.userData.flower
          ? { vertexColors: true, side: DoubleSide }
          : {}),
      }),
      items.length,
    );
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.forest = !!geometry.userData.forest;
    mesh.userData.flower = !!geometry.userData.flower;
    mesh.userData.grass = mesh.userData.noAO = !!geometry.userData.grass;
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
  batches.clear();
}

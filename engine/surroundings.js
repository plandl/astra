import { streets, surface, frontage } from "./neighbourhood/street.js";
import * as T from "three";
import { grove } from "./trees.js";
import { plotTrees } from "./plot-trees.js";

// Work in each edge's tangent / outward frame, independent of winding.
export function surroundings(plan, style, model) {
  const group = new T.Group(),
    screens = [];
  for (const road of streets(frontage(plan, model))) group.add(surface(road));
  const modern = style === "Modern",
    country = style === "Country";
  for (const { edge, l, dx, dy, at, houses, trees, garden } of plotTrees(
    plan,
    model,
  )) {
    const { start, inward, beyond } = edge;
    const angle = Math.atan2(dy, dx);
    const roofs = [],
      panes = [];
    const entries = [],
      obj = new T.Object3D();
    function box(u, d, z, w, b, h, color, pitch = 0) {
      const { x, y } = at(u, d);
      obj.position.set(x, y, z);
      obj.rotation.set(pitch, 0, angle, "ZYX");
      obj.scale.set(w, b, h);
      obj.updateMatrix();
      entries.push([obj.matrix.clone(), new T.Color(color)]);
    }
    // Only foliage can be cut away for a low orbit. Houses and their
    // gables stay in the scene on both sides of the plot boundary.
    const foliage = new T.Group();
    const outside = grove(trees, style, "plot");
    const inside = grove(garden, style, "plot");
    foliage.add(outside, inside);
    group.add(foliage);
    screens.push({ foliage, outside, inside, start, inward });
    if (beyond === "FIELD") {
      for (let i = 0; i < 18; i++)
        box(
          l / 2,
          0.3 + i * 0.53,
          -0.097,
          l,
          0.44,
          0.24,
          [0xb8ae5b, 0xafa551, 0xd2be67][i % 3],
        );
    } else if (beyond === "NEIGHBOUR") {
      // The lawn is the extended PlanDL slab. Drawing a second lawn
      // here at the same elevation caused flickering along the fence.
      for (const a of houses) {
        const d = 8;
        box(a, d, 1.43, 7, 5.4, 3.34, country ? 0xb48263 : 0xe2d9be);
        const roofStart = entries.length;
        if (modern) box(a, d, 3.2, 7.45, 5.9, 0.24, 0x455050);
        else {
          // Fill the gable up to the pitched roof, including the two ends.
          const section = new T.Shape();
          section.moveTo(-2.7, 3.075);
          section.lineTo(2.7, 3.075);
          section.lineTo(0, 4.43);
          section.closePath();
          const attic = new T.Mesh(
            new T.ExtrudeGeometry(section, {
              depth: 6.99,
              bevelEnabled: false,
            }),
            new T.MeshStandardMaterial({
              color: country ? 0xb48263 : 0xe2d9be,
            }),
          );
          const corner = at(a - 3.495, d);
          attic.position.set(corner.x, corner.y, 0);
          attic.quaternion.setFromRotationMatrix(
            new T.Matrix4().makeBasis(
              new T.Vector3(-dy, dx, 0),
              new T.Vector3(0, 0, 1),
              new T.Vector3(dx, dy, 0),
            ),
          );
          group.add(attic);
          for (const side of [-1, 1])
            box(
              a,
              d + side * 1.48,
              3.75,
              7.6,
              3.36,
              0.17,
              country ? 0x944f34 : 0x315054,
              side * Math.sign(dx * inward.y - dy * inward.x) * 0.46,
            );
        }
        for (let i = roofStart; i < entries.length; i++) roofs.push(i);
        for (const u of [-2.25, 0, 2.25]) {
          box(a + u, d - 2.72, 1.54, 1.48, 0.1, 1.66, 0xfff6de);
          panes.push(entries.length);
          box(a + u, d - 2.79, 1.54, 1.29, 0.06, 1.46, 0x466068);
          box(a + u, d - 2.84, 1.54, 0.05, 0.04, 1.46, 0xe6d5be);
        }
      }
    }
    if (entries.length) {
      const mesh = new T.InstancedMesh(
        new T.BoxGeometry(),
        new T.MeshStandardMaterial({ roughness: 0.94 }),
        entries.length,
      );
      entries.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      if (roofs.length) {
        const snow = new T.Color(0xe8eced),
          warm = new T.Color(0xffd590);
        mesh.season = (season) => {
          for (const i of roofs)
            mesh.setColorAt(i, entries[i][1].clone().lerp(snow, season.snow));
          mesh.instanceColor.needsUpdate = true;
        };
        mesh.evening = (dusk) => {
          for (const i of panes)
            if (i % 4)
              mesh.setColorAt(i, entries[i][1].clone().lerp(warm, dusk));
          mesh.instanceColor.needsUpdate = true;
        };
      }
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  group.update = (p, exterior, shadows) => {
    for (const { foliage, outside, inside, start, inward } of screens) {
      const front =
        (p.x - start.x / 1000) * inward.x + (p.y - start.y / 1000) * inward.y;
      // Keep the side gardens in steep overviews. Open the foreground
      // when orbiting low over the boundary, and keep cutaways literal.
      foliage.visible =
        front >= -1 || p.z < 3 || (exterior && p.z > -front * 2);
      inside.visible = exterior;
      for (const mesh of outside.children)
        mesh.castShadow = exterior && shadows;
      for (const mesh of inside.children) mesh.castShadow = exterior && shadows;
    }
  };
  return group;
}
export function disposeScenery(group) {
  group?.removeFromParent();
  group?.traverse((o) => {
    if (o.isMesh) {
      o.dispose?.();
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}

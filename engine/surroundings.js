import * as T from "three";
import { grove } from "./trees.js";

// Work in each edge's tangent / outward frame, independent of winding.
export function surroundings(plot, style) {
  const group = new T.Group(),
    screens = [];
  const modern = style === "Modern",
    country = style === "Country";
  for (const edge of plot?.edges ?? []) {
    const { start, end, length, inward, beyond } = edge;
    const l = length / 1000,
      dx = (end.x - start.x) / length,
      dy = (end.y - start.y) / length;
    const angle = Math.atan2(dy, dx);
    const at = (u, d) => ({
      x: start.x / 1000 + dx * u - inward.x * d,
      y: start.y / 1000 + dy * u - inward.y * d,
    });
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
    const tall = new T.Group();
    group.add(tall);
    screens.push({ tall, start, inward });
    if (beyond === "ROAD") {
      box(l / 2, 3, -0.139, l, 6, 0.25, 0x51565a);
      for (let i = 1.5; i < l - 1; i += 4)
        box(i, 3, -0.011, 2, 0.09, 0.005, 0xeae6cc);
      for (const d of [0.29, 5.71])
        box(l / 2, d, -0.01, l, 0.068, 0.006, 0xeee9dc);
      box(l / 2, 6.1, -0.109, l, 0.2, 0.33, 0xc9c4b9);
    } else if (beyond === "FOOTPATH") {
      const n = Math.ceil(l / 0.76);
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < n; i++)
          box(
            (l * (i + 0.5)) / n,
            0.375 + 0.75 * j,
            -0.013,
            l / n - 0.013,
            0.74,
            0.025,
            (i + j) % 3 ? 0xc9c5ba : 0xbebcb2,
          );
    } else if (beyond === "FIELD") {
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
    } else if (beyond === "FOREST") {
      const trees = [];

      for (let j = 0; j < 3; j++)
        for (let i = 0; i < Math.floor(l / 3); i++) {
          const f = Math.sin(33 * i + 78 * j);
          const h = 6 + j * 2 + 2 * f;
          trees.push({
            ...at(
              ((i + 0.5) * l) / Math.floor(l / 3) + 0.35 * f,
              2.3 + 3.1 * j + 0.44 * f,
            ),
            z: -0.02,
            h,
            base: h * 0.25,
            r: 1.6 + 0.4 * f,
            type: (i + j) % 3 ? "CONIFER" : "DECIDUOUS",
          });
        }
      tall.add(grove(trees, style, true));
    } else if (beyond === "NEIGHBOUR") {
      // The lawn is the extended PlanDL slab. Drawing a second lawn
      // here at the same elevation caused flickering along the fence.
      for (let i = 0; i < Math.floor(l / 10); i++) {
        const a = ((i + 0.5) * l) / Math.floor(l / 10),
          d = 8;
        box(a, d, 1.43, 7, 5.4, 3.34, country ? 0xb48263 : 0xe2d9be);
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
          tall.add(attic);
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
        for (const u of [-2.25, 0, 2.25]) {
          box(a + u, d - 2.72, 1.54, 1.48, 0.1, 1.66, 0xfff6de);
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
      mesh.receiveShadow = true;
      (beyond === "NEIGHBOUR" ? tall : group).add(mesh);
    }
  }
  group.update = (p) => {
    for (const { tall, start, inward } of screens) {
      const front =
        (p.x - start.x / 1000) * inward.x + (p.y - start.y / 1000) * inward.y;
      tall.visible = front >= -1 || p.z < 3;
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

import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// In the sample's local coordinates, with the surface of the felt at z = 0.
// Seeded instancing keeps the little pieces of flock in place across redraws.
export function miniatureGarden() {
  const garden = new T.Group();
  const pose = new T.Object3D();
  let seed = 311;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const batches = [];
  function batch(name, geometry, finish) {
    const items = [];
    batches.push({ name, geometry, items, finish });
    return (x, y, z, w, d, h, color, tilt = 0, yaw = rand() * 6.28) => {
      pose.position.set(x, y, z);
      pose.rotation.set(0, tilt, yaw, "ZYX");
      pose.scale.set(w, d, h);
      pose.updateMatrix();
      items.push([
        pose.matrix.clone(),
        new T.Color(color).multiplyScalar(0.8 + rand() * 0.4),
      ]);
    };
  }
  const wood = batch(
    "wood",
    new T.CylinderGeometry(0.31, 0.5, 1, 7).rotateX(Math.PI / 2),
  );
  const stone = batch("stone", new T.IcosahedronGeometry(0.5, 0));
  const crown = batch("crown", new T.IcosahedronGeometry(0.5, 1));
  const leaf = batch("leaf", new T.IcosahedronGeometry(0.5, 0));
  const bloom = batch("bloom", new T.DodecahedronGeometry(0.5));
  const tuft = batch(
    "tuft",
    new T.ConeGeometry(0.5, 1, 4).rotateX(Math.PI / 2),
  );
  const slab = batch("slab", new RoundedBoxGeometry(1.58, 0.62, 0.12, 2, 0.03));
  const bulb = batch("bulb", new T.SphereGeometry(0.5, 10, 8), {
    emissive: 0xffbf63,
  });

  // Build each moss cushion from overlapping rounded forms. A scattering of
  // lighter tips breaks up the silhouette and gives the canopy a fibrous edge.
  function cushion(x, y, z, w, h, color) {
    crown(x, y, z, w, w, h, color);
    for (let j = 0; j < 64; j++) {
      const a = j * 2.4,
        t = rand() * 2 - 1;
      const r = Math.sqrt(1 - t * t) * w * 0.5;
      const s = 0.066 + rand() * 0.235;
      leaf(
        x + r * Math.cos(a),
        y + r * Math.sin(a),
        z + h * t * 0.49,
        w * s,
        w * s,
        h * s,
        new T.Color(color).multiplyScalar(1.1 + t * 0.32),
        t,
      );
    }
  }
  function tree(x, y, h, r, color) {
    const bark = 0x69503a;
    wood(x, y, h * 0.39, h * 0.043, h * 0.043, h * 0.78, bark);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4,
        t = i / 17;
      const reach = r * (0.43 + 0.31 * rand()) * Math.sqrt(1 - t);
      const u = reach * Math.cos(a),
        v = reach * Math.sin(a);
      const z = h * (0.49 + t * 0.4 + rand() * 0.04);
      const rise = h * (0.18 + rand() * 0.09);
      wood(
        x + u / 2,
        y + v / 2,
        z - rise / 2,
        h * 0.019,
        h * 0.019,
        Math.hypot(reach, rise),
        bark,
        Math.atan2(reach, rise),
        a,
      );
      const w = r * (0.59 + 0.38 * rand());
      cushion(
        x + u,
        y + v,
        z,
        w,
        w * 0.94,
        new T.Color(color).multiplyScalar(0.59 + 0.59 * t),
      );
    }
  }
  tree(-1.85, 1.08, 5.75, 1.62, 0x829642);
  tree(-2.4, -1.93, 2.75, 0.85, 0x506d32);
  tree(-2.45, 5, 3.6, 1.01, 0x405f32);
  tree(-1.34, 10.7, 6.7, 1.95, 0x597533);
  tree(2.1, 12.39, 4.5, 1.25, 0xa6ad4b);
  tree(10.85, 11.6, 6.1, 1.66, 0x71953e);
  tree(11.53, 8.43, 4.5, 1.12, 0x3b6739);
  tree(11.86, 5.13, 2.65, 0.82, 0x9ead4c);
  tree(11.23, -1.42, 2.64, 0.96, 0xbd5930);

  // Curved ribbons of box, lavender, ivory and coral blooms. The break
  // between them leaves the porch and its stepping stones clear.
  function bed(x, y, r, index) {
    stone(x, y, 0.027, r * 2.36, r * 1.78, 0.14, 0x655038);
    const color = [0x3f6437, 0x7e963f, 0x597d3e, 0x859844][index % 4];
    const flowers = [0xffd79e, 0xb29adf, 0xe98155, 0xfff2d4][
      Math.floor(index / 3) % 4
    ];
    cushion(x, y, r * 0.51, r * 1.61, r * 1.4, color);
    for (let j = 0; j < 15; j++) {
      const a = j * 2.4;
      const u = x + Math.cos(a) * r * 0.82;
      const v = y + Math.sin(a) * r * 0.82;
      const h = r * (0.28 + 0.73 * rand());
      tuft(u, v, h / 2, 0.08, 0.05, h, color, 0.27, a);
      if (index % 5 > 1) {
        const w = 0.05 + 0.1 * rand();
        bloom(
          u + 0.13 * h * Math.cos(a),
          v + 0.13 * h * Math.sin(a),
          h,
          w,
          w,
          w * 1.53,
          flowers,
        );
      }
      if (j % 2 === 0) stone(u, v, 0.04, 0.19, 0.13, 0.1, 0xb4a087);
    }
  }
  for (let i = 0; i < 60; i++) {
    const side = i % 2 ? -1 : 1;
    const y = -0.8 + Math.floor(i / 2) * 0.44;
    const x = 4.65 + side * (5.6 + 0.65 * rand() + 0.22 * Math.sin(y * 1.32));
    bed(x, y, 0.27 + rand() * 0.46, i);
  }
  for (let i = 0; i < 27; i++) {
    const x = -2.5 + 0.55 * i;
    bed(x, 11.88 + 0.51 * rand(), 0.3 + rand() * 0.44, i);
    if (Math.abs(x - 4.8) < 1.3) continue;
    bed(x, -0.73 - rand() * 0.38, 0.35 + rand() * 0.36, i);
    if (i % 3)
      bed(x, -1.69 - 0.55 * Math.sin(i * 0.8), 0.23 + rand() * 0.29, i + 3);
  }
  for (let i = 0; i < 6; i++) {
    slab(4.8, -0.36 - 0.677 * i, 0.041, 1, 1, 1, 0xe4d6b9, 0, 0);
    if (i % 2 === 0) continue;
    for (const x of [3.76, 5.84]) {
      const y = -0.32 - 0.67 * i;
      wood(x, y, 0.21, 0.105, 0.105, 0.42, 0x4a4231);
      bulb(x, y, 0.47, 0.18, 0.18, 0.18, 0xffedc4);
    }
  }
  // Tumbled gravel beside the long flower beds and at the two front corners.
  for (let i = 0; i < 520; i++) {
    const y = -3.48 + rand() * 16.6;
    const x = 4.65 + (i % 2 ? -1 : 1) * (6.75 + rand() * 1.12);
    const w = 0.07 + rand() ** 3 * 0.46;
    stone(x, y, w * 0.17, w, w * 0.7, w * 0.61, i % 2 ? 0xae9b79 : 0xd6be91);
    if (i % 9 === 0) {
      const h = 0.23 + rand() * 0.29;
      for (let j = 0; j < 9; j++)
        tuft(x, y, h * 0.4, 0.09, 0.08, h, 0x9ba044, 0.2 + rand());
    }
  }
  for (let i = 0; i < 5500; i++) {
    const x = rand() * 16.2 - 3.45,
      y = rand() * 17.7 - 3.95;
    if (x > 0 && x < 9.3 && y > 0 && y < 10.8) continue;
    if (Math.abs(x - 4.8) < 0.85 && y < 0) continue;
    const h = 0.06 + 0.12 * rand();
    tuft(
      x,
      y,
      h * 0.38,
      0.042,
      0.025,
      h,
      rand() < 0.5 ? 0xa6ac52 : 0x607433,
      0.35,
    );
  }
  for (const { name, geometry, items, finish } of batches) {
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({ roughness: 1, ...finish }),
      items.length,
    );
    mesh.name = name;
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.receiveShadow = true;
    mesh.userData.noAO = name === "tuft";
    garden.add(mesh);
  }
  garden.update = (season, dusk, study) => {
    for (const mesh of garden.children) {
      mesh.castShadow = !study && !mesh.userData.noAO && mesh.name !== "leaf";
      const name = mesh.name;
      if (name === "bulb") mesh.material.emissiveIntensity = dusk * 3.5;
      if (name === "bloom") mesh.visible = season.bloom > 0.25;
      if (name === "tuft") mesh.visible = season.snow < 0.4;
      if (name === "leaf" || name === "crown") {
        mesh.visible = season.leaves > 0.12;
        mesh.material.color
          .set(0xffffff)
          .lerp(new T.Color(0xff8832), season.turn);
      }
    }
  };
  return garden;
}

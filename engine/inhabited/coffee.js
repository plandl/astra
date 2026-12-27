import * as T from "three";
import { steam, surface } from "./effects.js";

// Glazed stoneware. The lip rolls back into the cup and the coffee sits
// inside that profile. Lengths here are millimetres.
export function coffee(glaze, porcelain) {
  const group = new T.Group();
  group.scale.setScalar(0.001);
  function add(geometry, material) {
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  }
  function turn(material, profile) {
    const points = profile.map(([r, h]) => new T.Vector2(r, h));
    const shape = new T.LatheGeometry(points, 64).rotateX(Math.PI / 2);
    add(shape, material);
  }
  turn(porcelain, [
    [0, 0],
    [37, 0],
    [55, 3],
    [77, 13],
    [82, 14],
    [82, 16],
    [81, 17],
    [75, 16],
    [54, 8],
    [39, 6],
    [0, 6],
  ]);
  turn(glaze, [
    [0, 6],
    [29, 6],
    [29, 9],
    [34, 11],
    [42, 22],
    [47, 36],
    [50, 59],
    [51, 80],
    [50, 83],
    [48, 83],
    [47, 80],
    [46, 56],
    [38, 30],
    [0, 28],
  ]);
  turn(porcelain, [
    [51, 78],
    [51.2, 81],
    [50, 83.5],
    [48, 83.5],
    [46.8, 82],
    [46.7, 72],
  ]);
  const handle = new T.CatmullRomCurve3(
    [
      [48, 0, 70],
      [67, 0, 71],
      [76, 0, 59],
      [72, 0, 43],
      [59, 0, 32],
      [44, 0, 29],
    ].map((p) => new T.Vector3(...p)),
  );
  add(new T.TubeGeometry(handle, 32, 5, 12, false), glaze);
  const brew = new T.MeshStandardMaterial({
    color: "#814321",
    roughness: 0.48,
  });
  turn(brew, [
    [47, 75],
    [44, 74],
    [0, 74],
  ]);
  // A rosetta poured in milk foam, outlined by a ring of crema.
  const foam = new T.MeshStandardMaterial({
    color: "#ffddaa",
    roughness: 0.55,
  });
  add(new T.RingGeometry(42, 46, 72), foam).position.z = 74.8;
  const heart = new T.Shape();
  heart.moveTo(0, 17);
  heart.bezierCurveTo(-19, 31, -5, 37, 0, 28);
  heart.bezierCurveTo(5, 37, 19, 31, 0, 17);
  const leaves = [heart];
  for (let i = 0; i < 6; i++) {
    const y = -31 + i * 8,
      w = 35 - 0.023 * (y + 7) ** 2;
    for (const side of [-1, 1]) {
      const x = w * side;
      const leaf = new T.Shape();
      leaf.moveTo(0, y);
      leaf.quadraticCurveTo(x * 0.85, y + 1, x, y + 18);
      leaf.quadraticCurveTo(x * 0.65, y + 7, 0, y + 5);
      leaf.closePath();
      leaves.push(leaf);
    }
  }
  add(new T.ShapeGeometry(leaves), foam).position.z = 74.3;
  add(new T.PlaneGeometry(1.8, 53), foam).position.set(0, -6, 74.45);
  const vapor = surface(160, 204, steam);
  vapor.position.z = 176;
  group.add(vapor);
  return {
    mesh: group,
    update(t) {
      vapor.material.uniforms.seconds.value = t;
    },
  };
}

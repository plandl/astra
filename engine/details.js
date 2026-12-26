import {
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  Vector3,
  Quaternion,
} from "three";

// Projecting rain caps, reveals and sills for the example's perimeter openings.
// Keep them in the frame material so a finish change reaches the whole assembly.
export function reveals(model, material) {
  const transforms = [];
  for (const s of model.solids) {
    if (s.kind !== "window" || s.footprint.length !== 4) continue;
    const [a, b, c] = s.footprint;
    const x = (a.x + c.x) / 2000,
      y = (a.y + c.y) / 2000;
    const vertical = a.x === b.x;
    const width = Math.hypot(a.x - b.x, a.y - b.y) / 1000;
    const normal = vertical ? Math.sign(x - 4.65) : Math.sign(y - 5.4);
    const z = s.bottom / 1000,
      h = (s.top - s.bottom) / 1000;
    function bar(u, v, w, d, height) {
      const p = new Vector3(
        x + (vertical ? normal * 0.22 : u),
        y + (vertical ? u : normal * 0.22),
        z + v,
      );
      const size = new Vector3(vertical ? d : w, vertical ? w : d, height);
      transforms.push(new Matrix4().compose(p, new Quaternion(), size));
    }
    for (const sign of [-1, 1])
      bar(sign * (width / 2 + 0.033), h / 2, 0.066, 0.165, h);
    bar(0, h + 0.045, width + 0.19, 0.18, 0.09);
    bar(0, -0.035, width + 0.23, 0.28, 0.07);
  }
  const detail = new InstancedMesh(
    new BoxGeometry(),
    material,
    transforms.length,
  );
  transforms.forEach((m, i) => detail.setMatrixAt(i, m));
  detail.castShadow = detail.receiveShadow = true;
  return detail;
}

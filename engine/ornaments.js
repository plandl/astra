import {
  BoxGeometry,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from "three";
import { designs } from "./styles.js";

// Exterior joinery is independent of the glass, handles and collision model.
export function ornaments(windows, name, elevation) {
  const out = new Group(),
    batches = new Map(),
    pose = new Object3D();
  const { metal, accent } = designs[name];
  const deco = name === "Art Deco",
    country = name === "Country";
  function box(color, x, y, z, w, d, h, angle = 0) {
    pose.position.set(x, y, z);
    pose.scale.set(w, d, h);
    pose.rotation.set(0, 0, angle);
    pose.updateMatrix();
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color).push(pose.matrix.clone());
  }
  for (const {
    point,
    angle,
    width,
    h,
    z,
    face,
    glass,
    gap,
    combined,
  } of windows) {
    if (combined) continue;
    function trim(color, u, lift, w, height, depth = 0.07, v = 0.265) {
      const offset = v < 0.1 ? glass + v : face + v - 0.2;
      const { x, y } = point(u, offset);
      box(color, x, y, z + lift, w, depth, height, angle);
    }
    if (country) {
      trim(metal, 0, h / 2, 0.044, h, 0.04, 0.066);
      for (const height of [h / 3, (h * 2) / 3])
        trim(metal, 0, height, width, 0.04, 0.04, 0.067);
      if (h > 1.6 || gap < 0.52) continue;
      const sw = Math.min(0.38, width * 0.32, gap / 2 - 0.12);
      for (const sign of [-1, 1]) {
        const center = sign * (width / 2 + sw / 2 + 0.1);
        trim(accent, center, h / 2, sw, h + 0.09, 0.06, 0.235);
        for (let n = 0; n < 12; n++)
          trim(
            "#4c6855",
            center,
            0.06 + (n * (h - 0.08)) / 12,
            sw - 0.06,
            0.048,
            0.028,
            0.273,
          );
        for (const v of [0.1, h - 0.1])
          trim("#252f29", center, v, sw * 0.72, 0.026, 0.025, 0.296);
      }
    } else if (deco) {
      for (const sign of [-1, 1]) {
        trim(metal, sign * width * 0.3, h / 2, 0.032, h, 0.042, 0.065);
        trim(
          metal,
          sign * (width / 2 + 0.065),
          h / 2,
          0.027,
          h + 0.12,
          0.045,
          0.312,
        );
      }
      trim(metal, 0, h * 0.77, width, 0.035, 0.044, 0.07);
      for (let step = 0; step < 3; step++)
        trim(
          step === 1 ? metal : accent,
          0,
          h + 0.12 + step * 0.06,
          width + 0.6 - step * 0.18,
          0.061,
          0.12,
          0.27,
        );
    } else {
      trim(metal, 0, h + 0.082, width + 0.33, 0.048, 0.38, 0.34);
    }
  }
  if (elevation) {
    if (deco)
      for (const b of elevation.bands) {
        box(accent, b.x, b.y, b.z, b.length, 0.075, 0.16, b.angle);
        for (const s of [-1, 1])
          box(metal, b.x, b.y, b.z + s * 0.095, b.length, 0.09, 0.03, b.angle);
      }
    for (const { point, angle, width, face, head } of elevation.entries) {
      const depth = country ? 0.55 : deco ? 0.65 : 0.86;
      const { x, y } = point(face + depth / 2 - 0.018);
      for (let i = 0; i < (deco ? 3 : 1); i++) {
        box(
          deco && i !== 1 ? accent : metal,
          x,
          y,
          head + 0.19 + i * 0.1,
          width + (country ? 0.55 : deco ? 1.18 : 0.82) - i * 0.18,
          depth,
          deco ? 0.1 : 0.085,
          angle,
        );
      }
    }
  }
  for (const [color, matrices] of batches) {
    const brass = deco && color === metal;
    const mesh = new InstancedMesh(
      new BoxGeometry(),
      new MeshStandardMaterial({
        color,
        metalness: brass ? 0.54 : 0.07,
        roughness: brass ? 0.26 : 0.64,
      }),
      matrices.length,
    );
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

import * as T from "three";

// In this frame +X follows the kerb, +Y points into the property. Centring
// at the edge midpoint keeps the two lanes consistent even after mirroring.
export function streets(plot) {
  const edges = plot?.edges ?? [];
  const paths = edges.filter((e) => ["ROAD", "FOOTPATH"].includes(e.beyond));
  return paths.map(({ start, end, inward, length, beyond, index, z = 0 }) => {
    const angle = Math.atan2(-inward.x, inward.y);
    const frame = new T.Matrix4().makeRotationZ(angle);
    frame.setPosition((start.x + end.x) / 2000, (start.y + end.y) / 2000, z);
    const inverse = frame.clone().invert();
    const local = (p) =>
      new T.Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(inverse);
    const road = beyond === "ROAD";
    const half = length / 2000;
    // Continue the scene past the lot so people enter from out of shot.
    // Stop at adjoining streets and never extend back across a concave lot.
    const clear = edges.every((e) => local(e.start).y >= -0.001);
    function extent(sign) {
      const corner = paths.some(
        (e) =>
          e.index !== index &&
          [e.start, e.end].some((p) => {
            const v = local(p);
            return Math.abs(v.x - sign * half) < 0.001 && Math.abs(v.y) < 0.001;
          }),
      );
      return half + (clear && !corner ? (road ? 28 : 15) : 0);
    }
    const gates = (plot.gates ?? [])
      .filter((g) => g.edge === index)
      .map((g) => [local(g.start).x, local(g.end).x].sort((a, b) => a - b));
    return {
      index,
      road,
      half,
      frame,
      gates,
      left: -extent(-1),
      right: extent(1),
    };
  });
}

export const pavement = 2.5;
export const grade = 0.045;
export const asphalt = -0.014;

// A repeatable path in metres, with a short break between journeys.
// Tuck inactive actors below the ground so they cast no stray shadows.
export function passage(actor, left, right, direction, initial, gap) {
  const start = direction > 0 ? left : right;
  const distance = right - left;
  const cycle = distance + gap;
  const z = actor.position.z;
  const phase = (initial - start) * direction;
  return (travel) => {
    const u = T.MathUtils.euclideanModulo(travel + phase, cycle);
    const edge = Math.min(u, distance - u);
    actor.presence = T.MathUtils.smoothstep(edge, 0, Math.min(3, distance / 4));
    actor.position.x = start + direction * Math.min(u, distance);
    actor.position.z = edge <= 0 ? -8 : z;
  };
}

// Use one static batch per frontage. Driveway crossovers get a flush kerb.
export function surface({ road, left, right, gates, frame, half }) {
  const items = [],
    part = new T.Object3D();
  // A plain continuation takes the vanishing point beyond the busy part
  // of the street. At a corner, the surface stops with its route.
  const start = road && left < -half ? left - 125 : left;
  const end = road && right > half ? right + 125 : right;
  const length = end - start,
    mid = (start + end) / 2;
  function slab(x, d, top, w, b, h, color) {
    part.position.set(x, -d, top - h / 2);
    part.scale.set(w, b, h);
    part.updateMatrix();
    items.push([part.matrix.clone(), new T.Color(color)]);
  }
  const width = road ? pavement : 3;
  const n = Math.ceil((right - left) / 1.15),
    step = (right - left) / n;
  slab(mid, width / 2, grade - 0.012, length, width, 0.31, 0x968f84);
  for (let i = 0; i < n; i++) {
    const x = left + (i + 0.5) * step;
    const drive = gates.some(([a, b]) => x + step / 2 > a && x - step / 2 < b);
    for (let row = 0; row < 2; row++) {
      const b = (width - 0.18) / 2;
      slab(
        x,
        b * (row + 0.5),
        grade,
        step - 0.012,
        b - 0.012,
        0.025,
        drive ? 0xafa99f : [0xc9c5ba, 0xc4bfb5, 0xcec9bd][(i + row) % 3],
      );
    }
    slab(
      x,
      width - 0.09,
      drive ? grade : grade + 0.022,
      step - 0.01,
      0.17,
      0.12,
      0xdad6ca,
    );
  }
  if (road) {
    slab(mid, width + 3, asphalt, length, 6, 0.25, 0x51565a);
    for (let x = start + 1.6; x < end - 1; x += 4)
      slab(x, width + 3, asphalt + 0.004, 1.85, 0.085, 0.006, 0xeae6cc);
    for (const d of [0.26, 5.74])
      slab(mid, width + d, asphalt + 0.004, length, 0.062, 0.006, 0xe4ded2);
    slab(mid, width + 6.1, grade + 0.022, length, 0.2, 0.34, 0xc9c4b9);
    slab(mid, width + 7.05, grade, length, 1.7, 0.32, 0xbcb8ad);
  }
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.95 }),
    items.length,
  );
  items.forEach(([matrix, color], i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.applyMatrix4(frame);
  mesh.receiveShadow = true;
  return mesh;
}

// Camera presets use the same local axes as the actors. Convert back to the
// viewer's millimetres here so the UI doesn't need to know about Three.js.
export function streetCamera(street, view) {
  const point = (x, y, z) => {
    const v = new T.Vector3(x, y, z)
      .applyMatrix4(street.frame)
      .multiplyScalar(1000);
    return { x: v.x, y: v.y, z: v.z };
  };
  if (view === "fence" && street.perch) {
    const { x, z } = street.perch;
    const side = x > 0 ? 1 : -1;
    return {
      position: point(x + side * 2.65, -1.52, z + 0.94),
      target: point(x - side * 0.25, -0.17, z + 0.3),
      fov: 48,
    };
  }
  if (view === "pavement")
    return {
      position: point(5.5, street.road ? -2.68 : -2.95, 1.46),
      target: point(0, -0.56, 1.07),
      fov: 54,
    };
  return {
    position: point(-6.2, -16.8, 5.45),
    target: point(0, 0, 2.29),
    fov: 56,
  };
}

// A standalone house gets an illustrative street beyond its approach.
// Keep it outside the compiler model and leave authored plot edges untouched.
export function frontage(plan, model) {
  if (plan.plot || plan.plans?.length || !model?.entrances.length)
    return plan.plot;
  const { min, max } = model.bounds;
  const y = min.y - 7400;
  return {
    edges: [
      {
        start: { x: min.x - 4000, y },
        end: { x: max.x + 4000, y },
        inward: { x: 0, y: 1 },
        index: 1,
        beyond: "ROAD",
        length: max.x - min.x + 8000,
        z: model.ground / 1000 + 0.016,
      },
    ],
  };
}

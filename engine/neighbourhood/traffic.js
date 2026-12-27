import * as T from "three";
import { pavement, asphalt, passage } from "./street.js";

const rubber = 0x1c2025,
  trim = 0x303740,
  alloy = 0xb9bfc5;

// Cross sections from boot to bonnet, with rounded shoulders and a narrower
// top. The estate and the smaller saloon share a wheelbase.
function shell(sections) {
  const faces = [];
  let previous;
  for (const [x, base, top, w, crown] of sections) {
    const ring = [
      [x, -w + 0.06, base],
      [x, w - 0.06, base],
      [x, w, base + 0.065],
      [x, crown + 0.035, top - 0.045],
      [x, crown, top],
      [x, -crown, top],
      [x, -crown - 0.035, top - 0.045],
      [x, -w, base + 0.065],
    ];
    if (previous) {
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        faces.push(
          ...previous[i],
          ...previous[j],
          ...ring[j],
          ...previous[i],
          ...ring[j],
          ...ring[i],
        );
      }
    } else {
      for (let i = 1; i < ring.length - 1; i++)
        faces.push(...ring[0], ...ring[i + 1], ...ring[i]);
    }
    previous = ring;
  }
  for (let i = 1; i < previous.length - 1; i++)
    faces.push(...previous[0], ...previous[i], ...previous[i + 1]);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(faces, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function traffic(rig, shadow, beam, street, direction) {
  const { root, joint, box, oval, bone, shape } = rig;
  const estate = direction < 0,
    paint = estate ? 0x427389 : 0xc24c32;
  const car = joint(root, 0, -pavement - (estate ? 1.55 : 4.45), asphalt);
  car.rotation.z = estate ? Math.PI : 0;
  const body = joint(car);
  const coat = () =>
    new T.MeshStandardMaterial({ metalness: 0.32, roughness: 0.32 });
  const boot = estate ? -2.28 : -2.08;
  shape(
    shell([
      [boot, 0.35, 0.89, 0.77, 0.74],
      [boot + 0.16, 0.24, 0.98, 0.89, 0.83],
      [1.44, 0.24, 0.92, 0.89, 0.83],
      [1.98, 0.26, 0.83, 0.86, 0.79],
      [2.16, 0.34, 0.73, 0.75, 0.71],
    ]),
    coat(),
  )(body, paint, 0, 0, 0, 1, 1, 1);
  const rear = estate ? -2.11 : -1.77,
    back = estate ? -1.88 : -1.04;
  const height = estate ? 1.59 : 1.47;
  shape(
    shell([
      [rear, 0.925, 1.03, 0.82, 0.78],
      [back, 0.92, height, 0.83, 0.67],
      [0.52, 0.91, height - 0.025, 0.83, 0.67],
      [1.38, 0.9, 1.01, 0.8, 0.76],
    ]),
    new T.MeshStandardMaterial({ metalness: 0.42, roughness: 0.16 }),
  )(body, 0x243846, 0, 0, 0, 1, 1, 1);
  box(
    body,
    paint,
    (back + 0.52) / 2,
    0,
    height - 0.012,
    0.59 - back,
    1.37,
    0.068,
  ).rotation.y = 0.014;
  shadow(car, 0x000000, 0, 0, 0.009, 6.6, 3.3, 1);
  const tyre = shape(new T.CylinderGeometry(0.5, 0.5, 1, 24));
  const wheels = [];
  const lights = new T.MeshStandardMaterial({ emissive: 0xfff2ce });
  const red = new T.MeshStandardMaterial({ emissive: 0xff1405 });
  const head = shape(new T.BoxGeometry(), lights);
  const tail = shape(new T.BoxGeometry(), red);
  for (const s of [-1, 1]) {
    const pillar = (a, b, color, w) => bone(body, color, w, box)(a, b);
    pillar(
      [1.36, s * 0.8, 0.94],
      [0.51, s * 0.68, height - 0.038],
      paint,
      0.076,
    );
    pillar(
      [rear, s * 0.8, 0.95],
      [back, s * 0.67, height - 0.05],
      paint,
      0.145,
    );
    pillar(
      [-0.17, s * 0.845, 0.94],
      [-0.24, s * 0.695, height - 0.046],
      rubber,
      0.092,
    );
    pillar([rear, s * 0.842, 0.98], [1.4, s * 0.841, 0.932], alloy, 0.029);
    if (estate)
      box(body, trim, -0.73, s * 0.55, height + 0.06, 2.05, 0.045, 0.058);
    box(body, trim, 0, s * 0.87, 0.275, 2.18, 0.065, 0.086);
    box(body, rubber, -0.175, s * 0.885, 0.624, 0.012, 0.01, 0.55);
    for (const x of [-0.92, -0.02])
      box(body, alloy, x, s * 0.88, 0.83, 0.16, 0.024, 0.032);
    oval(body, paint, 0.945, s * 0.92, 1.012, 0.2, 0.25, 0.12);
    for (const x of [-1.36, 1.36]) {
      tyre(body, trim, x, s * 0.84, 0.355, 0.762, 0.124, 0.762);
      const hub = joint(car, x, s * 0.846, 0.329);
      wheels.push(hub);
      tyre(hub, rubber, 0, 0, 0, 0.657, 0.19, 0.657);
      tyre(hub, alloy, 0, s * 0.1, 0, 0.443, 0.022, 0.443);
      tyre(hub, trim, 0, s * 0.115, 0, 0.36, 0.016, 0.36);
      for (let j = 0; j < 3; j++)
        box(hub, alloy, 0, s * 0.126, 0, 0.39, 0.016, 0.048).rotation.y =
          (j * Math.PI) / 3;
      tyre(hub, alloy, 0, s * 0.136, 0, 0.113, 0.021, 0.113);
    }
    head(body, 0xfff4da, 2.118, s * 0.59, 0.645, 0.126, 0.345, 0.13);
    tail(body, 0xbe1c10, boot + 0.006, s * 0.61, 0.75, 0.105, 0.334, 0.143);
    beam(car, 0xffe9b3, 3.95, s * 0.67, 0.011, 6.1, 1.94, 1).rotation.z =
      s * 0.075;
  }
  box(body, rubber, 2.156, 0, 0.495, 0.038, 0.86, 0.248);
  for (const x of [2.185, boot - 0.016])
    box(body, 0xf3e7cc, x, 0, 0.481, 0.029, 0.47, 0.122);
  const { left, right, half } = street;
  const speed = estate ? 6.55 : 7.38;
  const move = passage(
    car,
    left + 2.5,
    right - 2.5,
    direction,
    estate ? Math.min(5.2, half * 0.54) : -29,
    estate ? 5 : 13,
  );
  return (t, dusk) => {
    const run = t * speed;
    move(run);
    body.position.z = 0.006 * Math.sin(t * 5.7);
    for (const hub of wheels) hub.rotation.y = run / 0.329;
    lights.emissiveIntensity = 0.12 + dusk * 5;
    red.emissiveIntensity = 0.08 + dusk * 2;
    beam.alpha.value = dusk * 0.74;
  };
}

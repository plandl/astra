import * as T from "three";

// The top of each panel stays on its own slope. The gathered cloth is held
// just beyond the jamb by an angled band. Local +X runs from the outside in.
export function tiedPanel(rod, bottom, left, fabric) {
  const track = rod.curtainTrack;
  const [a, b, , d] = rod.footprint;
  const edge = left ? a : b;
  const width = Math.hypot(b.x - a.x, b.y - a.y);
  const ridge = track.reduce((p, q) => (q.z > p.z ? q : p)).at;
  const split =
    ridge > width * 0.25 && ridge < width * 0.75 ? ridge : width / 2;
  const span = (left ? split : width - split) / 1000;
  const depth = Math.hypot(d.x - a.x, d.y - a.y);
  const along = new T.Vector3(b.x - a.x, b.y - a.y, 0)
    .normalize()
    .multiplyScalar(left ? 1 : -1);
  const inward = new T.Vector3(d.x - a.x, d.y - a.y, 0).normalize();
  const root = new T.Group();
  root.position.set(edge.x / 1000, edge.y / 1000, bottom / 1000);
  root.position.addScaledVector(inward, depth / 2000);
  root.rotation.z = Math.atan2(along.y, along.x);
  root.scale.y = Math.sign(along.x * inward.y - along.y * inward.x);
  const height = (x) => {
    const at = left ? x * 1000 : width - x * 1000;
    let i = 1;
    while (i < track.length - 1 && at > track[i].at) i++;
    const p = track[i - 1],
      q = track[i];
    return (
      (rod.top -
        bottom +
        T.MathUtils.lerp(p.z, q.z, (at - p.at) / (q.at - p.at))) /
      1000
    );
  };
  const h = Math.min(height(0), height(span));
  const hold = Math.min(1.43, h * 0.57);
  const gather = Math.min(0.092, span * 0.17);
  const perch = Math.min(0.131, span * 0.33);
  const pleats = Math.max(4, Math.min(18, Math.round(span / 0.125)));
  const cols = pleats * 10,
    upper = 27,
    rows = 40;
  const cloth = new T.PlaneGeometry(1, 1, cols, rows);
  const pos = cloth.attributes.position;
  const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);
  cloth.setAttribute("color", tint);
  const add = (geo, mat) => {
    const part = new T.Mesh(geo, mat);
    part.castShadow = part.receiveShadow = true;
    root.add(part);
    return part;
  };
  add(cloth, fabric).name = "Drapery";
  const wrap = new T.PlaneGeometry(1, 1, 40, 6);
  const sash = add(
    wrap,
    new T.MeshStandardMaterial({
      color: 0x918679,
      roughness: 0.94,
      side: T.DoubleSide,
    }),
  );
  sash.name = "Tieback";
  const curve = wrap.attributes.position;
  for (let j = 0; j <= 6; j++)
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * 2 * Math.PI;
      const v = j / 6 - 0.5,
        rim = Math.pow(Math.abs(v) * 2, 6);
      const x = (gather + 0.008 + 0.007 * rim) * Math.cos(t);
      curve.setXYZ(
        j * 41 + i,
        x,
        (0.056 + 0.005 * rim) * Math.sin(t),
        -0.52 * x + 0.103 * v,
      );
    }
  sash.position.set(perch, 0, hold);
  wrap.computeVertexNormals();
  const pins = [];
  for (let i = 0; i <= cols; i++) {
    const u = i / cols,
      phi = u * pleats * Math.PI * 2;
    const x = u * span;
    const head = height(x) + 0.018 * Math.cos(phi) ** 6;
    const waist = perch + gather * (2 * u - 1);
    const zTie = hold - 0.52 * (waist - perch);
    const foot = perch + Math.min(0.163, span * 0.24) * (2 * u - 1) + 0.045;
    pins.push({ u, phi, x, head, waist, zTie, foot });
    for (let j = 0; j <= rows; j++) {
      const lifted = j === rows - 1 || j === 2 ? 0.9 : 1;
      const tone =
        (0.77 + 0.17 * Math.sin(phi) + 0.05 * Math.cos(phi * 2)) * lifted;
      tint.setXYZ(j * (cols + 1) + i, tone * 0.74, tone * 0.73, tone * 0.78);
    }
  }
  function style(name) {
    const deco = name === "Art Deco";
    sash.material.color.set(deco ? 0x99682b : 0xac8971);
    sash.material.metalness = deco ? 0.65 : 0;
    sash.material.roughness = deco ? 0.35 : 0.94;
  }
  function update(closed) {
    const tied = 1 - closed;
    sash.visible = tied > 0.89;
    sash.scale.z = Math.max(0.001, (tied - 0.89) / 0.11);
    for (let i = 0; i <= cols; i++) {
      const { u, phi, x, head, waist, zTie, foot } = pins[i];
      for (let j = 0; j <= rows; j++) {
        const v = j <= upper ? j / upper : (j - upper) / (rows - upper);
        const t = j <= upper ? v : 1 - v;
        const held =
          j <= upper ? v * (0.47 + v * (2.06 - 1.53 * v)) : 1 - v * v;
        const openX = T.MathUtils.lerp(j <= upper ? x : foot, waist, held);
        const ripple = Math.sin(
          phi + 0.14 * Math.sin(phi * 0.32 + v * 3) * Math.sin(v * Math.PI),
        );
        const y =
          ripple * (0.024 + 0.018 * (1 - t)) +
          0.015 * Math.sin(Math.PI * u) * Math.sin(t * Math.PI);
        const lift = 0.008 + 0.007 * Math.cos(phi) + tied * 0.086 * u * u;
        const z =
          j <= upper
            ? T.MathUtils.lerp(head, zTie, v)
            : T.MathUtils.lerp(zTie, lift, v);
        pos.setXYZ(j * (cols + 1) + i, T.MathUtils.lerp(x, openX, tied), y, z);
      }
    }
    pos.needsUpdate = true;
    cloth.boundingBox = null;
    cloth.computeVertexNormals();
  }
  update(0);
  cloth.computeBoundingSphere();
  cloth.boundingSphere.radius += span;
  return { mesh: root, update, style };
}

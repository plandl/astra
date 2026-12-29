import * as T from "three";
import { tiedPanel } from "./tieback.js";

// Work in the window's own plane. The lower edge of the wall above the
// window gives the actual frame profile, including a possible off-centre peak.
function opening(win) {
  const [a, b, , d] = win.footprint;
  const along = new T.Vector3(b.x - a.x, b.y - a.y, 0).normalize();
  const normal = new T.Vector3(d.x - a.x, d.y - a.y, 0).normalize();
  const origin = new T.Vector3((a.x + d.x) / 2, (a.y + d.y) / 2, win.bottom);
  const points = win.surfaces.find(
    (f) => f.material === "outer-wall",
  ).positions;
  const heights = new Map();
  for (let i = 0; i < points.length; i += 3) {
    const x = Math.round(
      (points[i] - origin.x) * along.x + (points[i + 1] - origin.y) * along.y,
    );
    heights.set(
      x,
      Math.min(heights.get(x) ?? Infinity, points[i + 2] - win.bottom),
    );
  }
  const outline = Array.from(heights, ([x, z]) => ({
    x: x / 1000,
    z: z / 1000,
  })).sort((a, b) => a.x - b.x);
  const frame = new T.Group();
  frame.position
    .copy(origin)
    .multiplyScalar(0.001)
    .addScaledVector(normal, 0.098);
  frame.rotation.z = Math.atan2(along.y, along.x);
  frame.scale.y = Math.sign(along.x * normal.y - along.y * normal.x);
  const width = outline.at(-1).x;
  const profile = new T.Shape();
  profile.moveTo(0, 0);
  for (const { x, z } of outline) profile.lineTo(x, z);
  profile.lineTo(width, 0);
  profile.closePath();
  // Allow the gaps between open slats and the visible glass between drapes
  // to take a click. The normal scene occlusion test still applies.
  const hit = new T.Mesh(
    new T.ShapeGeometry(profile),
    new T.MeshBasicMaterial({
      visible: false,
      side: T.DoubleSide,
    }),
  );
  hit.rotation.x = Math.PI / 2;
  hit.name = "Window control";
  frame.add(hit);
  return { frame, outline, width };
}

function verticalBlinds(outline, width) {
  const mesh = new T.Group();
  const metal = new T.MeshStandardMaterial({
    color: 0x484643,
    roughness: 0.42,
    metalness: 0.48,
  });
  const textile = new T.MeshStandardMaterial({
    color: 0x857f77,
    roughness: 0.8,
    vertexColors: true,
  });
  // Narrower slats on a steeper head keep the hangers behind the frame.
  const slope = Math.max(
    ...outline
      .slice(1)
      .map((p, i) => Math.abs((p.z - outline[i].z) / (p.x - outline[i].x))),
  );
  const pitch = Math.min(
    0.08,
    (0.06 * Math.hypot(1, slope) - 0.022) / slope - 0.008,
  );
  const count = Math.max(2, Math.ceil(width / pitch));
  const step = (width - 0.016) / count;
  const breadth = step + 0.008;
  // A shallow bow and darker sewn edges give each closed vane a readable edge.
  const blade = new T.BoxGeometry(breadth, 0.0028, 1, 8, 1, 1);
  const pos = blade.attributes.position;
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    const across = (2 * pos.getX(i)) / breadth;
    pos.setY(i, pos.getY(i) + 0.002 * (1 - across * across));
    const shade = 0.99 - 0.38 * Math.pow(across, 6);
    colors.push(shade, shade, shade);
  }
  blade.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  blade.computeVertexNormals();
  const vanes = new T.InstancedMesh(blade, textile, count);
  vanes.name = "Vertical slats";
  vanes.castShadow = vanes.receiveShadow = true;
  const hardware = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    metal,
    count + outline.length - 1,
  );
  const matrix = new T.Matrix4();
  mesh.add(vanes, hardware);
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i - 1],
      b = outline[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    matrix.makeRotationY(-Math.atan2(b.z - a.z, b.x - a.x));
    matrix.scale(new T.Vector3(length, 0.032, 0.012));
    matrix.setPosition((a.x + b.x) / 2, 0, (a.z + b.z) / 2 - 0.011);
    hardware.setMatrixAt(count + i - 1, matrix);
  }
  const head = (x) => {
    const i = outline.findIndex((p) => p.x >= x);
    const a = outline[i - 1],
      b = outline[i];
    return T.MathUtils.lerp(a.z, b.z, (x - a.x) / (b.x - a.x));
  };
  const base = 0.028,
    hangers = [];
  for (let i = 0; i < count; i++) {
    const x = 0.008 + step * (i + 0.5);
    // Keep both corners clear of the inclined rail through the entire turn.
    const top = Math.min(head(x - breadth / 2), head(x + breadth / 2)) - 0.021;
    const pin = head(x) - 0.011;
    hardware.setMatrixAt(
      i,
      matrix
        .makeScale(0.009, 0.012, pin - top)
        .setPosition(x, 0, (top + pin) / 2),
    );
    hangers.push({ x, top });
  }
  const size = new T.Vector3(1, 1, 1);
  function update(closed) {
    // Closed leaves overlap in projection at a shallow angle, keeping the
    // physical surfaces separated. Their carrier positions never change.
    const angle = T.MathUtils.lerp(Math.PI / 2, 0.115, closed);
    hangers.forEach(({ x, top }, i) => {
      size.z = top - base;
      matrix
        .makeRotationZ(angle)
        .scale(size)
        .setPosition(x, 0, (top + base) / 2);
      vanes.setMatrixAt(i, matrix);
    });
    vanes.instanceMatrix.needsUpdate = true;
    vanes.boundingBox = vanes.boundingSphere = null;
  }
  update(0);
  return { mesh, update };
}

// A single controller per window keeps both panels synchronised. Retain the
// current amount even when the viewer changes style partway through a turn.
export function angledWindow(win, rod, bottom, fabric) {
  const mesh = new T.Group();
  const { frame, outline, width } = opening(win);
  const blind = verticalBlinds(outline, width);
  frame.add(blind.mesh);
  mesh.add(frame);
  const panels = [true, false].map((left) =>
    tiedPanel(rod, bottom, left, fabric),
  );
  for (const p of panels) mesh.add(p.mesh);
  function style(name) {
    blind.mesh.visible = name === "Modern";
    for (const p of panels) {
      p.mesh.visible = !blind.mesh.visible;
      p.style(name);
    }
  }
  style("Modern");
  return {
    mesh,
    style,
    onDemand: true,
    label: (target) =>
      blind.mesh.visible
        ? target
          ? "Open blinds"
          : "Close blinds"
        : target
          ? "Open curtains"
          : "Draw curtains",
    update(_, closed) {
      if (blind.mesh.visible) blind.update(closed);
      else for (const p of panels) p.update(closed);
    },
  };
}

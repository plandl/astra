import { worldOffset, yawOf } from "./orientation.js";
import { Group, Quaternion, Vector3 } from "three";

export function ease(value, start = 0, end = 1) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// Tilt down over the walker's feet before moving sideways across walls.
// Separating pitch from heading keeps the horizon level even when the
// walker faces the bottom of the drawing and must turn almost 180 degrees.
export function planLift(from, top, bearing = 0) {
  const right = new Vector3(1, 0, 0).applyQuaternion(from.quaternion);
  const yaw = Math.atan2(right.y, right.x);
  const up = new Vector3(0, 0, 1);
  const down = new Quaternion().setFromAxisAngle(up, yaw);
  // A constant vertical speed throws the room out of view in the first
  // few metres on large plots. Ease the change in apparent scale instead.
  const height = top.position.z - from.position.z;
  const range = Math.log1p(Math.abs(height) / 3);
  return (t) => {
    const rise = ease(t);
    const position = from.position.clone().lerp(top.position, ease(t, 0.3, 1));
    position.z =
      t >= 1
        ? top.position.z
        : from.position.z + Math.sign(height) * 3 * Math.expm1(range * rise);
    const quaternion = from.quaternion.clone().slerp(down, ease(t, 0, 0.51));
    quaternion.premultiply(
      new Quaternion().setFromAxisAngle(
        up,
        Math.atan2(Math.sin(bearing - yaw), Math.cos(bearing - yaw)) *
          ease(t, 0.18, 1),
      ),
    );
    return {
      position,
      quaternion,
      fov: from.fov + (top.fov - from.fov) * rise,
    };
  };
}

export async function leaveWalk(v, storey, showDrawing) {
  const options = v.options;
  const top = v.topCamera();
  const lift = planLift(v.cameraPose(), top, yawOf(v.orientation));
  // The native exit schedules its own orbit flight. Take over before its
  // first frame and expose only the floor we are leaving.
  v.stopWalk("top");
  v.cancelFlight();
  v.controls.enabled = false;
  try {
    v.set({ ...options, roof: false, storey });
    const start = await new Promise(requestAnimationFrame);
    let t = 0;
    while (t < 1) {
      const now = await new Promise(requestAnimationFrame);
      t = Math.min(1, (now - start) / 1550);
      const pose = lift(t);
      v.camera.position.copy(pose.position);
      v.camera.quaternion.copy(pose.quaternion);
      v.camera.fov = pose.fov;
      v.camera.updateProjectionMatrix();
      v.render();
    }
    v.controls.target.copy(top.target);
    // Capture in the same frame as the WebGL draw, before its buffer clears.
    await new Promise(requestAnimationFrame);
    await showDrawing();
  } finally {
    v.controls.enabled = true;
    v.set(options);
  }
}

// The SVG drawing uses millimetres, with the storey header above its grid.
// Measure its on-screen transform before the viewer hides the drawing.
export function sheetLayout(root) {
  const svg = root.querySelector(".plandl-drawing svg");
  const rect = root.getBoundingClientRect();
  const levels = [...svg.querySelectorAll(".plandl-storey")];
  const positions = new Map();
  let scale;
  for (const level of levels) {
    if (!level.hasAttribute("data-storey")) continue;
    const transform = level.getScreenCTM();
    const [x, y] = level.dataset.center.split(",").map(Number);
    const center = new DOMPoint(x, y).matrixTransform(transform);
    scale = 1000 * Math.hypot(transform.a, transform.b);
    positions.set(level.dataset.storey, {
      x: (center.x - rect.x - rect.width / 2) / scale,
      y: (rect.height / 2 + rect.y - center.y) / scale,
    });
  }
  if (!scale) {
    const transform = svg.getScreenCTM();
    scale = 1000 * Math.hypot(transform.a, transform.b);
  }
  return { positions, span: scale ? rect.height / scale : 0 };
}

export function phaseAt(t, phase, storey) {
  const lag = Math.min(5, Math.max(0, storey)) * 0.035;
  switch (phase) {
    case "base":
      return ease(t, 0.04, 0.26);
    case "furnish":
      return ease(t, 0.24 + lag, 0.48 + lag);
    case "roof":
      return ease(t, 0.72, 0.94);
    default:
      return ease(t, 0.1 + lag, 0.39 + lag);
  }
}

// A temporary parent changes world space without touching local door hinges,
// mesh buffers or texture coordinates. Unparenting restores exact transforms.
export function assemble(v, layout, overlay, backwards) {
  v.cancelFlight();
  v.stopSpin();
  v.controls.enabled = false;
  const camera = v.camera,
    end = v.controls.target.clone(),
    offset = camera.position.clone().sub(end);
  const bounds = v.model.bounds;
  const center = new Vector3(
    (bounds.max.x + bounds.min.x) / 2000,
    (bounds.max.y + bounds.min.y) / 2000,
    0,
  );
  const distance = layout.span / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const endTilt = Math.acos(
    Math.max(-1, Math.min(1, offset.z / offset.length())),
  );
  const yaw = Math.atan2(offset.x, -offset.y);
  const bearing = yawOf(v.orientation);
  const sweep = Math.atan2(Math.sin(yaw - bearing), Math.cos(yaw - bearing));
  const positions = new Map(
    [...layout.positions].map(([key, p]) => [
      key,
      worldOffset(p, v.orientation),
    ]),
  );
  const groups = new Map(),
    hidden = [];
  function group(i, phase, node) {
    if (!node) return;
    const key = i + ":" + phase;
    if (!groups.has(key)) {
      const parent = new Group();
      v.scene.add(parent);
      groups.set(key, { parent, i, phase });
    }
    groups.get(key).parent.add(node);
  }
  const trim = [...(v.trim?.children ?? [])];
  for (const mesh of trim) group(mesh.userData.storey, "shell", mesh);
  const decor = [...(v.dining?.children ?? [])];
  for (const item of decor) group(item.userData.storey, "furnish", item);
  const life = [...(v.life?.root.children ?? [])];
  for (const item of life) group(item.userData.storey, "furnish", item);
  for (const fire of v.fires) {
    group(fire.solid.storey, "furnish", fire.flames);
    group(fire.solid.storey, "furnish", fire.light);
  }
  for (const b of v.buckets) group(b.storey, b.phase, b.mesh);
  for (const door of v.doors) {
    group(door.solid.storey, "shell", door.leaf);
    group(door.solid.storey, "shell", door.raised);
  }
  for (const object of [
    v.trees,
    v.context,
    v.detail,
    v.ornaments,
    v.near,
    v.garden,
    v.festive.group,
    ...v.spills.map((s) => s.mesh),
    ...v.lamps.map((l) => l.group),
    v.beams,
    ...v.reflections.map((m) => m.mesh),
  ]) {
    if (object) hidden.push([object, object.visible]);
  }
  // Grow each piece of joinery around its own centre, keeping the jambs
  // aligned to the windows while the architectural accents appear.
  const joinery = [v.detail, ...(v.ornaments?.children ?? [])]
    .filter(Boolean)
    .map((mesh) => ({ mesh, rest: mesh.instanceMatrix.array.slice() }));
  function grow(f) {
    for (const { mesh, rest } of joinery) {
      const a = mesh.instanceMatrix.array;
      for (let i = 0; i < a.length; i += 16)
        for (let j = 0; j < 12; j++) a[i + j] = rest[i + j] * f;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return new Promise((resolve) => {
    let start,
      progress = 0;
    const before = v.afterFrame;
    function finish() {
      v.assembly = null;
      v.afterFrame = before;
      for (const { parent } of groups.values()) {
        for (const child of [...parent.children]) v.scene.add(child);
        parent.removeFromParent();
      }
      for (const mesh of trim) v.trim.add(mesh);
      for (const item of decor) v.dining.add(item);
      for (const item of life) v.life.root.add(item);
      grow(1);
      for (const [object, visible] of hidden) object.visible = visible;
      if (v.garden) v.garden.scale.z = 1;
      camera.position.copy(end).add(offset);
      camera.lookAt(end);
      v.controls.enabled = true;
      v.controls.update();
      v.render();
      resolve();
    }
    v.assembly = () => {
      const now = performance.now();
      if (start !== undefined) progress = Math.min(1, (now - start) / 2600);
      const t = backwards ? 1 - progress : progress;
      overlay.style.opacity = 1 - ease(t, 0.055, 0.225);
      const join = ease(t, 0.45, 0.7);
      for (const { parent, i, phase } of groups.values()) {
        const storey = v.model.storeys[i] ?? {
            name: "",
            elevation: 0,
            height: 3000,
          },
          p =
            positions.get(v.plan.plot ? String(i) : storey.name) ??
            (!layout.positions.size ? { x: 0, y: 0 } : undefined);
        const h = storey.elevation / 1000;
        const f = phaseAt(t, phase, i);
        parent.visible = f > 0 && (!!p || join > 0.01);
        const lift = i * ease(t, 0.28, 0.47) * (1 - ease(t, 0.63, 0.81)) * 4.15;
        const height = Math.max(0.001, f * (p ? 1 : join));
        const pivot = phase === "roof" ? h + storey.height / 1000 : h;
        parent.scale.z = height;
        parent.position.set(
          (p?.x ?? 0) * (1 - join),
          (p?.y ?? 0) * (1 - join),
          pivot * (1 - height) -
            h * (1 - join) +
            lift +
            (phase === "roof" ? 2 * (1 - f) : 0),
        );
      }
      for (const [object, visible] of hidden) {
        const appear =
          object === v.garden ? ease(t, 0.54, 0.85) : ease(t, 0.82, 0.95);
        object.visible = visible && appear > 0;
        if (object === v.garden) object.scale.z = appear;
      }
      grow(ease(t, 0.82, 0.95));
      const tilt = Math.min(
        1.51,
        endTilt * ease(t, 0.1, 0.92) +
          0.34 * Math.sin(Math.PI * ease(t, 0.09, 0.89)),
      );
      const a = bearing + sweep * ease(t, 0.17, 0.88);
      const r = distance + (offset.length() - distance) * ease(t, 0.38, 0.99);
      const target = center.clone().lerp(end, ease(t, 0.28, 0.87));
      camera.position
        .set(
          Math.sin(a) * Math.sin(tilt),
          -Math.cos(a) * Math.sin(tilt),
          Math.cos(tilt),
        )
        .multiplyScalar(r)
        .add(target);
      camera.rotation.set(tilt, 0, a, "ZXY");
    };
    v.afterFrame = () => {
      start ??= performance.now();
      if (progress >= 1) finish();
      else v.render();
    };
    v.render();
  });
}

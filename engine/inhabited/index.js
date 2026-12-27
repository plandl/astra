import * as T from "three";
import { lightMaterials } from "../lighting.js";
import { designs } from "../styles.js";
import { sleepingCat } from "./cat.js";
import { coffee } from "./coffee.js";
import { landscape, surface } from "./effects.js";

export const isDrape = (s) =>
  s.kind === "curtain" && s.material === "linen" && s.footprint.length === 4;

function center(part, z = part.top) {
  const p = new T.Vector3();
  for (const v of part.footprint) {
    p.x += v.x;
    p.y += v.y;
  }
  p.divideScalar(part.footprint.length);
  p.z = z;
  return p.multiplyScalar(0.001);
}

// Local front is -Y. Use the depth edge of the compiled footprint, so
// placement works on mirrored plans and on translated, prefixed site solids.
function heading(s) {
  const [a, , , b] = s.footprint;
  return Math.atan2(b.x - a.x, a.y - b.y);
}

function curtain(s, fabric) {
  const [a, b] = s.footprint;
  const w = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
  const h = (s.top - s.bottom) / 1000;
  const folds = Math.max(2, Math.round(w / 0.09));
  const across = folds * 12;
  const rows = 32;
  const geometry = new T.PlaneGeometry(1, 1, across, rows);
  const pos = geometry.attributes.position;
  const colors = [];
  const mesh = new T.Mesh(geometry, fabric);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.copy(center(s));
  mesh.rotation.z = heading(s);
  const phase = a.x * 0.006 + a.y * 0.003;
  for (let k = 0; k < pos.count; k++) {
    const i = k % (across + 1);
    const j = Math.floor(k / (across + 1));
    const f = 0.86 + 0.14 * Math.cos((2 * Math.PI * folds * i) / across);
    const trim = j === rows - 1 || i === 1 || i === across - 1;
    colors.push(f, f * (trim ? 0.79 : 1), f * (trim ? 0.52 : 1));
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  // Pins at the rod stay still. The lower fabric opens into the window,
  // with a slightly different delay at each fold and a lifted hem.
  const side = s.id.endsWith(":start") ? 1 : -1;
  const sign =
    (b.x - a.x) * Math.cos(mesh.rotation.z) +
      (b.y - a.y) * Math.sin(mesh.rotation.z) >
    0
      ? side
      : -side;
  function update(t) {
    const breeze = t * 1.28 + phase;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows,
        wave = breeze - 3 * v;
      const sway =
        v * v * (0.047 + 0.04 * Math.sin(wave) + 0.007 * Math.sin(2.6 * wave));
      for (let i = 0; i <= across; i++) {
        const u = i / across,
          edge = 0.5 + sign * (u - 0.5);
        const fold = 2 * Math.PI * folds * u;
        const x = w * (u - 0.5) + sign * edge * sway;
        const y =
          0.039 * Math.sin(fold + 0.3 * v * Math.sin(wave + u)) -
          0.019 * v * (1 + Math.sin(wave + u * 3));
        const tab = j === 0 ? 0.024 * Math.pow(Math.cos(fold), 6) : 0;
        const z =
          tab -
          h * v +
          v *
            v *
            (0.008 + 0.006 * Math.sin(fold) + 0.012 * edge * Math.sin(wave));
        pos.setXYZ(j * (across + 1) + i, x, y, z);
      }
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  update(0);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 0.12;
  return { mesh, update };
}

// A soft contact patch also grounds small objects when screen AO is disabled.
function contact(parent, rx, ry) {
  const g = new T.CircleGeometry(1, 48);
  const colors = [1, 1, 1, 0.55];
  for (let i = 1; i < g.attributes.position.count; i++) colors.push(1, 1, 1, 0);
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  const shadow = new T.Mesh(
    g,
    new T.MeshBasicMaterial({
      color: 0x200e05,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.position.z = 1;
  shadow.scale.set(rx, ry, 1);
  parent.add(shadow);
}

function television(s) {
  const panel = s.parts.find(
    (p) => p.material === "dark" && p.bottom > s.top && p.top - p.bottom > 100,
  );
  if (!panel || panel.footprint.length !== 4) return;
  const [a, b, , d] = panel.footprint;
  const w = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
  const h = (panel.top - panel.bottom) / 1000;
  if (Math.abs(w / h - 16 / 9) > 0.05) return;
  const mesh = surface(w - 0.027, h - 0.027, landscape);
  mesh.rotation.set(Math.PI / 2, 0, heading(s), "ZXY");
  mesh.position.copy(center(panel, (panel.bottom + panel.top) / 2));
  mesh.translateZ(Math.hypot(d.x - a.x, d.y - a.y) / 2000 + 0.001);
  return {
    mesh,
    update(t) {
      mesh.material.uniforms.seconds.value = t;
    },
  };
}

// Keep the contact shadow, camera target and placement on a stable group.
// Only the selected model animates. All finishes are registered with the same
// lighting and disposal passes as the rest of the room.
function styledDetail(make) {
  const mesh = new T.Group();
  mesh.scale.setScalar(0.001);
  const variants = new Map();
  for (const name of Object.keys(designs)) {
    const item = make(name);
    item.mesh.name = name;
    mesh.add(item.mesh);
    variants.set(name, item);
  }
  let current;
  function style(name) {
    current = variants.get(name);
    for (const item of variants.values()) item.mesh.visible = item === current;
  }
  style("Modern");
  return { mesh, style, update: (t) => current.update(t) };
}

export function inhabited(plan, model, lighting, fires = []) {
  const root = new T.Group();
  const live = [];
  const fabric = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 1,
  });
  const coat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.98,
  });
  const furniture = new Map(
    plan.furniture.map((f) => [
      (f.prefix ?? "") + "furniture@" + f.location.line,
      f,
    ]),
  );
  const rooms = new Set(
    plan.rooms
      .filter((r) => ["LIVING", "KITCHEN"].includes(r.roomType))
      .map((r) => r.storey + "/" + r.name),
  );
  const cats = new Set();
  function add(s, name, item, range) {
    if (!item) return;
    const { mesh, update } = item;
    mesh.name = name;
    mesh.userData.storey = s.storey;
    root.add(mesh);
    const bounds = new T.Box3()
      .setFromObject(mesh)
      .getBoundingSphere(new T.Sphere());
    bounds.radius += 0.12;
    live.push({ mesh, update, style: item.style, range, bounds });
  }
  for (const s of model.solids) {
    if (isDrape(s)) add(s, "Curtain", curtain(s, fabric), 9);
    const f = furniture.get(s.id);
    if (!f || !s.parts?.length) continue;
    if (f.type === "TV_STAND" && s.footprint.length === 4)
      add(s, "Television", television(s), 9);
    if (!rooms.has(f.storey + "/" + f.room)) continue;
    if (f.tableType === "COFFEE" && Math.min(f.width, f.depth) >= 330) {
      if (f.width < 720 && f.flowers) continue;
      const cup = styledDetail(coffee);
      cup.mesh.position.copy(center(s));
      cup.mesh.rotation.z =
        { TOP: 0, RIGHT: -Math.PI / 2, BOTTOM: Math.PI, LEFT: Math.PI / 2 }[
          f.side
        ] ?? 0;
      if (f.width >= 720) cup.mesh.translateX((-0.19 * f.width) / 1000);
      cup.mesh.userData.facing = cup.mesh.rotation.z;
      cup.mesh.rotation.z -= 0.32;
      contact(cup.mesh, 105, 104);
      add(s, "Coffee", cup, 4);
    }
    if (f.type === "SOFA" && !cats.has(f.prefix) && s.footprint.length === 4) {
      const seats = s.parts.filter(
        (p) =>
          p.material === "soft" &&
          p.bottom > s.bottom + 200 &&
          p.top - p.bottom < 200 &&
          p.footprint.length === 4,
      );
      const seat = seats[Math.floor(seats.length / 2)];
      if (!seat) continue;
      const [a, b, , d] = seat.footprint;
      if (
        Math.min(
          Math.hypot(b.x - a.x, b.y - a.y),
          Math.hypot(d.x - a.x, d.y - a.y),
        ) < 420
      )
        continue;
      const cat = styledDetail((name) => sleepingCat(coat, name));
      cat.mesh.position.copy(center(seat));
      cat.mesh.rotation.z = heading(s);
      cat.mesh.translateY(-0.045);
      cat.mesh.userData.facing = cat.mesh.rotation.z;
      cat.mesh.rotation.z -= 0.59;
      contact(cat.mesh, 245, 196);
      cats.add(f.prefix);
      add(s, "Sleeping cat", cat, 5);
    }
  }

  const frustum = new T.Frustum(),
    projection = new T.Matrix4();
  let elapsed = 0,
    previous;
  const materials = new Set([fabric, coat]);
  root.traverse((o) => {
    if (o.material) materials.add(o.material);
  });
  if (lighting) {
    const lit = new Map();
    for (const m of materials) if (m.isMeshStandardMaterial) lit.set(m.uuid, m);
    lightMaterials(lit, lighting);
  }
  return {
    root,
    style(name) {
      fabric.color.set(designs[name].colors.linen);
      for (const item of live) item.style?.(name);
    },
    show(cut) {
      for (const { mesh } of live) mesh.visible = mesh.userData.storey <= cut;
    },
    // Only request another frame for nearby, visible subjects. A lit hearth
    // can still illuminate the room just behind the observer.
    frame(camera, animate, now) {
      if (!animate) {
        previous = undefined;
        return false;
      }
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      const dt =
        previous === undefined ? 0 : Math.min(0.1, (now - previous) / 1000);
      previous = now;
      elapsed += dt;
      let active = false;
      for (const { mesh, range, update, bounds } of live) {
        if (!mesh.visible || camera.position.distanceTo(mesh.position) > range)
          continue;
        if (!frustum.intersectsSphere(bounds)) continue;
        update(elapsed);
        active = true;
      }
      for (const { flames, light, power } of fires) {
        if (!light.visible || camera.position.distanceTo(light.position) > 7)
          continue;
        const t = elapsed + flames.position.x;
        light.intensity =
          power *
          (1 +
            0.085 * Math.sin(7 * t) +
            0.053 * Math.sin(15 * t) +
            0.034 * Math.sin(24 * t));
        flames.material.uniforms.seconds.value = t;
        active = true;
      }
      return active;
    },
    dispose() {
      root.removeFromParent();
      root.traverse((o) => o.geometry?.dispose());
      for (const m of materials) m.dispose();
    },
  };
}

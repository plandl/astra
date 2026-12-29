import * as T from "three";
import { lightMaterials } from "../lighting.js";
import { designs } from "../styles.js";
import { angledWindow } from "./angled-window.js";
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

function curtain(s, fabric, rod) {
  const [a, b] = s.footprint;
  const w = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
  const h = (s.top - s.bottom) / 1000;
  const reach = rod ? center(rod).distanceTo(center(s, rod.top)) : w / 2;
  const extension = Math.max(0, reach - w / 2);
  const folds = Math.max(2, Math.min(14, Math.round((w + extension) / 0.18)));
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
  function update(t, amount = 0) {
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
        const x =
          w * (u - 0.5) +
          sign * edge * (sway * (1 - amount) + extension * amount);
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
    geometry.boundingBox = null;
    geometry.computeVertexNormals();
  }
  update(0);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 0.12 + extension;
  return { mesh, update, extension };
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
  const mesh = surface(w - 0.016, h - 0.025, landscape);
  const indicator = new T.Mesh(
    new T.SphereGeometry(0.0022, 10, 6),
    new T.MeshBasicMaterial({ color: 0xff491d }),
  );
  indicator.name = "Standby";
  indicator.position.set(w * 0.43, -h / 2 + 0.0035, 0.003);
  mesh.add(indicator);
  mesh.rotation.set(Math.PI / 2, 0, heading(s), "ZXY");
  mesh.position.copy(center(panel, (panel.bottom + panel.top) / 2));
  mesh.translateZ(Math.hypot(d.x - a.x, d.y - a.y) / 2000 + 0.001);
  mesh.translateY(0.0045);
  return {
    mesh,
    update(t, power = 0) {
      indicator.visible = !power;
      mesh.material.uniforms.power.value = power;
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
  return { mesh, style, update: (t, amount) => current.update(t, amount) };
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
  const rods = new Map(
    model.solids
      .filter((s) => s.kind === "curtain" && s.id.endsWith(":rod"))
      .map((s) => [s.id, s]),
  );
  const raked = new Map(
    model.solids
      .filter((s) => s.kind === "window" && s.surfaces)
      .map((s) => [s.id.replace(/window@(\d+)$/, "curtains@$1:rod"), s]),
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
    bounds.radius += 0.12 + (item.extension ?? 0);
    const detail = {
      mesh,
      update,
      style: item.style,
      range,
      bounds,
      amount: 0,
      target: 0,
    };
    const commands = {
      Curtain: ["Draw curtains", "Open curtains"],
      Television: ["Turn TV on", "Turn TV off"],
      Coffee: ["Turn the cup", "Turn the cup back"],
      "Sleeping cat": ["Pet the cat", "Pet the cat"],
    }[name];
    if (commands) {
      if (name === "Curtain")
        detail.rod = s.id.replace(/:(start|end)$/, ":rod");
      detail.label = () =>
        item.label?.(detail.target) ?? commands[detail.target];
      detail.onDemand = !!item.onDemand;
      detail.click = (instant = false) => {
        if (detail.rod) {
          const target = 1 - detail.target;
          for (const other of live)
            if (other.rod === detail.rod) {
              other.target = target;
              if (instant) other.update(elapsed, (other.amount = target));
            }
          return;
        }
        if (name === "Sleeping cat") {
          detail.target = instant ? 1 - detail.target : 1;
          detail.rest = instant ? undefined : elapsed + 1.75;
        } else detail.target = 1 - detail.target;
        if (instant || name === "Television") {
          detail.amount = detail.target;
          update(elapsed, detail.amount);
        }
      };
    }
    live.push(detail);
  }
  for (const s of model.solids) {
    if (isDrape(s)) {
      const rod = rods.get(s.id.replace(/:(start|end)$/, ":rod"));
      const win = rod?.curtainTrack && raked.get(rod.id);
      if (win) {
        if (s.id.endsWith(":start"))
          add(rod, "Curtain", angledWindow(win, rod, s.bottom, fabric), 9);
      } else add(s, "Curtain", curtain(s, fabric, rod), 9);
    }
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
    pick(raycaster) {
      if (!root.visible) return;
      let nearest;
      for (const item of live) {
        if (
          !item.click ||
          !item.mesh.visible ||
          !raycaster.ray.intersectsSphere(item.bounds)
        )
          continue;
        const meshes = [];
        item.mesh.traverseVisible((m) => {
          if (m.isMesh && !m.material.transparent) meshes.push(m);
        });
        const hit = raycaster.intersectObjects(meshes, false)[0];
        if (hit && (!nearest || nearest.distance > hit.distance))
          nearest = {
            distance: hit.distance,
            label: item.label(),
            click: item.click,
          };
      }
      return nearest;
    },
    style(name) {
      fabric.color.set(designs[name].colors.linen);
      for (const item of live) {
        item.style?.(name);
        if (item.style) item.update(elapsed, item.amount);
      }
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
      for (const detail of live) {
        const { mesh, range, update, bounds } = detail;
        if (elapsed >= detail.rest) {
          detail.target = 0;
          detail.rest = undefined;
        }
        if (detail.amount !== detail.target) {
          detail.amount = T.MathUtils.damp(
            detail.amount,
            detail.target,
            detail.rod ? 5 : 8,
            dt,
          );
          if (Math.abs(detail.amount - detail.target) < 0.001)
            detail.amount = detail.target;
          update(elapsed, detail.amount);
          active = true;
        }
        if (detail.onDemand || (mesh.name === "Television" && !detail.target))
          continue;
        if (!mesh.visible || camera.position.distanceTo(mesh.position) > range)
          continue;
        if (!frustum.intersectsSphere(bounds)) continue;
        update(elapsed, detail.amount);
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
      root.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        o.geometry?.dispose();
      });
      for (const m of materials) m.dispose();
    },
  };
}

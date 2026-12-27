import {
  Box3,
  BufferGeometry,
  Color,
  LineDashedMaterial,
  LineSegments,
  Vector3,
} from "three";
import { ease } from "./assembly.js";

// Studio batches already distinguish the two faces of an intermediate slab.
// Its ceiling edge belongs with the slab above, never with the final roof.
export function layerLayout(buckets, storeys, lamps = []) {
  const parts = buckets.filter((b) => !b.site && b.phase !== "fence");
  const first = Math.min(...parts.map((b) => b.storey));
  const last = Math.max(...parts.map((b) => b.storey));
  function rank(i, phase) {
    if (phase === "base" && i === first) return 0;
    if (phase === "roof" && i === last) return Infinity;
    return (
      1 + 2 * (i - first) + (phase === "furnish" ? 1 : phase === "roof" ? 2 : 0)
    );
  }
  const rows = new Map();
  for (const { mesh, storey, phase } of parts) {
    const id = rank(storey, phase);
    if (!rows.has(id)) {
      const i = first + Math.floor((id - 1) / 2);
      const level = storeys[i];
      const name =
        level?.label ||
        level?.name ||
        (i === 0 ? "Ground floor" : i < 0 ? "Basement" : "Floor " + i);
      const furniture = id > 0 && Number.isFinite(id) && id % 2 === 0;
      const title =
        id === 0
          ? "Foundation"
          : id === Infinity
            ? "Roof"
            : furniture
              ? "Furnishings"
              : name;
      rows.set(id, {
        id,
        title,
        subtitle: furniture ? name : "",
        box: new Box3(),
      });
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    rows.get(id).box.union(mesh.geometry.boundingBox);
  }
  // Ceiling fixtures can be taller than the tallest piece of furniture.
  for (const lamp of lamps) {
    const row = rows.get(rank(lamp.storey, "furnish"));
    if (row)
      row.box.expandByPoint(
        new Vector3(lamp.point.x, lamp.point.y, lamp.ceiling),
      );
  }
  const layers = [...rows.values()].sort((a, b) => a.id - b.id);
  const bounds = new Box3();
  for (const layer of layers) bounds.union(layer.box);
  const size = bounds.getSize(new Vector3());
  const width = Math.hypot(size.x, size.y);
  // The lowest slab is seen at the steepest angle in perspective.
  const gap = Math.max(1, width * 0.19);
  for (const [index, layer] of layers.entries()) {
    layer.index = index;
    const margin = index === 1 ? gap * 1.65 : gap;
    layer.gap = index
      ? margin + Math.max(0, layers[index - 1].box.max.z - layer.box.min.z)
      : 0;
  }
  const lookup = (i, phase) => rows.get(rank(i, phase));
  return { layers, bounds, width, lookup };
}

// Each interface opens independently, roof first. Sum the gaps so nothing
// can overtake a neighbouring layer, even when scrubbing backwards.
export function offsets(layers, amount) {
  let z = 0;
  return layers.map(({ gap }, i) => {
    const delay = (0.2 * (layers.length - 1 - i)) / layers.length;
    z += gap * ease(amount, delay, 0.8 + delay);
    return z;
  });
}

// Orbit controls use Z up. Interpolating the visible span avoids a zoom
// pulse as the lens changes during reassembly.
function pose(v) {
  const target = v.controls.target.clone();
  const offset = v.camera.position.clone().sub(target);
  const fov = v.camera.fov;
  return {
    target,
    fov,
    yaw: Math.atan2(offset.x, -offset.y),
    pitch: Math.atan2(offset.z, Math.hypot(offset.x, offset.y)),
    span: 2 * offset.length() * Math.tan((fov * Math.PI) / 360),
  };
}

function aim(v, a, b, t) {
  const delta = b.yaw - a.yaw;
  const yaw = a.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * t;
  const pitch = a.pitch + (b.pitch - a.pitch) * t;
  const camera = v.camera;
  camera.fov = a.fov + (b.fov - a.fov) * t;
  const distance =
    (a.span + (b.span - a.span) * t) /
    (2 * Math.tan((camera.fov * Math.PI) / 360));
  const target = v.controls.target.lerpVectors(a.target, b.target, t);
  camera.position
    .set(
      Math.sin(yaw) * Math.cos(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
      Math.sin(pitch),
    )
    .multiplyScalar(distance)
    .add(target);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}

function guides(bounds) {
  const points = [];
  const { min, max } = bounds;
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      points.push(new Vector3(x, y, 0), new Vector3(x, y, 1));
  const lines = new LineSegments(
    new BufferGeometry().setFromPoints(points),
    new LineDashedMaterial({
      transparent: true,
      depthWrite: false,
      dashSize: 0.18,
      gapSize: 0.16,
    }),
  );
  lines.computeLineDistances();
  return lines;
}

// Change only the drawn frame. Interactive objects retain their own hinge,
// slide and fire animations. Restoring local values leaves matrixWorld at
// the last drawn pose for ray picking until the next render.
export function drawLayers(v, layout, lifts, render, focus) {
  const reset = [];
  const hidden = v.exploded?.hidden;
  hidden?.clear();
  function move(node, i, phase) {
    const row = layout.lookup(i, phase);
    if (!node || !row) return;
    // An overhead orbit must not bring the other layers back into a close-up.
    if (focus != null && row.index !== focus) return hide(node);
    const z = node.position.z;
    reset.push(() => (node.position.z = z));
    node.position.z = z + lifts[row.index];
  }
  function hide(node) {
    if (!node) return;
    hidden?.add(node);
    if (!node.visible) return;
    node.visible = false;
    reset.push(() => (node.visible = true));
  }
  // Multi-storey ornamental instancing and landscape are exterior context.
  for (const node of [
    v.sky.mesh,
    v.ground,
    v.garden,
    v.near,
    v.trees,
    v.context,
    v.detail,
    v.ornaments,
    v.festive.group,
    v.beams,
    ...v.spills.map((s) => s.mesh),
  ])
    hide(node);
  for (const b of v.buckets) {
    if (b.site || b.phase === "fence") hide(b.mesh);
    else move(b.mesh, b.storey, b.phase);
  }
  for (const door of v.doors) {
    const { solid, leaf, raised } = door;
    if (door.site || solid.id.startsWith("gate@")) {
      hide(leaf);
      hide(raised);
      continue;
    }
    const phase = solid.kind === "furniture" ? "furnish" : "shell";
    move(leaf, solid.storey, phase);
    move(raised, solid.storey, phase);
  }
  const fixturePhase = (storey) =>
    layout.lookup(storey, "furnish") ? "furnish" : "shell";
  for (const mesh of v.trim?.children ?? []) {
    const { storey, fixture } = mesh.userData;
    move(mesh, storey, fixture ? fixturePhase(storey) : "shell");
  }
  for (const group of v.dining?.children ?? [])
    move(group, group.userData.storey, "furnish");
  for (const fire of v.fires)
    for (const obj of [fire.flames, fire.light, fire.grip])
      move(obj, fire.solid.storey, "furnish");
  for (const [i, lamp] of v.lamps.entries()) {
    const phase = fixturePhase(lamp.storey);
    const row = layout.lookup(lamp.storey, phase);
    if (!row) continue;
    move(lamp.group, lamp.storey, phase);
    const p = v.lighting.lampPos.value[i];
    const c = v.lighting.lampTint.value[i];
    const { z, w } = p,
      ceiling = c.w;
    reset.push(() => {
      p.z = z;
      p.w = w;
      c.w = ceiling;
    });
    p.z += lifts[row.index];
    p.w += lifts[row.index];
    c.w += lifts[row.index];
  }
  for (const light of v.porches ?? []) move(light, 0, "shell");
  for (const mesh of v.life?.root.children ?? [])
    move(mesh, mesh.userData.storey, "furnish");
  const { scene, key, fill, camera } = v;
  const background = scene.background,
    fog = scene.fog?.density;
  const intensity = fill.intensity,
    far = camera.far;
  const middle = (lifts[0] + lifts.at(-1)) / 2;
  const sun = key.position.z,
    target = key.target.position.z;
  const shadow = key.shadow.camera,
    span = shadow.right;
  const radius = span + (lifts.at(-1) - lifts[0]) / 2;
  function coverage(r) {
    Object.assign(shadow, {
      left: -r,
      right: r,
      top: r,
      bottom: -r,
      far: 4 * r,
    });
    shadow.updateProjectionMatrix();
  }
  scene.background = new Color("#f2f3ef").lerp(new Color("#15262e"), v.dusk);
  if (scene.fog) scene.fog.density = 0;
  fill.intensity *= 1.3 + 1.7 * v.dusk;
  camera.far = Math.max(
    far,
    camera.position.distanceTo(v.controls.target) + radius * 2,
  );
  camera.updateProjectionMatrix();
  key.position.z += middle;
  key.target.position.z += middle;
  coverage(radius);
  try {
    render();
  } finally {
    for (const undo of reset) undo();
    key.position.z = sun;
    key.target.position.z = target;
    coverage(span);
    scene.background = background;
    if (scene.fog) scene.fog.density = fog;
    fill.intensity = intensity;
    camera.far = far;
    camera.updateProjectionMatrix();
  }
}

// The diagram borrows Studio's render loop so a still view costs no frames.
export class Exploded {
  amount = 0;
  hidden = new Set();
  constructor(v, ui) {
    this.viewer = v;
    this.ui = ui;
    this.layout = layerLayout(v.buckets, v.model.storeys, v.lamps);
    const { layers } = this.layout;
    if (!layers.length)
      throw Error("Choose a plan with a building to separate.");
    v.cancelFlight();
    v.stopSpin();
    v.exploded = this;
    this.home = pose(v);
    this.height = offsets(layers, 1).at(-1);
    this.lifts = offsets(layers, 0);
    this.lines = guides(layers[0].box);
    v.scene.add(this.lines);
    ui.open(layers, this);
    this.toggle(false);
  }
  // Move neighbours out of the frame on the same vertical axes to inspect a
  // layer without changing the viewer's storey selection.
  positions(amount, focus) {
    const { layers, width } = this.layout;
    return offsets(layers, amount).map((z, i) =>
      focus == null ? z : z + Math.sign(i - focus) * width * 1.6,
    );
  }
  frame(lifts, focus) {
    const { layers, bounds } = this.layout;
    const { camera, canvas } = this.viewer;
    const inspecting = focus != null;
    const box = inspecting ? layers[focus].box.clone() : bounds.clone();
    box.min.z += lifts[focus ?? 0];
    box.max.z += lifts[focus ?? layers.length - 1];
    const size = box.getSize(new Vector3());
    const width = Math.hypot(size.x, size.y);
    const pitch = inspecting ? 0.65 : 0.225;
    const height = size.z * Math.cos(pitch) + width * Math.sin(pitch);
    const padding = this.ui.padding(canvas);
    const available = Math.max(
      0.36,
      1 - (padding.top + padding.bottom) / canvas.clientHeight,
    );
    const span =
      Math.max(height / available, (width * 1.09) / camera.aspect) *
      (inspecting ? 1.15 : 1.045);
    const target = box.getCenter(new Vector3());
    target.z +=
      (span * (padding.top - padding.bottom)) / (2 * canvas.clientHeight);
    return { target, span, yaw: 0.57, pitch, fov: inspecting ? 24 : 12 };
  }
  go(amount, focus, duration, closing = false) {
    const v = this.viewer;
    const lifts = this.positions(amount, focus);
    const stagger =
      this.focus == null && focus == null && this.animation?.stagger !== false;
    this.focus = focus;
    this.closing = closing;
    this.ui.state(focus, closing);
    this.animation = {
      start: performance.now(),
      duration,
      amount,
      lifts,
      stagger,
      from: pose(v),
      before: this.lifts,
      initial: this.amount,
      to: closing ? this.home : this.frame(lifts, focus),
    };
    v.controls.enabled = false;
    v.render();
  }
  toggle(closing = !this.closing) {
    // Return from an inspection to the stack before bringing the layers home.
    if (closing && this.focus != null && !this.viewer.motion.matches) {
      this.inspect(null);
      this.animation.reassemble = true;
      this.closing = true;
      this.ui.state(null, true);
    } else {
      this.go(closing ? 0 : 1, null, closing ? 1650 : 1800, closing);
    }
  }
  inspect(index) {
    this.go(1, index, 850);
  }
  scrub(amount) {
    const v = this.viewer;
    this.animation = null;
    this.closing = false;
    this.amount = amount;
    this.lifts = this.positions(amount, null);
    const end = this.frame(this.lifts, null);
    end.yaw = pose(v).yaw;
    aim(v, end, end, 1);
    v.controls.enabled = true;
    v.controls.update();
    this.ui.state(null, false);
    v.render();
  }
  fit() {
    this.go(this.animation?.amount ?? this.amount, this.focus, 450);
  }
  draw() {
    const v = this.viewer;
    const { layers } = this.layout;
    const a = this.animation;
    const canvas = v.canvas;
    const size = canvas.clientWidth + "/" + canvas.clientHeight;
    if (size !== this.size) {
      this.size = size;
      if (a && !this.closing) a.to = this.frame(a.lifts, this.focus);
      else if (!a) {
        const end = this.frame(this.lifts, this.focus);
        aim(v, end, end, 1);
      }
    }
    if (a) {
      const progress = v.motion.matches
        ? 1
        : Math.min(1, (performance.now() - a.start) / a.duration);
      const t = a.stagger ? progress : ease(progress);
      this.amount = a.initial + (a.amount - a.initial) * t;
      this.lifts = a.stagger
        ? offsets(layers, this.amount)
        : a.before.map((z, i) => z + (a.lifts[i] - z) * t);
      // Frame the actual rise, including the stagger at either end.
      const rise = a.lifts.at(-1) - a.before.at(-1);
      const travel =
        a.stagger && Math.abs(rise) > 0.01
          ? (this.lifts.at(-1) - a.before.at(-1)) / rise
          : ease(progress);
      aim(v, a.from, a.to, travel);
      if (t === 1) {
        this.animation = null;
        if (a.reassemble) this.toggle(true);
        else {
          v.controls.enabled = true;
          v.controls.update();
        }
      } else v.render();
    }
    const lines = this.lines;
    lines.position.z = layers[0].box.max.z + this.lifts[0];
    lines.scale.z = Math.max(
      0.01,
      layers.at(-1).box.min.z + this.lifts.at(-1) - lines.position.z,
    );
    lines.material.scale = lines.scale.z;
    lines.material.color.set(v.dusk > 0.5 ? "#b4d6d2" : "#315c54");
    lines.material.opacity = this.amount * 0.48;
    lines.visible = this.focus == null && !a?.reassemble && this.amount > 0;
    drawLayers(
      v,
      this.layout,
      this.lifts,
      () => {
        v.renderer.render(v.scene, v.camera);
        this.ui.update(v, this);
      },
      this.animation ? null : this.focus,
    );
    if (!this.animation && this.closing) this.close(true);
  }
  close(dissolve = false) {
    const v = this.viewer;
    if (dissolve && !v.motion.matches) this.ui.dissolve(v.canvas);
    this.lines.removeFromParent();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    v.exploded = null;
    v.controls.enabled = !v.isWalking;
    aim(v, this.home, this.home, 1);
    v.controls.update();
    this.ui.close();
    v.render();
  }
}

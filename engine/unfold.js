import { worldOffset, yawOf } from "./orientation.js";
import { Group, Vector3 } from "three";
import {
  ease,
  growGrove,
  movingParts,
  roofStart,
  roofEnd,
  setRoofPose,
} from "./origami.js";
import { blueprint } from "./blueprint.js";
import { transport } from "./transport.js";
import { houseNames } from "./geometry.js";

export function phaseAt(t, phase, storey) {
  const lag = storey * 0.02;
  switch (phase) {
    case "base":
      return ease(t, 0.016, 0.084);
    case "furnish":
      return ease(t, 0.247 + lag, 0.49 + lag);
    case "roof":
      return ease(t, roofStart, roofEnd);
    default:
      return ease(t, 0.075 + lag, 0.35 + lag);
  }
}

// The sheet and final shot describe the whole site. During the fold, only
// enclosed buildings are on the paper. Use their placed bounds for the
// registration marks, camera and spacing between storeys.
export function paperLayout({ plan, model, options, orientation }) {
  const { min, max } = model.bounds;
  const names = houseNames(plan);
  const homes = plan.plans?.filter((p) => names.has(p.name)) ?? [];
  const bounds = homes.length
    ? {
        minX: Math.min(...homes.map((p) => p.bounds.minX)),
        maxX: Math.max(...homes.map((p) => p.bounds.maxX)),
        minY: Math.min(...homes.map((p) => p.bounds.minY)),
        maxY: Math.max(...homes.map((p) => p.bounds.maxY)),
      }
    : undefined;
  const center = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
  const focus = bounds
    ? new Vector3(
        (bounds.minX + bounds.maxX) / 2000,
        (bounds.minY + bounds.maxY) / 2000,
        0,
      )
    : center;
  // Leave space for overhangs and the steps outside the placed rectangle.
  const xSpan = bounds
    ? (bounds.maxX - bounds.minX) / 1000 + 2
    : (max.x - min.x) / 1000;
  const ySpan = bounds
    ? (bounds.maxY - bounds.minY) / 1000 + 1
    : (max.y - min.y) / 1000;
  const [width, depth] =
    orientation?.rotate % 180 ? [ySpan, xSpan] : [xSpan, ySpan];
  const single = !options.roof && options.storey === 0;
  const panels = single ? 1 : model.storeys.length;
  function spread(i, t) {
    if (single) return 0;
    return (i - (panels - 1) / 2) * (width + 6 - 3 * ease(t, 0.219, 0.348));
  }
  return { center, focus, width, depth, bounds, panels, single, spread };
}

export function cameraTrack(v, layout, sheet) {
  const camera = v.camera;
  const end = v.controls.target.clone();
  const offset = camera.position.clone().sub(end);
  const endTilt = Math.acos(
    Math.max(-1, Math.min(1, offset.z / offset.length())),
  );
  const yaw = Math.atan2(offset.x, -offset.y);
  const bearing = yawOf(v.orientation);
  const sweep = Math.atan2(Math.sin(yaw - bearing), Math.cos(yaw - bearing));
  const lens = 1 / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const both = layout.span * lens;
  const { center, focus, width, depth, panels, single } = sheet;
  // During the spread both floors must fit between the toolbars, even
  // for a long house on a narrow phone.
  const margin = camera.aspect < 1 ? 1.24 : 1.12;
  const span = (w, h) =>
    margin *
    lens *
    Math.max(
      (Math.max(0.94, w / 38) * (width + 6) * panels) / camera.aspect,
      Math.max(1, h / 23.5) * (depth + 7),
      width * 1.12,
    );
  return (t) => {
    // Start perfectly square to the sheet. Pull back for the unfolded
    // panels, crane over the furnishings, then orbit through the lift.
    const unfold = ease(t, 0.077, 0.245);
    const close = ease(t, 0.218, 0.408);
    const rise = ease(t, 0.412, 0.637);
    const stack = ease(t, 0.503, 0.755);
    const land = ease(
      t,
      v.options.roof ? 0.731 : 0.55,
      v.options.roof ? 1 : 0.76,
    );
    const mix = (a, b, f) => a + (b - a) * f;
    let r = mix(both, span(38, 23.5), ease(t, 0.077, 0.172));
    r = mix(r, span(28.5, 17.8), close);
    r = mix(r, span(34, 22), ease(t, 0.429, 0.541));
    if (single) r = mix(both, span(18, 20), unfold);
    r = mix(r, span(24, 21.7), stack);
    r = mix(r, offset.length(), land);
    const tilt = mix(0.71 * unfold - 0.34 * close + rise * 0.68, endTilt, land);
    const a = bearing + mix(-0.22 * unfold + 0.84 * rise, sweep, land);
    const target = center.clone().lerp(focus, ease(t, 0.077, 0.172));
    target.z = 1.1 * unfold + rise * 2.1 + 1.95 * ease(t, 0.64, 0.8);
    target.lerp(end, land);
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
}

// Keep the shader's bounds in the same world space as the moving rooms.
// The fixtures and their floor shadows travel with the storeys.
function lightTrack(v, groups) {
  const { lampPos, lampBox, lampTint } = v.lighting;
  const porch = v.porches.map((l) => l.intensity);
  const lights = v.lamps.map((l, i) => {
    const tint = lampTint.value[i].clone();
    const parent = groups[l.storey].root;
    parent.add(l.group);
    return (t) => {
      const { x, y, z } = parent.position;
      const start =
        0.378 +
        (0.06 * (l.point.x * 1000 - v.model.bounds.min.x)) /
          Math.max(1, v.model.bounds.max.x - v.model.bounds.min.x);
      const f = ease(t, start, start + 0.057);
      l.group.scale.setScalar(f);
      const b = l.bounds;
      lampPos.value[i].set(
        l.point.x + x,
        l.point.y + y,
        l.point.z + z,
        l.floor + z,
      );
      lampBox.value[i].set(b.x + x, b.y + x, b.z + y, b.w + y);
      lampTint.value[i].set(tint.x * f, tint.y * f, tint.z * f, tint.w + z);
    };
  });
  return (t) => {
    v.porches.forEach((l, i) => (l.intensity = porch[i] * ease(t, 0.72, 0.85)));
    for (const update of lights) update(t);
  };
}

function gardenTrack(v) {
  const grow = v.near && growGrove(v.near);
  const objects = [
    v.trees,
    v.context,
    v.life?.root,
    ...v.buckets
      .filter((b) => b.site || b.phase === "fence" || b.phase === "backdrop")
      .map((b) => b.mesh),
    ...v.fires.flatMap((f) => [f.flames, f.light]),
    ...v.doors
      .filter((d) => d.site || d.solid.id.startsWith("gate@"))
      .flatMap((d) => [d.leaf, d.raised]),
    v.detail,
    v.ornaments,
    v.near,
    v.garden,
    v.festive.group,
    ...v.spills.map((s) => s.mesh),
    v.beams,
    ...v.reflections.map((m) => m.mesh),
  ]
    .filter(Boolean)
    .map((o) => [o, o.visible]);
  const forest = v.garden?.children.filter((m) => m.userData.forest) ?? [];
  const trim = [v.detail, ...v.ornaments.children, ...forest]
    .filter((m) => m?.instanceMatrix)
    .map((mesh) => ({
      mesh,
      rest: mesh.instanceMatrix.array.slice(),
    }));
  return (t) => {
    const landscape = ease(t, 0.725, 0.89);
    const joinery = ease(t, 0.74, 0.87);
    for (const [object, visible] of objects) {
      const start =
        object === v.garden
          ? 0.725
          : object === v.near
            ? 0.75
            : object === v.detail || object === v.ornaments
              ? 0.74
              : 0.736;
      object.visible = visible && t > start;
    }
    if (v.garden) v.garden.scale.z = landscape;
    if (v.near?.visible) grow(t);
    for (const { mesh, rest } of trim) {
      const a = mesh.instanceMatrix.array;
      const trees = mesh.userData.forest;
      for (let i = 0; i < a.length; i += 16) {
        // All parts of a distant pine share a centre in the ground plane.
        const delay = 0.771 + 0.018 * Math.sin(rest[i + 12] + rest[i + 13]);
        const f = trees ? ease(t, delay, delay + 0.128) : joinery;
        for (let j = 0; j < 12; j++) a[i + j] = rest[i + j] * f;
        if (trees) a[i + 14] = rest[i + 14] * f;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

// Temporary parents move a whole storey, independent of the folds within it.
export function assemble(v, layout, overlay, backwards) {
  const sheet = paperLayout(v);
  const positions = new Map(
    [...layout.positions].map(([key, p]) => [
      key,
      worldOffset(p, v.orientation),
    ]),
  );
  const camera = cameraTrack(v, layout, sheet);
  v.cancelFlight();
  v.stopSpin();
  v.controls.enabled = false;
  const garden = gardenTrack(v);
  const { single } = sheet;
  const groups = v.model.storeys.map(() => {
    const root = new Group();
    v.scene.add(root);
    const phases = {
      base: new Group(),
      shell: new Group(),
      furnish: new Group(),
      roof: new Group(),
      trim: new Group(),
      decor: new Group(),
    };
    root.add(...Object.values(phases));
    return { root, ...phases };
  });
  const storeys = groups.map((g) => g.root);
  const lights = lightTrack(v, groups);
  const parts = movingParts(v, storeys);
  const paper = blueprint(v, storeys, sheet.focus, sheet.bounds);
  const trim = [...v.trim.children];
  const decor = [...v.dining.children];
  for (const mesh of trim) groups[mesh.userData.storey].trim.add(mesh);
  for (const item of decor) groups[item.userData.storey].decor.add(item);
  for (const b of v.buckets)
    if (!b.site) groups[b.storey]?.[b.phase]?.add(b.mesh);

  function draw(t) {
    overlay.style.opacity = 1 - ease(t, 0.018, 0.077);
    const join = ease(t, 0.501, 0.68);
    for (const [i, g] of groups.entries()) {
      const level = v.model.storeys[i];
      const h = level.elevation / 1000;
      const p =
        positions.get(v.plan.plot ? String(i) : level.name) ??
        (!positions.size ? { x: 0, y: 0 } : null);
      // After registration, centre even a panned drawing and allow enough
      // space between the two levels for both sets of hinges to swing out.
      const open = ease(t, 0.077, 0.163);
      const gap = worldOffset({ x: sheet.spread(i, t), y: 0 }, v.orientation);
      const lift =
        i * ease(t, 0.434, 0.552) * (1 - ease(t, 0.618, 0.749)) * 2.72;
      const reveal = p ? 1 : ease(t, 0.108, 0.18);
      g.root.visible = reveal > 0 && (!single || !i || t > 0.73);
      g.root.scale.z = reveal;
      g.root.position.set(
        ((p?.x ?? 0) * (1 - open) + gap.x * open) * (1 - join),
        ((p?.y ?? 0) * (1 - open) + gap.y * open) * (1 - join),
        lift + h * (ease(t, 0.434, 0.55) - reveal),
      );
      for (const phase of ["shell", "base", "furnish"])
        g[phase].visible = phaseAt(t, phase, i) > 0;
      setRoofPose(g.roof, level, t);
      g.trim.visible = t > 0.35 + i * 0.02;
      g.decor.visible = t > 0.459;
    }
    parts.draw(t);
    paper.draw(t);
    lights(t);
    garden(t);
    camera(t);
  }
  const before = v.afterFrame;
  function restore() {
    v.assembly = null;
    v.afterFrame = before;
    parts.dispose();
    paper.dispose();
    for (const b of v.buckets) v.scene.add(b.mesh);
    for (const item of trim) v.trim.add(item);
    for (const item of decor) v.dining.add(item);
    for (const l of v.lamps) v.scene.add(l.group);
    for (const root of storeys) {
      root.position.set(0, 0, 0);
      root.removeFromParent();
    }
    lights(1);
    garden(1);
    camera(1);
    v.controls.enabled = true;
    v.controls.update();
    v.render();
  }
  return transport(v, draw, backwards).finally(restore);
}

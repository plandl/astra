import { gazeAt } from "./sightlines.js";
import { Vector3 } from "three";

const clamp = (t) => Math.max(0, Math.min(1, t));
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a, b, f) => a + (b - a) * f;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

// Frame the main house for Outside and the flyover. Exclude trees,
// fences and outbuildings, keeping the whole site for the overhead view.
export function flyoverBounds(model) {
  const door = model.entrances.find((e) => /(^|\/)door@/.test(e.id));
  const prefix = door?.id.slice(0, door.id.lastIndexOf("/") + 1) ?? "";
  const min = { x: Infinity, y: Infinity, z: model.ground };
  const max = { x: -Infinity, y: -Infinity, z: model.ground };
  for (const s of model.solids) {
    if (
      (s.kind !== "roof" && s.kind !== "wall") ||
      !s.id.startsWith(prefix) ||
      s.top <= model.ground
    )
      continue;
    max.z = Math.max(max.z, s.top);
    for (const p of s.footprint) {
      min.x = Math.min(min.x, p.x);
      min.y = Math.min(min.y, p.y);
      max.x = Math.max(max.x, p.x);
      max.y = Math.max(max.y, p.y);
    }
  }
  return max.x > min.x && max.y > min.y ? { min, max } : model.bounds;
}

function houseFrame(model) {
  const { min, max } = flyoverBounds(model);
  const centre = new Vector3(
    (min.x + max.x) / 2000,
    (min.y + max.y) / 2000,
    mix(model.ground, max.z, 0.41) / 1000,
  );
  const dx = (max.x - min.x) / 2000,
    dy = (max.y - min.y) / 2000;
  const high = max.z / 1000 - centre.z,
    low = model.ground / 1000 - centre.z;
  function fit(yaw, pitch, fov, aspect) {
    const out = new Vector3(Math.cos(yaw), Math.sin(yaw), 0);
    const side = new Vector3(-out.y, out.x, 0);
    out.multiplyScalar(Math.cos(pitch)).z = Math.sin(pitch);
    const up = new Vector3().crossVectors(out, side);
    const tan = Math.tan((fov * Math.PI) / 360);
    // Perspective fit based on projected width and height, including
    // foreshortening. Keep the near eaves clear of the tour controls.
    // A smooth maximum prevents the dolly reversing abruptly as the
    // closest corner switches from one side of the house to the other.
    let power = 0;
    for (const x of [-dx, dx])
      for (const y of [-dy, dy])
        for (const z of [low, high]) {
          const corner = new Vector3(x, y, z);
          const depth = corner.dot(out);
          const width = Math.abs(corner.dot(side)) / (aspect * 0.91 * tan);
          const height = Math.abs(corner.dot(up)) / (0.93 * tan);
          power +=
            Math.max(0, depth + width) ** 24 +
            Math.max(0, depth + height) ** 24;
        }
    return { out, radius: power ** (1 / 24) };
  }
  return { centre, fit };
}

// Frame the dwelling with a little room for the adjoining garden. Vary
// height through the orbit so the roofline and approach stay in view.
export function exteriorTrack(model) {
  const { centre, fit } = houseFrame(model);
  const entry = model.entrances[0]?.out;
  const front = entry ? Math.atan2(entry.y, entry.x) : -Math.PI / 2;
  return (angle, aspect, lift = 0) => {
    const pitch = 0.38 + 0.105 * Math.sin(angle * 2) + lift;
    const fov = 39;
    const { out, radius } = fit(front + angle, pitch, fov, aspect);
    return {
      target: centre.clone(),
      position: centre.clone().addScaledVector(out, radius * 1.06),
      fov,
    };
  };
}

// Start exactly where assembly left the camera. Sweep over the roof to the
// opposite three-quarter view of the entrance, easing down to the facade.
export function flyover(model, camera, target, quickBuild = false) {
  const { centre, fit } = houseFrame(model);
  const offset = camera.position.clone().sub(target);
  const initial = Math.atan2(offset.y, offset.x);
  const entry = (
    model.entrances.find((e) => e.id.includes("door@")) ?? model.entrances[0]
  )?.out;
  const site = model.entrances.some((e) => e.id.startsWith("gate@"));
  const front = entry ? Math.atan2(entry.y, entry.x) : -Math.PI / 2;
  const turn = wrap(front - initial);
  const sweep = turn + (Math.sign(turn) || 1) * (quickBuild ? 0.15 : 0.36);
  const elevation = Math.asin(offset.z / offset.length());
  const duration = quickBuild
    ? Math.max(1.5, Math.abs(sweep) * 1.74)
    : Math.max(3.25, Math.abs(sweep) * 2.35);
  const lens = camera.fov;
  function pose(time, aspect = camera.aspect) {
    const t = smooth(time / duration);
    const crest = Math.sin(Math.PI * t);
    const yaw = initial + sweep * t;
    const pitch =
      mix(elevation, site ? 0.32 : 0.098, t) +
      (quickBuild ? 0.12 : 0.3) * crest;
    const fov = mix(lens, 36, t) + 4 * crest;
    const dolly = smooth(time / (duration * 0.58));
    const aim = target.clone().lerp(centre, dolly);
    const { out, radius: fitted } = fit(yaw, pitch, fov, aspect);
    const radius = mix(offset.length(), fitted, dolly);
    return {
      position: aim.clone().addScaledVector(out, radius),
      target: aim,
      fov,
    };
  }
  return { duration, pose };
}

// Track in on the actual approach line. A recessed entrance, garden gate
// or internal start may have buildings in front of it. Cut to the verified
// standing point in that case, never interpolate through the site.
export function entranceShot(model, from, eye, start, quickBuild = false) {
  const { min, max } = model.bounds;
  const forward = new Vector3(
    Math.cos(start.heading),
    Math.sin(start.heading),
    0,
  );
  const end = eye.position;
  const clear = ["x", "y"].some(
    (axis) =>
      Math.max(from.position[axis], end[axis]) < min[axis] / 1000 - 0.15 ||
      Math.min(from.position[axis], end[axis]) > max[axis] / 1000 + 0.15,
  );
  const duration = clear ? (quickBuild ? 1.3 : 2.5) : quickBuild ? 0.84 : 1.1;
  function pose(time) {
    const t = smooth(time / duration);
    const position = clear ? from.position.clone().lerp(end, t) : end.clone();
    const aim = end.clone().addScaledVector(forward, 4);
    // Track a little above the lintel, then level out to watch the door open.
    aim.z += (1 - smooth(t)) * 0.76;
    const target = clear
      ? from.target.clone().lerp(aim, smooth(t * 1.25))
      : aim;
    return { position, target, fov: mix(clear ? from.fov : 52, 47, t) };
  }
  return { duration, pose };
}

// Keep XY on the exact checked polyline. Only the gaze anticipates turns.
// Time each segment separately so switchbacks and stair climbs slow down
// without speeding up the rest of the walk.
export function stroll(leg, initial, lens = 70) {
  const { pace = 1, points, look, pitch = -0.18, pan = 0, fov = 70 } = leg;
  const times = [0],
    turns = [];
  let heading = initial.heading;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    let angle = wrap(bearing(a, b) - heading);
    // Back out of a small room while keeping its subject in frame.
    // Avoid a U-turn immediately followed by another turn at the door.
    if (
      i === 1 &&
      d < 1700 &&
      a.z === b.z &&
      points[2] &&
      Math.abs(angle) > 2.35 &&
      Math.abs(wrap(bearing(b, points[2]) - heading)) < 2.1
    )
      angle = 0;
    if (Math.abs(angle) > 0.001) turns.push({ at: times[i - 1], angle });
    heading += angle;
    times.push(
      times[i - 1] +
        pace * Math.hypot(d / 1650, (b.z - a.z) / 740) +
        (i === 1 ? 0 : Math.abs(angle) * 0.29),
    );
  }
  const travel = times.at(-1);
  const lead =
    (pace - 1) * 0.7 + Math.abs(turns[0]?.at === 0 ? turns[0].angle : 0) * 0.69;
  const ramp = Math.min(0.58, travel);
  const arrive = lead + travel + ramp;
  const frame = wrap(look - pan - heading);
  const settle = arrive + 0.24 + Math.abs(frame) * 0.62;
  // A passage is a waypoint. Let the turn lead into the following room
  // instead of holding a static shot as long as for a furnished room.
  const duration = settle + (leg.passage ? 0.45 : 2.15);

  function sample(t) {
    if (t <= 0) return points[0];
    if (t >= travel) return points.at(-1);
    const i = times.findIndex((u) => u >= t);
    const a = points[i - 1],
      b = points[i];
    const f = (t - times[i - 1]) / (times[i] - times[i - 1]);
    return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), z: mix(a.z, b.z, f) };
  }

  function pose(time) {
    const t = Math.max(0, time - lead);
    const left = Math.max(0, arrive - time);
    const d =
      t < ramp
        ? t ** 2 / (2 * ramp)
        : left < ramp
          ? travel - left ** 2 / (2 * ramp)
          : t - ramp / 2;
    const p = sample(d);
    const near = sample(d - 0.28),
      far = sample(d + 0.28);
    const slope = Math.atan2(far.z - near.z, 820);
    const startAim = Math.max(0, arrive - (leg.passage ? 1.25 : 0.65));
    const aim = smooth((time - startAim) / (settle - startAim));
    const reveal = smooth((time - settle) / 1.95);
    let yaw = initial.heading;
    for (const turn of turns) {
      const span = Math.max(0.53, Math.abs(turn.angle) * 0.39);
      const at = lead + ramp / 2 + turn.at;
      const begin = turn.at ? Math.max(0, at - span * 1.28) : 0;
      const end = turn.at ? Math.min(at + span * 0.72, settle) : lead + 0.25;
      yaw += turn.angle * smooth((time - begin) / (end - begin));
    }
    const height = (near.z + 2 * p.z + far.z) / 4;
    const tilt = -0.105 + slope * (slope > 0 ? 0.2 : 0.62);
    const walkPitch = mix(initial.pitch, tilt, smooth(time / 0.95));
    return {
      x: p.x,
      y: p.y,
      z: mix(p.z, height, smooth(d / 0.28) * (1 - aim)),
      heading: leg.gaze
        ? gazeAt(leg.gaze, time / duration)
        : yaw + frame * aim + pan * reveal,
      pitch: mix(walkPitch, pitch - (leg.lift ?? 0) * (1 - reveal), aim),
    };
  }
  function field(time) {
    const cruise = mix(lens, 70, smooth(time / Math.min(2.3, arrive || 1)));
    const begin = Math.max(0, arrive - 0.75);
    return mix(cruise, fov, smooth((time - begin) / (settle + 1.65 - begin)));
  }
  return { duration, pose, field };
}

import * as T from "three";
import { streets } from "./street.js";
import { figures, softPatch } from "./figures.js";
import { walker } from "./walk.js";
import { traffic } from "./traffic.js";
import { bird } from "./birds.js";
import { plume } from "./smoke.js";

function centre(solid) {
  const p = new T.Vector3();
  for (const { x, y } of solid.footprint) {
    p.x += x;
    p.y += y;
  }
  p.divideScalar(solid.footprint.length * 1000);
  p.z = solid.top / 1000;
  return p;
}

function frontage(street, posts) {
  const group = new T.Group();
  group.applyMatrix4(street.frame);
  const { half, left, right, frame, road } = street;
  const inverse = frame.clone().invert();
  const rig = figures(group);
  const shadow = softPatch(rig, 0.52),
    actors = [];
  if (right - left > 7) {
    for (const sign of [1, -1]) actors.push(walker(rig, shadow, street, sign));
    if (road) {
      const beam = softPatch(rig, 0, true);
      for (const sign of [-1, 1])
        actors.push(traffic(rig, shadow, beam, street, sign));
    }
  }
  const perches = posts
    .map((post) => post.clone().applyMatrix4(inverse))
    .filter((p) => Math.abs(p.y) < 0.03 && Math.abs(p.x) < half - 0.15)
    .sort((a, b) => a.x - b.x);
  // Reserve disjoint stretches of fence. A gate leaf or terrace rail is
  // never a landing site, even when the gates are open.
  const mid = Math.floor(perches.length / 2);
  const routes =
    perches.length < 4
      ? [perches]
      : [perches.slice(mid), perches.slice(0, mid)];
  for (const [i, route] of routes.entries()) {
    if (route.length < 2) continue;
    const a = i ? route.at(-1) : route[0];
    const options = route.filter((p) => Math.abs(p.x - a.x) <= 8 && p !== a);
    const b = i ? options[0] : options.at(-1);
    if (b) {
      const fly = bird(rig, a, b, i);
      if (!street.perch) {
        street.perch = a;
        actors.push((time) => {
          street.perch = fly(time);
        });
      } else actors.push(fly);
    }
  }
  const pose = rig.finish();
  const bounds = new T.Box3(
    new T.Vector3(left, road ? -9 : -3, 0),
    new T.Vector3(right, 0.4, 4.5),
  ).applyMatrix4(street.frame);
  group.update = (t, dusk, sun, frustum) => {
    group.visible = actors.length > 0 && frustum.intersectsBox(bounds);
    if (!group.visible) return;
    for (const animate of actors) animate(t, dusk);
    pose(sun);
  };
  return group;
}

function chimneys(model, fires) {
  const building = (id) => id.slice(0, id.lastIndexOf("/") + 1);
  const pots = model.solids
    .filter((s) => /(^|\/)chimney@\d+:pot$/.test(s.id))
    .map((s) => ({ point: centre(s), prefix: building(s.id), fires: [] }));
  // A stack can serve several fireplaces, including on different floors.
  for (const fire of fires) {
    const p = fire.solid.fire.light;
    let nearest,
      best = Infinity;
    for (const pot of pots) {
      if (building(fire.solid.id) !== pot.prefix) continue;
      const d = Math.hypot(p.x - pot.point.x * 1000, p.y - pot.point.y * 1000);
      if (d < best) {
        nearest = pot;
        best = d;
      }
    }
    nearest?.fires.push(fire);
  }
  return pots
    .filter((p) => p.fires.length)
    .map(({ point, fires }, i) => ({ mesh: plume(point, i), fires }));
}

// One clock per model. A paused tab, hidden canvas or cutaway never causes
// a catch-up jump and we request no frames when the street is out of sight.
export function neighbourhood(plot, model, fires) {
  const group = new T.Group();
  const posts = model.solids
    .filter((s) => s.kind === "post" && s.id.startsWith("fence:"))
    .map(centre);
  const roads = streets(plot);
  const plumes = chimneys(model, fires);
  const lanes = roads.map((street) => frontage(street, posts));
  for (const lane of lanes) group.add(lane);
  for (const { mesh } of plumes) group.add(mesh);
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum();
  group.street = roads.find((r) => r.road) ?? roads[0];
  let last;
  group.elapsed = 0;
  group.update = (camera, now, { outside, playing, dusk, sun }) => {
    group.visible = outside;
    if (outside && playing && last !== undefined)
      group.elapsed += Math.min(0.1, (now - last) / 1000);
    last = undefined;
    if (!outside || !group.children.length) return false;
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    for (const lane of lanes) lane.update(group.elapsed, dusk, sun, frustum);
    let active = lanes.some((lane) => lane.visible);
    for (const { mesh, fires } of plumes) {
      mesh.visible =
        fires.some((f) => f.lit && f.shown) && frustum.intersectsObject(mesh);
      if (mesh.visible) {
        mesh.update(group.elapsed, dusk);
        active = true;
      }
    }
    if (active && playing) last = now;
    return active && playing;
  };
  return group;
}

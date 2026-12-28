import { passageView, planGaze, screens, wallDistance } from "./sightlines.js";
import { stroll } from "./cinematic.js";
import { WalkWorld } from "@plandl/3d";
import { STEP_UP } from "../node_modules/@plandl/3d/dist/walk.js";
import { chooseStop, composition, insideRoom } from "./compositions.js";
import { threshold, walkingEntrances } from "./course.js";

const step = 175;
const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const point = ({ x, y, z }) => ({ x, y, z });

// Record the actual tread heights on the approach to the sill.
// If a solid blocks the straight approach, find a route from there.
function approach(world, start, entry) {
  const points = [point(start)];
  if (!entry) return points;
  const dx = entry.x - start.x,
    dy = entry.y - start.y;
  const count = Math.ceil(Math.hypot(dx, dy) / step);
  for (let i = 1; i <= count; i++) {
    const a = points.at(-1);
    const b = world.move(a, dx / count, dy / count);
    if (Math.hypot(b.x - a.x - dx / count, b.y - a.y - dy / count) > 0.01)
      break;
    points.push({
      x: start.x + (dx * i) / count,
      y: start.y + (dy * i) / count,
      z: b.z,
    });
  }
  return points;
}

// Sample the compiler's solid walking world, including stair treads. Keeping
// height in the key lets the route revisit the same XY on another floor.
export function tourRoute(model, rooms) {
  const entrances = walkingEntrances(model);
  const world = new WalkWorld({ ...model, entrances });
  const outside = entrances.length ? world.entrance() : undefined;
  const start = outside ?? world.start(model.groundStorey ?? 0);
  if (!start) return { legs: [], missing: rooms.map((r) => r.name) };
  const entry = outside && threshold(model, start);
  const pathIn = approach(world, start, entry);
  const first = pathIn.at(-1);
  const targets = rooms
    .filter((r) => r.type === "ROOM")
    .map((r) => {
      const index =
        r.levelIndex ?? model.storeys.findIndex((s) => s.name === r.storey);
      const { minX, maxX, minY, maxY } = r.bounds;
      return {
        label: r.label || r.name,
        floor: model.storeys[index]?.label || r.storey,
        roomType: r.roomType,
        half: r.half,
        focus: r.focus,
        views: r.views,
        passage: r.passage && !r.focus,
        index,
        candidates: [],
        minX,
        maxX,
        minY,
        maxY,
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        z: r.floor ?? model.storeys[index]?.elevation ?? 0,
      };
    });
  const nodes = new Map(),
    queue = [];
  const { min, max } = model.bounds;
  const key = (x, y, z) =>
    Math.round(x) + "," + Math.round(y) + "," + Math.round(z);
  function insert({ x, y, z }) {
    const id = key(x, y, z);
    if (!nodes.has(id)) {
      const node = { x, y, z, next: [] };
      nodes.set(id, node);
      queue.push(node);
      for (const room of targets) {
        if (Math.abs(room.z - z) <= 30 && insideRoom(room, x, y))
          room.candidates.push(node);
      }
    }
    return nodes.get(id);
  }
  const origin = insert(first);
  for (let i = 0; i < queue.length && i < 65000; i++) {
    const node = queue[i];
    for (const [a, b] of directions) {
      const x = node.x + a * step,
        y = node.y + b * step;
      if (
        x < Math.min(min.x - 1400, first.x - step) ||
        x > Math.max(max.x + 1400, first.x + step) ||
        y < Math.min(min.y - 1400, first.y - step) ||
        y > Math.max(max.y + 1400, first.y + step)
      )
        continue;
      let z = world.standing(x, y, node.z, false);
      if (z === undefined) continue;
      // A second surface over a tread (e.g. a sloping wardrobe) may
      // become walkable partway through one grid step.
      if (z > node.z + 1) {
        const moved = world.move(node, x - node.x, y - node.y);
        if (Math.hypot(moved.x - x, moved.y - y) > 0.01) continue;
        z = moved.z;
      }
      node.next.push(insert({ x, y, z }));
    }
  }
  for (const room of targets) {
    // A shallow niche can have less free floor than one grid interval.
    // Probe just inside its edge from the connected graph, in both
    // directions so the camera can leave the way it entered.
    if (!room.candidates.length) {
      for (const node of queue) {
        if (
          Math.abs(node.z - room.z) > 1 ||
          !insideRoom(room, node.x, node.y, -step)
        )
          continue;
        const dx =
          Math.max(room.minX + 75, Math.min(room.maxX - 75, node.x)) - node.x;
        const dy =
          Math.max(room.minY + 75, Math.min(room.maxY - 75, node.y)) - node.y;
        const spot = world.move(node, dx, dy);
        if (
          !insideRoom(room, spot.x, spot.y, 50) ||
          Math.abs(spot.z - room.z) > 1 ||
          distance(world.move(spot, -dx, -dy), node) >= 1
        )
          continue;
        const stop = { ...point(spot), next: [node] };
        node.next.push(stop);
        room.candidates.push(stop);
      }
    }
    chooseStop(room, world, model);
  }
  const legs = [];
  const missing = [],
    disconnected = targets.filter((t) => !t.stop);
  const pending = targets.filter((t) => t.stop);
  // Prefer the front hall on sites with a separate garage entrance.
  const door = entrances.find((e) => e.id.includes("door@"));
  let foyer =
    door &&
    pending.find((r) => {
      const x = door.x - door.out.x * 450,
        y = door.y - door.out.y * 450;
      return insideRoom(r, x, y) && Math.abs(r.z - door.z) < 300;
    });
  let current = origin;
  planLeg: while (pending.length) {
    const search = [current],
      prev = new Map([[current, null]]);
    let room;
    for (const at of search) {
      room = pending.find(
        (t) => t.stop === at && (legs.length || !foyer || t === foyer),
      );
      if (room) break;
      for (const n of at.next)
        if (!prev.has(n)) {
          prev.set(n, at);
          search.push(n);
        }
    }
    if (!room) {
      // A directed drop or a rejected edge can isolate a preferred
      // composition. Use another reachable spot before giving up a room.
      for (const target of pending.slice()) {
        target.candidates = target.candidates.filter((n) => prev.has(n));
        if (target.candidates.length) chooseStop(target, world, model);
        else {
          if (target === foyer) foyer = undefined;
          disconnected.push(target);
          pending.splice(pending.indexOf(target), 1);
        }
      }
      continue;
    }
    const path = [];
    for (let at = room.stop; at; at = prev.get(at)) path.push(at);
    path.reverse();
    const points = [point(path[0])];
    // Skip grid corners only where the body can travel the whole chord.
    for (let i = 0; i < path.length - 1; ) {
      let end = i + 1;
      for (let j = Math.min(path.length - 1, i + 18); j > i + 1; j--) {
        const a = path[i],
          b = path[j];
        if (Math.abs(a.z - b.z) > 100) continue;
        const moved = world.move(a, b.x - a.x, b.y - a.y);
        if (distance(moved, b) < 1) {
          end = j;
          break;
        }
      }
      if (end === i + 1) {
        // Standing at both ends of a grid edge doesn't prove that the
        // walker clears a diagonal corner or finds the same stair tread.
        const a = path[i],
          b = path[end];
        if (distance(world.move(a, b.x - a.x, b.y - a.y), b) >= 1) {
          a.next.splice(a.next.indexOf(b), 1);
          continue planLeg;
        }
      }
      if (path[end].z - path[i].z > STEP_UP) {
        // Retain the intermediate tread found by the walker's 25 mm steps.
        const a = path[i],
          b = path[end];
        const samples = Math.ceil(step / 25);
        for (let n = 1; n < samples; n++) {
          const mid = world.move(
            a,
            ((b.x - a.x) * n) / samples,
            ((b.y - a.y) * n) / samples,
          );
          if (mid.z > a.z && mid.z < b.z) {
            points.push(point(mid));
            break;
          }
        }
      }
      points.push(point(path[end]));
      i = end;
    }
    if (!legs.length) points.unshift(...pathIn.slice(0, -1));
    legs.push({
      label: room.label,
      floor: room.floor,
      points,
      passage: room.passage,
      ...composition(room, points),
    });
    current = room.stop;
    pending.splice(pending.indexOf(room), 1);
  }
  // Keep the camera out of walls. If a narrow niche has no standing room,
  // frame it through its opening from the nearest reachable point.
  for (const room of disconnected) {
    const { minX, maxX, minY, maxY, z } = room;
    for (let y = minY + 110; y < maxY - 100; y += 100)
      for (let x = minX + 110; x < maxX - 100; x += 100) {
        if (!insideRoom(room, x, y, 90)) continue;
        const floor = world.standAt(x, y, room.index);
        if (floor != null && Math.abs(floor - z) < 30)
          room.candidates.push({ x, y, z: floor });
      }
    if (!room.candidates.length) {
      room.candidates = queue.filter(
        (n) => Math.abs(n.z - z) < 30 && insideRoom(room, n.x, n.y, -900),
      );
      room.focus ??= { x: room.x, y: room.y, height: 1100, width: 1500 };
    }
    chooseStop(room, world, model);
    if (!room.stop) {
      missing.push(room.label);
      continue;
    }
    const points = [point(room.stop)];
    legs.push({
      label: room.label,
      floor: room.floor,
      cut: true,
      points,
      ...composition(room, points),
    });
  }
  const edges = screens(model.solids);
  let previous = start;
  for (const [index, leg] of legs.entries()) {
    const next = legs[index + 1];
    if (leg.passage) {
      leg.look = passageView(edges, leg, next?.cut ? undefined : next);
      leg.pan = 0;
    }
    // Recheck the smoothed path between samples. Give a tight doorway
    // more time only if an ordinary walking pace would sweep past a wall.
    for (const pace of [1, 1.25, 1.55, 1.9, 2.25]) {
      const shot = stroll({ ...leg, gaze: undefined, pace }, previous);
      const gaze = planGaze(shot, edges);
      const motion = stroll({ ...leg, gaze, pace }, previous);
      let clearance = Infinity;
      for (let i = 0; i <= 2 * gaze.length; i++) {
        const pose = motion.pose((motion.duration * i) / (2 * gaze.length));
        clearance = Math.min(clearance, wallDistance(edges, pose));
      }
      if (!leg.gaze || clearance > leg.clearance)
        Object.assign(leg, { gaze, pace, clearance });
      if (clearance >= 760 || leg.cut) break;
    }
    const shot = stroll(leg, previous);
    previous = shot.pose(shot.duration);
  }
  // Only the straight, walkable part before the door is safe to speed up.
  const approachLength = Math.hypot(first.x - start.x, first.y - start.y);
  return { start, outside: !!outside, legs, missing, approachLength };
}

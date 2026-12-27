import { WalkWorld } from "@plandl/3d";
import { threshold } from "./course.js";

const step = 175;
const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

// Sample the compiler's solid walking world, including stair treads. Keeping
// height in the key lets the route revisit the same XY on another floor.
export function tourRoute(model, rooms) {
  const entrances = [...model.entrances].sort(
    (a, b) =>
      Number(a.id.startsWith("gate@") && a.width >= 3000) -
      Number(b.id.startsWith("gate@") && b.width >= 3000),
  );
  const world = new WalkWorld({ ...model, entrances });
  const outside = entrances.length ? world.entrance() : undefined;
  const start = outside ?? world.start(model.groundStorey ?? 0);
  if (!start) return { legs: [], missing: rooms.map((r) => r.name) };
  const entry = outside && threshold(model, start);
  const first = entry
    ? world.move(start, entry.x - start.x, entry.y - start.y)
    : start;
  const targets = rooms
    .filter((r) => r.type === "ROOM")
    .map((r) => {
      const index =
        r.levelIndex ?? model.storeys.findIndex((s) => s.name === r.storey);
      const { minX, maxX, minY, maxY } = r.bounds;
      return {
        label: r.label || r.name,
        index,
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
  const key = (x, y, z) => x + "," + y + "," + Math.round(z);
  function insert({ x, y, z }) {
    const id = key(x, y, z);
    if (!nodes.has(id)) {
      const node = { x, y, z, next: [] };
      nodes.set(id, node);
      queue.push(node);
      for (const room of targets) {
        if (
          Math.abs(room.z - z) > 30 ||
          x < room.minX + 160 ||
          x > room.maxX - 160 ||
          y < room.minY + 160 ||
          y > room.maxY - 160
        )
          continue;
        const score = distance(room, node);
        if (!room.stop || score < room.score) {
          room.stop = node;
          room.score = score;
        }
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
        x < min.x - 1400 ||
        x > max.x + 1400 ||
        y < min.y - 1400 ||
        y > max.y + 1400
      )
        continue;
      const z = world.standing(x, y, node.z, false);
      if (z === undefined) continue;
      node.next.push(insert({ x, y, z }));
    }
  }
  const point = ({ x, y, z }) => ({ x, y, z });
  const legs = [];
  const missing = [];
  const pending = targets.filter((t) => t.stop);
  // Prefer the front hall on sites with a separate garage entrance.
  const door = entrances.find((e) => e.id.includes("door@"));
  const foyer =
    door &&
    pending.find((r) => {
      const x = door.x - door.out.x * 450,
        y = door.y - door.out.y * 450;
      return (
        x > r.minX &&
        x < r.maxX &&
        y > r.minY &&
        y < r.maxY &&
        Math.abs(r.z - door.z) < 300
      );
    });
  let current = origin;
  while (pending.length) {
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
      missing.push(...pending.map((t) => t.label));
      break;
    }
    const path = [];
    for (let at = room.stop; at; at = prev.get(at)) path.push(point(at));
    path.reverse();
    const points = [path[0]];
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
      points.push(path[end]);
      i = end;
    }
    if (!legs.length && distance(start, first) > 1)
      points.unshift(point(start));
    const stop = room.stop;
    const look =
      room.score > 450
        ? heading(stop, room)
        : world.viewFrom(stop.x, stop.y, stop.z);
    legs.push({ label: room.label, points, look });
    current = stop;
    pending.splice(pending.indexOf(room), 1);
  }
  // Some tutorial plans have disconnected rooms with no door. Cut to a
  // valid standing position for those rooms instead of crossing a wall.
  for (const room of targets.filter((t) => !t.stop)) {
    let best,
      score = Infinity;
    const { minX, maxX, minY, maxY, z } = room;
    for (let y = minY + 175; y < maxY - 150; y += step)
      for (let x = minX + 175; x < maxX - 150; x += step) {
        const cost = Math.hypot(x - room.x, y - room.y);
        if (cost >= score) continue;
        const floor = world.standAt(x, y, room.index);
        if (floor === undefined || Math.abs(floor - z) > 30) continue;
        score = cost;
        best = { x, y, z: floor };
      }
    if (best)
      legs.push({
        label: room.label,
        points: [best],
        look: world.viewFrom(best.x, best.y, best.z),
        cut: true,
      });
    else missing.push(room.label);
  }
  return { start, legs, missing };
}

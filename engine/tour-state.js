import { tourRooms } from "./compositions.js";
import { planInFrames } from "./route.js";
import { afterPaint } from "./activity.js";
import { WalkWorld } from "@plandl/3d";

// One local worker for this page. Its synchronous route solver replies in
// submission order. Keep the result for as long as its exact model exists.
const routes = new WeakMap();
const pending = [];
let worker;
export function startPlanner() {
  if (worker) return;
  worker = new Worker(
    typeof __ROUTE_WORKER__ === "undefined"
      ? "./route-worker.js"
      : __ROUTE_WORKER__,
  );
  const planner = worker;
  planner.onmessage = ({ data }) => {
    if (worker !== planner) return;
    const job = pending.shift();
    clearTimeout(job.timeout);
    job.resolve(data);
  };
  function failed() {
    if (worker !== planner) return;
    planner.terminate();
    worker = undefined;
    for (const job of pending.splice(0)) {
      clearTimeout(job.timeout);
      job.reject(Error("Unable to plan the walk."));
    }
  }
  planner.onerror = planner.onmessageerror = failed;
}
function planRoute(input) {
  return new Promise((resolve, reject) => {
    startPlanner();
    worker.postMessage(input);
    pending.push({
      resolve,
      reject,
      timeout: setTimeout(worker.onerror, 15000),
    });
  });
}
export function tourPlan({ model, plan }) {
  if (!routes.has(model)) {
    const route = planRoute({
      model: { ...model, solids: model.solids.map(({ parts, ...s }) => s) },
      rooms: tourRooms(plan, model),
    });
    routes.set(model, route);
    route.catch(() => routes.delete(model));
  }
  return routes.get(model);
}

// Only do recovery work for a tour the visitor has actually started.
// Speculative preparation can fail silently and be retried on demand.
export async function activeTourPlan(viewer, active, recovering) {
  try {
    return await tourPlan(viewer);
  } catch {
    if (!active()) return;
    recovering();
    await afterPaint();
    if (!active()) return;
    const { model, plan } = viewer;
    const route = await planInFrames(model, tourRooms(plan, model), active);
    if (route) routes.set(model, Promise.resolve(route));
    return route;
  }
}

// The gallery places the same house on a raised plot. Door IDs and the
// compiler's world coordinates supply the transformation, including height.
function houseMove(from, to) {
  const entrance = (model) =>
    model.entrances.find((e) => /^(House\/)?door@/.test(e.id));
  const a = entrance(from),
    b = entrance(to);
  if (!a || !b) return;
  return {
    house: b.id.startsWith("House/") ? "House" : undefined,
    shift: (p) => ({
      ...p,
      x: p.x + (b.x - a.x),
      y: p.y + (b.y - a.y),
      z: p.z + (b.z - a.z),
    }),
  };
}

// Keep the exact eye direction and tread height. Outdoors the new lawn
// can be lower, or a gate, pool or parked car can occupy this spot.
export function moveWalker(walker, from, to, walkingMode) {
  const move = houseMove(from, to);
  if (!move) return;
  const point = move.shift(walker);
  const world = new WalkWorld(to);
  world.walking = walkingMode;
  function at(x, y) {
    if (!world.inYard(x, y)) return;
    const z = world.floorAt(x, y, point.z);
    if (
      !Number.isFinite(z) ||
      Math.abs(z - point.z) > 600 ||
      !world.clear(x, y, z) ||
      world.eyesIn(x, y, z)
    )
      return;
    return { walker: { ...point, x, y, z }, plan: move.house };
  }
  const same = at(point.x, point.y);
  if (same) return same;
  for (let distance = 100; distance <= 6000; distance += 100) {
    const count = Math.ceil((2 * Math.PI * distance) / 200);
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * i) / count;
      const spot = at(
        point.x + distance * Math.cos(angle),
        point.y + distance * Math.sin(angle),
      );
      if (spot) return spot;
    }
  }
}

// Once indoors we can keep the entire checked itinerary, including its
// timing and bearings. Changing the scenery must not change the room order.
export function moveItinerary(route, from, to) {
  const move = houseMove(from, to);
  if (!move) return;
  const { house, shift } = move;
  return {
    ...route,
    start: {
      ...shift(route.start),
      house,
    },
    legs: route.legs.map((leg) => ({ ...leg, points: leg.points.map(shift) })),
  };
}

// Only the exterior approach needs a new route. Keep the existing scene
// running while planning it, without loading a second WebGL renderer.
export async function planApproach(source) {
  const data = await planRoute({ source });
  if (!data.legs.length)
    throw Error("Could not find an entrance for this plot.");
  return data;
}

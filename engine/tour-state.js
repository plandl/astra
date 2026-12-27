import { tourRooms } from "./compositions.js";

// One local worker for this page. Its synchronous route solver replies in
// submission order. Keep the result for as long as its exact model exists.
const routes = new WeakMap();
const pending = [];
let worker;
export function startPlanner() {
  if (worker) return;
  worker = new Worker("./route-worker.js");
  worker.onmessage = ({ data }) => pending.shift().resolve(data);
  worker.onerror = () => {
    worker.terminate();
    worker = undefined;
    for (const job of pending.splice(0))
      job.reject(Error("Unable to plan the walk."));
  };
}
function planRoute(input) {
  return new Promise((resolve, reject) => {
    startPlanner();
    worker.postMessage(input);
    pending.push({ resolve, reject });
  });
}
export function tourPlan({ model, plan }) {
  if (!routes.has(model)) {
    const route = planRoute({
      model: { ...model, solids: model.solids.map(({ parts, ...s }) => s) },
      rooms: tourRooms(plan),
    });
    routes.set(model, route);
    route.catch(() => routes.delete(model));
  }
  return routes.get(model);
}

// The gallery places the same house on a raised plot. Door IDs and the
// compiler's world coordinates supply the transformation, including height.
function entrance(model) {
  return model.entrances.find((e) => /^(House\/)?door@/.test(e.id));
}

// Once indoors we can keep the entire checked itinerary, including its
// timing and bearings. Changing the scenery must not change the room order.
export function moveItinerary(route, from, to) {
  const a = entrance(from),
    b = entrance(to);
  if (!a || !b) return;
  const shift = (p) => ({
    ...p,
    x: p.x + b.x - a.x,
    y: p.y + b.y - a.y,
    z: p.z + b.z - a.z,
  });
  return {
    ...route,
    start: {
      ...shift(route.start),
      house: b.id.startsWith("House/") ? "House" : undefined,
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

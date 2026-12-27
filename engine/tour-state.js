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
export function planApproach(source) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("./route-worker.js");
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.legs.length) resolve(data);
      else reject(Error("Could not find an entrance for this plot."));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(Error("Unable to prepare the new approach."));
    };
    worker.postMessage({ source });
  });
}

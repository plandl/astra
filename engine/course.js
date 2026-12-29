import { Vector3 } from "three";

// An entry point only qualifies if the door is directly ahead. WalkWorld
// sometimes supplies a fallback view of a facade with no usable entrance.
export function threshold(model, spot) {
  const x = Math.cos(spot.heading),
    y = Math.sin(spot.heading);
  for (const e of model.entrances) {
    const dx = e.x - spot.x,
      dy = e.y - spot.y,
      distance = dx * x + dy * y;
    if (distance < 1400 || distance > 5300 || Math.abs(dx * y - dy * x) > 1)
      continue;
    return { x: e.x - e.out.x * 1050, y: e.y - e.out.y * 1050 };
  }
}

// A gate is the first threshold on a plot. For manual Walk, continue
// through the house door when both are in line. On a winding approach fly
// to a clear spot on the door's own axis. Never steer through obstructions.
export function walkEntry(model, world) {
  const spot = world.entrance();
  if (!spot) return;
  const fallback = { spot, entry: threshold(model, spot) };
  if (!model.entrances.some((e) => e.id.startsWith("gate@"))) return fallback;
  const door = model.entrances.find((e) => e.id.includes("/door@"));
  if (!door) return fallback;
  const { x, y, out } = door;
  const entry = { x: x - out.x * 1050, y: y - out.y * 1050 };
  const clear = (start) => {
    const end = world.move(start, entry.x - start.x, entry.y - start.y);
    return (
      Math.hypot(end.x - entry.x, end.y - entry.y) < 1 &&
      !world.outdoors(end.x, end.y, end.z)
    );
  };
  const dx = spot.x - x,
    dy = spot.y - y;
  if (
    Math.abs(dx * out.y - dy * out.x) < 1 &&
    dx * out.x + dy * out.y > 0 &&
    Math.cos(spot.heading) * out.x + Math.sin(spot.heading) * out.y < -0.999 &&
    clear(spot)
  )
    return { spot, entry };
  const house = door.id.split("/")[0];
  for (let d = 5000; d >= 1400; d -= 150) {
    const a = x + out.x * d,
      b = y + out.y * d;
    const z = world.standAt(a, b, model.groundStorey ?? 0);
    if (z === undefined || !world.outdoors(a, b, z)) continue;
    const start = {
      x: a,
      y: b,
      z,
      heading: Math.atan2(-out.y, -out.x) || 0,
      pitch: 0,
      house,
    };
    if (clear(start)) return { spot: start, entry };
  }
  return fallback;
}

export function arc(from, to, focus, roof) {
  const a = from.clone().sub(focus),
    b = to.clone().sub(focus);
  const angle = Math.atan2(a.y, a.x);
  const turn = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  const start = Math.hypot(a.x, a.y),
    end = Math.hypot(b.x, b.y);
  const climb =
    Math.max(0, roof + 2 - (from.z + to.z) / 2) *
    Math.min(1, Math.abs(turn) / 1.65);
  return (t) => {
    const theta = angle + t * turn;
    const rise = Math.sin(Math.PI * t) ** 2;
    const radius = start + (end - start) * t;
    return new Vector3(
      focus.x + radius * Math.cos(theta),
      focus.y + radius * Math.sin(theta),
      from.z +
        (to.z - from.z) * t +
        rise * (climb + Math.min(3, radius * 0.09)),
    );
  };
}

// The compiler typically lists the widest gate first. Keep the pedestrian
// entrance first for both Walk and the tour without changing the source.
export function walkingEntrances(model) {
  const entrances = [...model.entrances].sort(
    (a, b) =>
      Number(a.id.startsWith("gate@") && a.width >= 3000) -
      Number(b.id.startsWith("gate@") && b.width >= 3000),
  );
  return entrances;
}

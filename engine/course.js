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

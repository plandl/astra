// Visual planting for a stand-alone plan. All coordinates are in the
// compiler's oriented world. Do not borrow the demo house's entrance.
export function planting(model) {
  const { min, max } = model.bounds;
  const left = min.x / 1000,
    right = max.x / 1000,
    front = min.y / 1000,
    back = max.y / 1000;
  const cx = (left + right) / 2,
    cy = (front + back) / 2,
    w = right - left,
    d = back - front;
  const approaches = model.entrances.map(({ x, y, width, out }) => ({
    x: x / 1000,
    y: y / 1000,
    r: width / 2000 + 0.6,
    out,
  }));
  const clear = (x, y, r = 0) =>
    approaches.every((p) => {
      const dx = x - p.x,
        dy = y - p.y;
      return (
        dx * p.out.x + dy * p.out.y < -r ||
        Math.abs(dx * p.out.y - dy * p.out.x) > p.r + r
      );
    });
  const beds = [];
  // Fit short runs either side of a door, terrace or garage access.
  function border(start, end, constant, vertical) {
    const count = Math.ceil((end - start) / 0.4),
      pitch = (end - start) / count;
    let from;
    for (let i = 0; i <= count; i++) {
      const v = start + (i + 0.5) * pitch;
      const free =
        i < count &&
        (vertical ? clear(constant, v, 0.65) : clear(v, constant, 0.65));
      if (free) from ??= i;
      if (!free && from !== undefined) {
        const span = (i - from) * pitch;
        const middle = start + ((i + from) * pitch) / 2;
        if (span > 0.78)
          beds.push(
            vertical
              ? [constant, middle, 1.08, span]
              : [middle, constant, span, 1.08],
          );
        from = undefined;
      }
    }
  }
  for (const y of [front - 0.63, back + 0.63]) border(left, right, y, false);
  for (const x of [left - 0.63, right + 0.63]) border(front, back, x, true);
  return {
    cx,
    cy,
    w,
    d,
    beds,
    clear,
    inside: (x, y) => x > left && x < right && y > front && y < back,
  };
}

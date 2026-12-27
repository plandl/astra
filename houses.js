import catalog from "./houses/index.json" with { type: "json" };
export { catalog };
export function houseSource(site, plot) {
  if (plot) return JSON.stringify(site);
  return JSON.stringify({
    version: site.version,
    "plan:House": site["plan:House"],
  });
}

export const configurations = [false, true].flatMap((mirror) =>
  [0, 90, 180, 270].map((rotate) => ({ rotate, mirror })),
);

export function plotIndex({ rotate, mirror }) {
  return rotate / 90 + (mirror ? 4 : 0);
}

// The placed building turns about the centre of its outer walls and
// terraces. PlanDL measures the corner in whole mm, including an odd span.
export function placedPlot(garden, house, state) {
  const key = "building:" + house.name;
  const original = garden[key];
  if (!original?.at) throw Error("This plot needs a placed house to turn.");
  const { minX, maxX, minY, maxY } = house.bounds;
  const shift = state.rotate % 180 ? (maxX - minX - (maxY - minY)) / 2 : 0;
  const [x, y] = original.at;
  const anchor = original.anchor ?? "bottom_left";
  const at = [
    Math.round(x + (anchor.endsWith("right") ? -shift : shift)),
    Math.round(y + (anchor.startsWith("top") ? shift : -shift)),
  ];
  // Mirror before rotating, including a turn already written in the file.
  const rotate =
    (360 + state.rotate + (state.mirror ? -1 : 1) * (original.rotate ?? 0)) %
    360;
  const mirror = !!original.mirror !== state.mirror;
  return { ...garden, [key]: { ...original, at, rotate, mirror } };
}

// Millimetres, in the published examples' coordinate systems. The same
// cameras are applied to both renderers and all three styles.
export const reviews = {
  christmas: [
    "barn-loft",
    [6450, -18150, 4270],
    [2280, -3250, 4180],
    "outside",
    undefined,
    56,
  ],
  shower: [
    "shower-shapes",
    [1250, 5390, 1330],
    [1990, 7230, 1000],
    "top",
    undefined,
    83,
  ],
  quadrant: [
    "shower-shapes",
    [4250, 5400, 1410],
    [2980, 7190, 965],
    "top",
    undefined,
    72,
  ],
  pentagon: [
    "shower-shapes",
    [9350, 5400, 1380],
    [7950, 7250, 960],
    "top",
    undefined,
    72,
  ],
  walkin: [
    "shower-shapes",
    [4510, 2350, 1390],
    [3190, 440, 950],
    "top",
    undefined,
    75,
  ],
  chimney: ["fireplaces", [4950, 1150, 9850], [2600, 4125, 7500]],
  washer: ["", [1630, 2410, 1020], [625, 1950, 435], "top", "Ground"],
  threshold: ["court-house", [1930, 1900, 1090], [2720, 1175, 85]],
  hearth: ["court-house", [2580, 8740, 1420], [4430, 8350, 870]],
  cooker: [
    "court-house",
    [6380, 2030, 1510],
    [8150, 1350, 1150],
    "outside",
    undefined,
    66,
  ],
  sink: [
    "court-house",
    [5370, 1510, 1570],
    [5900, 385, 925],
    "outside",
    undefined,
    49,
  ],
  worktop: [
    "barn-loft",
    [1290, 6870, 1560],
    [215, 5790, 920],
    "outside",
    undefined,
    58,
  ],
  dishwasher: [
    "kitchen-furniture",
    [1950, 5560, 1530],
    [345, 6280, 860],
    "top",
  ],
  neighbours: [
    "sauna-pool-garage",
    [26500, -20000, 29500],
    [10000, 14000, 1200],
  ],
  driveway: ["sauna-pool-garage", [5100, -5100, 1800], [4200, 0, 900]],
  vehicle: ["carport", [300, 6640, 1640], [4140, 9200, 940]],
  tailgate: ["carport", [790, 13250, 2050], [4190, 10200, 990]],
  taillights: ["carport", [4430, 15000, 1370], [4250, 12200, 920]],
  bonnet: ["carport", [3820, 4800, 2210], [4250, 7880, 1000]],
  pavement: ["sauna-pool-garage", [12500, -6500, 1900], [11900, -800, 1180]],
  pool: ["sauna-pool-garage", [17700, 26600, 4200], [12800, 22200, 0]],
  loungers: ["sauna-pool-garage", [16700, 21000, 1480], [14400, 18500, 360]],
  trees: ["garden-plants", [6500, 1200, 2450], [3950, 8500, 3200]],
  gate: ["garden-plants", [10800, -4300, 1600], [9150, 0, 1060]],
  canopy: ["garden-plants", [20400, 1500, 2400], [15400, 10300, 3400]],
  entrance: ["", [5000, -4500, 1550], [4800, 1500, 1350]],
  dining: ["", [4090, 7620, 1150], [2430, 9070, 640], "top", "Ground"],
};
export function reviewState(key) {
  if (!Object.hasOwn(reviews, key)) return;
  const [, position, target, look = "outside", storey, fov = 56] = reviews[key];
  const point = ([x, y, z]) => ({ x, y, z });
  return {
    mode: "3d",
    look,
    storey,
    camera: { position: point(position), target: point(target), fov },
  };
}

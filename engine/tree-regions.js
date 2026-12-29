import { CITIES } from "@plandl/3d";

// Visual planting palettes. The same random draw represents a small garden
// tree near a home and a taller, wilder species beyond the fence.
const palettes = {
  temperate: {
    garden: ["FRUIT", "DECIDUOUS", "BIRCH", "FRUIT", "DECIDUOUS", "CONIFER"],
    forest: [
      "DECIDUOUS",
      "BIRCH",
      "DECIDUOUS",
      "CONIFER",
      "DECIDUOUS",
      "CONIFER",
    ],
  },
  northern: {
    garden: ["BIRCH", "CONIFER", "BIRCH", "DECIDUOUS", "CONIFER"],
    forest: ["CONIFER", "CONIFER", "CONIFER", "BIRCH"],
  },
  foothills: {
    garden: ["FRUIT", "FRUIT", "BIRCH", "CONIFER", "FRUIT", "DECIDUOUS"],
    forest: ["CONIFER", "CONIFER", "BIRCH", "CONIFER", "DECIDUOUS"],
  },
  coastal: {
    garden: ["CYPRESS", "PALM", "EVERGREEN", "CYPRESS", "FRUIT", "PINE"],
    forest: ["PINE", "CYPRESS", "PINE", "EVERGREEN", "EVERGREEN"],
  },
  oasis: {
    garden: ["PALM", "PALM", "EVERGREEN", "PALM", "CYPRESS"],
    forest: ["PALM", "EVERGREEN", "PALM", "PALM", "EVERGREEN"],
  },
  tropical: {
    garden: ["PALM", "EVERGREEN", "PALM", "EVERGREEN", "PALM"],
    forest: ["EVERGREEN", "EVERGREEN", "PALM", "EVERGREEN", "EVERGREEN"],
  },
};
const cities = new Map();
for (const [region, names] of Object.entries({
  northern: ["Reykjavík", "Helsinki", "Moscow", "Vancouver"],
  foothills: ["Almaty", "Denver", "Tashkent", "Mexico City"],
  coastal: [
    "Los Angeles",
    "Lisbon",
    "Madrid",
    "Rome",
    "Istanbul",
    "Cape Town",
    "Perth",
    "Sydney",
    "Auckland",
    "Buenos Aires",
  ],
  oasis: ["Cairo", "Dubai"],
  tropical: [
    "Honolulu",
    "São Paulo",
    "Lagos",
    "Nairobi",
    "Mumbai",
    "Bangkok",
    "Singapore",
  ],
}))
  for (const name of names) cities.set(name, region);

export function treeRegion(place) {
  if (!place) return "temperate";
  let { city, latitude, longitude } = place;
  if (!city || city === "custom") {
    // A point typed beside a listed city should give the same result.
    const scale = Math.cos((latitude * Math.PI) / 180);
    city = CITIES.find(
      (p) =>
        Math.hypot(latitude - p.latitude, scale * (longitude - p.longitude)) <
        1,
    )?.name;
  }
  if (cities.has(city)) return cities.get(city);
  if (city && city !== "custom") return "temperate";
  const lat = Math.abs(latitude);
  if (lat >= 55) return "northern";
  if (lat < 24) return "tropical";
  if (latitude > 15 && latitude < 34 && longitude > -15 && longitude < 60)
    return "oasis";
  return lat < 38 ? "coastal" : "temperate";
}

export function treeKind(region, setting, draw) {
  const options = palettes[region][setting];
  return options[Math.floor(draw * options.length)];
}

export function localTree(tree, region) {
  const type = treeKind(region, tree.setting, tree.draw);
  const start = {
    PALM: 0.57,
    CYPRESS: 0.14,
    PINE: 0.57,
    FRUIT: 0.25,
    EVERGREEN: 0.33,
  }[type];
  return { ...tree, type, base: start ? tree.h * start : tree.base };
}

export function dropsLeaves(type) {
  return type === "DECIDUOUS" || type === "BIRCH" || type === "FRUIT";
}

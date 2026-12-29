import { fireplaceParts } from "./fireplace.js";
import { wardrobeParts } from "./wardrobe.js";
import { benchParts } from "./bench.js";
import { deskParts } from "./desks.js";
import { washerParts } from "./washer.js";
import { kitchenParts } from "./kitchen.js";
import { vehicleParts } from "./vehicles.js";
import { houseplantParts } from "./houseplants.js";
import { entryMatParts } from "./entry-mat.js";
import { loungerParts } from "./lounger.js";
import { bathroomParts } from "./bathroom.js";
import { cabinetParts, applianceParts } from "./casework.js";
import {
  bedside,
  bedding,
  officeChair,
  stool,
  cotParts,
  seating,
} from "./upholstery.js";
import {
  mirrorParts,
  mediaParts,
  accessories,
  fixtureTrim,
} from "./fittings.js";
// Recut the visible parts only. The compiler's footprints, clearances and
// walk collision model stay unchanged. Work along the long axis after rotation.
function slice(part, a, b) {
  const points = part.footprint;
  const range = (k) =>
    Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  const key = range("x") > range("y") ? "x" : "y";
  const low = Math.min(...points.map((p) => p[key])),
    span = range(key);
  return {
    ...part,
    footprint: points.map((p) => ({
      ...p,
      [key]: low + span * a + (p[key] - low) * (b - a),
    })),
  };
}
function round(part, radius) {
  return { ...part, form: { shape: "rounded", radius } };
}
function oval(part) {
  const points = part.footprint;
  function axis(k) {
    const min = Math.min(...points.map((p) => p[k])),
      max = Math.max(...points.map((p) => p[k]));
    return [(min + max) / 2, (max - min) / 2];
  }
  const [x, w] = axis("x"),
    [y, h] = axis("y");
  return {
    ...part,
    form: { shape: "round" },
    footprint: Array.from({ length: 40 }, (_, i) => ({
      x: x + w * Math.cos((i * Math.PI) / 20),
      y: y + h * Math.sin((i * Math.PI) / 20),
    })),
  };
}
function flutes(part, n, step) {
  return Array.from({ length: n }, (_, i) => {
    const height = step * Math.min(i, n - 1 - i);
    return round(
      { ...slice(part, i / n, (i + 1) / n), top: part.top + height },
      24,
    );
  });
}
// The first edge faces the table. Loft across the width so each section
// can lean back and wrap forward at the shoulders without moving the chair.
function diningChair(s, deco, country) {
  const [frontLeft, frontRight, backRight, backLeft] = s.footprint;
  // A tight bounding box also keeps the projected backrest shadow behind the seat.
  const halfway = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const floor = s.bottom;
  const seat = s.parts[0];
  // Stop the seat inside the backrest. Its rear face meets the rail below
  // the seat and only starts wrapping forward above the cushion.
  const cushion = seat.footprint.map((p, i) => {
    if (i < 2) return p;
    const front = seat.footprint[3 - i];
    return {
      x: p.x + (front.x - p.x) * 0.112,
      y: p.y + (front.y - p.y) * 0.112,
    };
  });
  const fabric = country ? "linen" : "soft";
  const frame = deco ? "metal" : country ? "wood" : "dark";
  const parts = [
    ...s.parts.slice(1, 5).map((leg) => ({
      ...oval(leg),
      material: frame,
      top: floor + 365,
      form: { shape: "round", taper: 1.26 },
    })),
    round(
      { ...seat, material: frame, bottom: floor + 348, top: floor + 386 },
      14,
    ),
    round(
      {
        ...seat,
        footprint: cushion,
        material: fabric,
        bottom: floor + 378,
        top: floor + 465,
      },
      39,
    ),
  ];
  // Normalised depth and height of a softly rounded, reclined cushion.
  const profile = [
    [0.23, 0],
    [0.73, 0],
    [0.94, 0.025],
    [1, 0.08],
    [1, 0.92],
    [0.94, 0.975],
    [0.73, 1],
    [0.26, 1],
    [0.06, 0.978],
    [0, 0.92],
    [0, 0.08],
    [0.06, 0.025],
  ];
  const height = deco ? 410 : country ? 435 : 385;
  const steps = deco ? 60 : 24;
  const sections = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      v = (15 + 420 * t) / 450;
    const side = (2 * v - 1) ** 2;
    const curl = side * (country ? 0.033 : deco ? 0.025 : 0.068);
    const edge = Math.max(0, 1 - Math.min(t, 1 - t) * 18);
    // Shallow channels in one continuous upholstered back.
    const seam = deco ? 0.011 * Math.pow(Math.cos(5 * Math.PI * t), 12) : 0;
    const ring = profile.map(([u, w]) => {
      const rise = Math.max(0, (w - 0.2) / 0.8);
      // Wrap the whole section, including its base. Varying the wrap
      // with height reverses the recline at the shoulders.
      const frontLean = deco ? 0.103 : country ? 0.089 : 0.097;
      const lean = (frontLean * (1 - u) + 0.032 * u) * rise - curl;
      const depth =
        0.8 +
        0.166 * u +
        lean +
        ((deco ? 0.018 : 0.03) * edge + seam) * (1 - 2 * u);
      const crown = (deco ? 0.085 : country ? 0.07 : 0.12) * side;
      return [2 * depth - 1, 0.025 * edge + w * (1 - crown - 0.05 * edge)];
    });
    return { v, ring };
  });
  parts.push({
    material: fabric,
    bottom: floor + 377,
    top: floor + 434 + height,
    footprint: [
      halfway(frontLeft, backLeft),
      backLeft,
      backRight,
      halfway(frontRight, backRight),
    ],
    form: { shape: "loft", sections },
  });
  if (country) {
    const back = s.parts[5];
    for (const start of [0, 0.915])
      parts.push(
        round(
          {
            ...slice(back, start, start + 0.085),
            bottom: floor + 378,
            top: floor + 869,
          },
          10,
        ),
      );
    parts.push(round({ ...back, bottom: floor + 844, top: floor + 890 }, 11));
  }
  return parts;
}

export function furnitureParts(s, style) {
  const parts = s.parts;
  if (s.kind === "mat") return entryMatParts(s, style);
  if (!parts || s.kind !== "furniture" || !style) return parts;
  if (s.material === "car" && !s.open) return vehicleParts(s, style);
  if (s.material === "potted") return houseplantParts(s, style);
  if (s.fire) return fireplaceParts(s, style);
  if (s.desk) return deskParts(s, style);
  if (s.washer) return washerParts(s, style);
  if (s.kitchen) return kitchenParts(s, style);
  if (s.bench) return benchParts(s, style);
  if (s.wardrobe) return wardrobeParts(s, style);
  if (s.lounger) return loungerParts(s, style);
  if (s.footprint.length === 4 && parts.length) {
    if (s.material === "mirror") return mirrorParts(s, style);
    if (s.id.includes(":nightstand:")) return bedside(s, style);
    if (s.id.includes(":bench:"))
      return benchParts({ ...s, bench: true }, style);
    if (s.id.includes(":chair:") && parts.length === 5) return stool(s, style);
    if (s.id.includes(":chair:") && parts.length > 6)
      return officeChair(s, style);
    if (s.fitting === "COT") return cotParts(s, style);
    if (s.fitting === "TV_STAND") return mediaParts(s, style);
    if (["SHOE_BENCH", "HOOKS", "HEATER", "PLANTER"].includes(s.fitting))
      return accessories(s, style);
    if (["CABINET", "WALL_CABINET", "ISLAND"].includes(s.fitting))
      return cabinetParts(s, style);
    if (["DISHWASHER", "FRIDGE"].includes(s.fitting))
      return applianceParts(s, style);
  }
  if (
    s.bathFixture ||
    ["BIDET", "TOILET", "BATHTUB", "SINK"].includes(s.fitting)
  ) {
    const result = bathroomParts(
      s.bathFixture ? s : { ...s, bathFixture: s.fitting },
      style,
    );
    return result === parts ? fixtureTrim(s, style) : result;
  }
  const deco = style === "Art Deco",
    country = style === "Country";
  if (
    s.id.includes(":chair:") &&
    parts.length === 6 &&
    s.footprint.length === 4
  )
    return diningChair(s, deco, country);
  const bed =
    s.material === "soft" && parts.some((p) => p.material === "linen");
  // The outline, apron and supports all belong to PlanDL.
  if (s.table)
    return parts.map((p) =>
      p.bottom >= s.top - 32
        ? p
        : {
            ...p,
            material: deco ? "metal" : country ? "wood" : "dark",
          },
    );
  const result = parts.flatMap((p) => {
    if (bed && p.material === "wood" && p.top - p.bottom > 600) {
      if (deco) return flutes({ ...p, material: "soft" }, 9, 65);
      if (country)
        return [
          ...Array.from({ length: 8 }, (_, j) =>
            round(slice(p, j / 8, (j + 1) / 8), 6),
          ),
          { ...p, bottom: p.top, top: p.top + 65 },
        ];
      return round({ ...p, top: p.top - 110 }, 20);
    }
    if (s.material === "soft" && p.material === "soft" && !bed) {
      const h = p.top - p.bottom;
      if (deco && h > 340 && h < 500) return flutes(p, 4, 12);
      if (country && h > 500) return round({ ...p, top: p.top + 75 }, 85);
      if (!country && !deco && h > 340)
        return round({ ...p, top: p.top - 70 }, 16);
      return round(p, deco ? 55 : country ? 44 : 14);
    }
    return p;
  });
  if (s.fitting === "BED" && s.footprint.length === 4)
    return bedding(s, style, result);
  if (
    s.fitting === "SOFA" ||
    s.fitting === "ARMCHAIR" ||
    s.id.includes(":wing:")
  )
    return seating(s, style, result);
  return result;
}

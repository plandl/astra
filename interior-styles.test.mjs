import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { diningModel } from "./engine/dining.js";
import { bathroomModel } from "./engine/bathroom.js";
import { furnitureParts } from "./engine/furniture.js";
import { designs } from "./engine/styles.js";
import { LOOKS } from "./engine/catalog.js";
import { houseSource } from "./houses.js";

function scene(source) {
  const { plan } = resolveSource(source);
  const raw = buildScene(plan),
    site = sitePlan(plan, raw);
  return siteFeatures(diningModel(bathroomModel(raw, site), site), site).solids;
}
function example(name) {
  return scene(readFileSync("examples/" + name + ".plandl.json", "utf8"));
}
const styles = Object.keys(designs);
const kitchen = example("kitchen-furniture");
test("interior shape changes without relying on paint, including attached furniture", () => {
  const seen = new Set();
  const solids = [
    ...kitchen,
    ...[
      "bedroom-furniture",
      "hall-furniture",
      "living-room-furniture",
      "bathroom-furniture",
      "basement-garage-house",
      "sauna-pool-garage",
    ].flatMap(example),
  ];
  for (const s of solids) {
    if (s.kind !== "furniture" || !s.parts?.length) continue;
    const type = s.fitting ?? s.id.split(":")[1];
    // Table outlines and supports belong to PlanDL. Wardrobe fronts are
    // separate articulated pieces checked in wardrobe.test.mjs.
    if (type === "BENCH" && !s.bench) continue; // Sauna tiers retain the PlanDL seat geometry.
    if (
      !type ||
      [
        "TREE",
        "BUSH",
        "FLOWERS",
        "BARBECUE",
        "POOL",
        "CAR",
        "trunk",
        "TABLE",
        "WARDROBE",
      ].includes(type)
    )
      continue;
    seen.add(type);
    const original = JSON.stringify(s);
    const shapes = styles.map((style) => {
      const parts = furnitureParts(s, style);
      for (const p of parts) {
        assert.ok(
          p.top > p.bottom && Object.hasOwn(LOOKS, p.material),
          type + " " + p.material,
        );
        assert.ok(
          p.footprint.length >= 3 &&
            p.footprint.every(({ x, y }) => Number.isFinite(x + y)),
          type,
        );
      }
      return JSON.stringify(
        parts.map(({ footprint, form, top, bottom }) => [
          footprint,
          form,
          top,
          bottom,
        ]),
      );
    });
    assert.equal(new Set(shapes).size, 3, type + " " + s.id);
    assert.equal(JSON.stringify(s), original);
  }
  for (const type of [
    "CABINET",
    "WALL_CABINET",
    "ISLAND",
    "DISHWASHER",
    "FRIDGE",
    "HEATER",
    "TV_STAND",
    "SHOE_BENCH",
    "HOOKS",
    "MIRROR",
    "COT",
    "BIDET",
    "chair",
    "nightstand",
    "bench",
  ])
    assert.ok(seen.has(type), type);
});

test("cabinet fronts pivot out into the room on each wall while shelves and stone stay stationary", () => {
  const site = JSON.parse(readFileSync("houses/barn-loft.plandl.json", "utf8"));
  const cabinets = [...kitchen, ...scene(houseSource(site, true))].filter((s) =>
    ["CABINET", "WALL_CABINET"].includes(s.fitting),
  );
  assert.ok(cabinets.some((s) => s.underSink));
  assert.ok(cabinets.some((s) => s.id.includes("/")));
  for (const s of cabinets) {
    const [a, , , b] = s.footprint;
    let hinges;
    for (const style of styles) {
      const parts = furnitureParts(s, style);
      assert.deepEqual(
        parts.filter((p) => p.material === "stone" && p.top === s.top),
        s.parts.filter((p) => p.material === "stone"),
      );
      const leaves = [
        ...new Set(parts.map((p) => p.cabinetDoor).filter(Boolean)),
      ];
      assert.ok(leaves.length);
      if (hinges) assert.deepEqual(leaves, hinges);
      hinges = leaves;
      for (const leaf of leaves) {
        const fronts = parts.filter((p) => p.cabinetDoor === leaf);
        assert.ok(fronts.length > 1);
        const { hinge, angle } = leaf;
        // Compare the opened centre of the panel with the static hinge along the room normal.
        const points = fronts[0].footprint;
        const x = (points[0].x + points[2].x) / 2 - hinge.x;
        const y = (points[0].y + points[2].y) / 2 - hinge.y;
        const dx = x * Math.cos(angle) - y * Math.sin(angle),
          dy = x * Math.sin(angle) + y * Math.cos(angle);
        assert.ok(dx * (b.x - a.x) + dy * (b.y - a.y) > 0, s.id);
      }
    }
  }
});

test("Coat hooks, hangers, shoes and upholstery fit the PlanDL hall furniture in all three styles", () => {
  for (const item of example("hall-furniture").filter((s) =>
    ["SHOE_BENCH", "HOOKS"].includes(s.fitting),
  )) {
    const [a, b, , d] = item.footprint;
    for (const style of styles) {
      const parts = furnitureParts(item, style);
      assert.equal(furnitureParts(item), item.parts);
      assert.ok(parts.some((p) => p.form?.shape === "loft"));
      if (item.fitting === "HOOKS")
        assert.ok(parts.some((p) => p.form?.shape === "hose"));
      else
        assert.equal(
          parts.filter((p) => p.form?.shape === "loft").length,
          item.parts.filter((p) => p.form?.radius === 30).length * 3,
        );
      for (const p of parts) {
        assert.ok(p.top <= item.top && p.bottom >= item.bottom);
        for (const q of p.footprint)
          for (const end of [b, d]) {
            const x = end.x - a.x,
              y = end.y - a.y;
            const t = ((q.x - a.x) * x + (q.y - a.y) * y) / (x * x + y * y);
            assert.ok(
              t >= -1e-5 && t <= 1.00001,
              item.fitting + " " + style + " " + p.material + " " + t,
            );
          }
      }
    }
  }
});

test("the same TV hardware sits on three different media cabinets", () => {
  const stand = example("living-room-furniture").find(
    (s) => s.fitting === "TV_STAND",
  );
  const parts = styles.map((style) => furnitureParts(stand, style));
  const hardware = parts.map((p) => p.filter((b) => b.bottom >= stand.top));
  assert.ok(hardware[0].length > 10);
  for (const set of hardware.slice(1)) assert.deepEqual(set, hardware[0]);
  assert.equal(
    new Set(
      parts.map((p) => JSON.stringify(p.filter((b) => b.bottom < stand.top))),
    ).size,
    3,
  );
});

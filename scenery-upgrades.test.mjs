import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { CITIES } from "@plandl/3d";
import { buildScene } from "./engine/scene.js";
import { orientedSource } from "./engine/orientation.js";
import { siteFeatures } from "./engine/site-features.js";
import { sitePlan } from "./engine/site-plan.js";
import { surroundings, disposeScenery } from "./engine/surroundings.js";
import { treeRegion, localTree, dropsLeaves } from "./engine/tree-regions.js";
import { isCarport, carportFrame } from "./engine/roof-joinery.js";
import { outlet, roofRuns } from "./engine/rainwater.js";
import { configurations } from "./houses.js";

test("upper landing names never change the roof or porch in any orientation", () => {
  const source = readFileSync("examples/turret-house.plandl.json", "utf8");
  for (const state of configurations) {
    const exterior = (text) => {
      const { plan } = resolveSource(orientedSource(text, state));
      assert.deepEqual(
        plan.diagnostics.filter((d) => d.severity !== "advice"),
        [],
      );
      const raw = buildScene(plan);
      const model = siteFeatures(raw, plan);
      assert.equal(model.storeys.length, 2);
      assert.equal(Math.round(plan.totalArea / 100000), 1105);
      assert.equal(model.bounds.max.z, raw.bounds.max.z);
      const parts = model.solids.filter(
        (s) => s.kind === "roof" || s.id.startsWith("railing@"),
      );
      assert.ok(parts.some((s) => s.surfaces?.length));
      assert.ok(parts.some((s) => s.id.startsWith("railing@")));
      return parts;
    };
    assert.deepEqual(
      exterior(source.replaceAll("LandingCorner", "Tower")),
      exterior(source),
    );
  }
});

function plot(id) {
  const { plan } = resolveSource(
    readFileSync("houses/" + id + ".plandl.json", "utf8"),
  );
  const scene = buildScene(plan),
    site = sitePlan(plan, scene);
  return { site, model: siteFeatures(scene, site) };
}
test("flat, shed and gabled carports have fitted beams and style-specific trim", () => {
  for (const id of ["fern-cottage", "sky-terrace", "glassfront-house"]) {
    const {
      model: { solids },
    } = plot(id);
    const roof = solids.find(isCarport);
    const signatures = new Set();
    for (const style of ["Modern", "Art Deco", "Country"]) {
      const parts = carportFrame(roof, solids, style);
      assert.ok(
        parts.length >= 2 &&
          parts.every(
            (p) =>
              p.positions.length >= 108 && p.positions.every(Number.isFinite),
          ),
      );
      signatures.add(
        parts.map((p) => [p.material, p.positions.length]).join("/"),
      );
    }
    assert.equal(signatures.size, 3);
    if (roof.surfaces)
      assert.ok(
        roofRuns(roof).some((e) => !e.ridge && outlet(e, roof, solids)),
      );
  }
});
test("cities and nearby coordinates choose the same trees, with a different mix for gardens and woods", () => {
  assert.equal(
    new Set(CITIES.map((city) => treeRegion({ ...city, city: city.name })))
      .size,
    6,
  );
  for (const city of CITIES) {
    const region = treeRegion({ ...city, city: city.name });
    assert.equal(treeRegion({ ...city, city: "custom" }), region);
    for (const setting of ["garden", "forest"])
      for (let i = 0; i < 21; i++) {
        const t = localTree({ setting, draw: i / 21, base: 2, h: 6 }, region);
        assert.ok(t.type && t.base > 0 && t.base < t.h);
        if (region === "tropical") assert.equal(dropsLeaves(t.type), false);
      }
  }
});
test("changing climates leaves plot geometry, authored species and planting positions alone", () => {
  const { plan: site } = resolveSource(
    JSON.stringify({
      version: "1.0",
      "plot:Garden": {
        points: [
          [0, 0],
          [30000, 0],
          [30000, 25000],
          [0, 25000],
        ],
        beyond: "neighbour",
        "tree:1": { type: "birch", at: [8500, 7500], width: 3500 },
      },
    }),
  );
  const model = siteFeatures(buildScene(site), site);
  assert.equal(model.trees[0].type, "BIRCH");
  const authored = structuredClone(model.trees);
  const scene = surroundings(site, "Modern", model, "foothills");
  const homes = scene.children.filter((c) => c.userData.neighbour);
  const initial = scene.leafSources.slice();
  assert.ok(initial.some((t) => t.type === "FRUIT"));
  scene.plant("tropical");
  const positions = (trees) =>
    trees.map(({ x, y, z, h, r }) => [x, y, z, h, r]);
  assert.deepEqual(positions(scene.leafSources), positions(initial));
  assert.ok(
    scene.leafSources.every((t) => ["EVERGREEN", "PALM"].includes(t.type)),
  );
  assert.ok(homes.length > 0 && homes.every((h) => h.parent === scene));
  scene.plant("foothills");
  assert.deepEqual(scene.leafSources, initial);
  assert.deepEqual(model.trees, authored);
  disposeScenery(scene);
});

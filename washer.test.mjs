import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { batches } from "./engine/geometry.js";
import { furnitureParts } from "./engine/furniture.js";

test("the washer door faces the room inside its compiled footprint on all four walls", () => {
  const walls = new Set();
  for (const file of [
    "house.json",
    "houses/barn-loft.plandl.json",
    "examples/kitchen-furniture.plandl.json",
    "examples/terrace.plandl.json",
  ]) {
    const { plan } = resolveSource(readFileSync(file, "utf8"));
    const model = buildScene(plan);
    const { solids } = siteFeatures(model, sitePlan(plan, model));
    for (const s of solids.filter((s) => s.washer)) {
      const [a, b, , d] = s.footprint;
      walls.add([Math.sign(d.x - a.x), Math.sign(d.y - a.y)].join());
      const original = structuredClone(s);
      assert.equal(furnitureParts(s), s.parts);
      const sizes = new Set();
      for (const style of ["Modern", "Art Deco", "Country"]) {
        const groups = batches({ solids: [s] }, style, true);
        const lens = groups.find((g) => g.material === "smoked");
        assert.ok(lens);
        const local = (p, x, y) =>
          ((x - a.x) * (p.x - a.x) + (y - a.y) * (p.y - a.y)) /
          ((p.x - a.x) ** 2 + (p.y - a.y) ** 2);
        const edges = [];
        for (const g of groups) {
          for (let i = 0; i < g.positions.length; i += 3) {
            const x = g.positions[i] * 1000,
              y = g.positions[i + 1] * 1000,
              z = g.positions[i + 2] * 1000;
            const u = local(b, x, y),
              v = local(d, x, y);
            assert.ok(u >= -1e-5 && u <= 1.00001 && v >= -1e-5 && v <= 1.00001);
            assert.ok(z >= s.bottom - 1e-5 && z <= s.top + 1e-5);
            if (g === lens) {
              assert.ok(v > 0.95);
              edges.push(v);
            }
          }
        }
        assert.ok(Math.max(...edges) - Math.min(...edges) > 0.01);
        const lip = furnitureParts(s, style).find(
          (p) => p.material === "dark" && p.form?.shape === "lathe",
        );
        sizes.add(lip.top - lip.bottom);
      }
      assert.equal(sizes.size, 3);
      assert.deepEqual(s, original);
    }
  }
  assert.equal(walls.size, 4);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { siteFeatures } from "./engine/site-features.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";

for (const narrow of [false, true]) {
  test(
    (narrow ? "rotated narrow desk" : "pedestal desk") +
      " and vanity retain PlanDL dimensions and contents",
    () => {
      const source = JSON.parse(
        readFileSync("examples/bedroom-furniture.plandl.json", "utf8"),
      );
      if (narrow)
        Object.assign(source["plan:House"]["room:Child"].desk, {
          width: 800,
          rotate: 5,
        });
      const { plan } = resolveSource(JSON.stringify(source, null, 2));
      assert.deepEqual(plan.diagnostics, []);
      const { solids } = siteFeatures(buildScene(plan), plan);
      const desks = solids.filter((s) => s.desk);
      assert.equal(desks.length, 2);
      assert.ok(
        desks.some((s) =>
          solids.some((other) => other.id === s.id + ":mirror"),
        ),
      );
      assert.ok(desks.some((s) => s.parts.some((p) => p.bottom >= s.top)));
      for (const s of desks) {
        const original = structuredClone(s.parts);
        const items = original.filter((p) => p.bottom >= s.top);
        const shapes = new Set();
        for (const style of ["Modern", "Art Deco", "Country"]) {
          const parts = furnitureParts(s, style);
          const body = parts.filter((p) => p.bottom < s.top);
          assert.deepEqual(
            parts.filter((p) => p.bottom >= s.top),
            items,
          );
          assert.equal(Math.min(...body.map((p) => p.bottom)), s.bottom);
          assert.equal(Math.max(...body.map((p) => p.top)), s.top);
          shapes.add(
            JSON.stringify(body.map((p) => [p.footprint, p.bottom, p.top])),
          );
          for (const layer of batches({ solids: [s] }, style)) {
            assert.ok(
              layer.positions.length && layer.positions.every(Number.isFinite),
            );
            assert.ok(layer.normals.every(Number.isFinite));
          }
        }
        assert.equal(shapes.size, 3);
        assert.deepEqual(furnitureParts(s), original);
      }
    },
  );
}

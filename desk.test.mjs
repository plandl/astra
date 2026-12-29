import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { siteFeatures } from "./engine/site-features.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";
import { orientedSource } from "./engine/orientation.js";
import { configurations } from "./houses.js";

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
        const hasLamp = items.at(-1)?.material === "linen";
        const accessories = hasLamp ? items.slice(0, -5) : items;
        const shapes = new Set();
        for (const style of ["Modern", "Art Deco", "Country"]) {
          const parts = furnitureParts(s, style);
          const body = parts.filter((p) => p.bottom < s.top);
          const contents = parts.filter((p) => p.bottom >= s.top);
          assert.deepEqual(contents.slice(0, accessories.length), accessories);
          assert.equal(contents.length > accessories.length, hasLamp);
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

test("desk lamps change shape and stay inside the compiler's slot after every turn and reflection", () => {
  const source = readFileSync("examples/bedroom-furniture.plandl.json", "utf8");
  for (const state of configurations) {
    const { plan } = resolveSource(orientedSource(source, state));
    const { solids } = siteFeatures(buildScene(plan), plan);
    const desk = solids.find(
      (s) => s.desk && s.parts.at(-1).material === "linen",
    );
    const original = desk.parts.slice(-5);
    const slot = original.flatMap((p) => p.footprint);
    const count = desk.parts.filter((p) => p.bottom >= desk.top).length - 5;
    const silhouettes = new Set();
    for (const style of ["Modern", "Art Deco", "Country"]) {
      const lamp = furnitureParts(desk, style)
        .filter((p) => p.bottom >= desk.top)
        .slice(count);
      assert.equal(lamp[0].bottom, desk.top);
      assert.ok(lamp.some((p) => p.material === "linen"));
      assert.ok(lamp.every((p) => p.top <= desk.top + 420 && p.top > p.bottom));
      for (const axis of ["x", "y"]) {
        const low = Math.min(...slot.map((p) => p[axis]));
        const high = Math.max(...slot.map((p) => p[axis]));
        for (const p of lamp.flatMap((part) => part.footprint))
          assert.ok(p[axis] >= low - 1 && p[axis] <= high + 1);
      }
      silhouettes.add(
        JSON.stringify(lamp.map((p) => [p.footprint, p.bottom, p.top])),
      );
    }
    assert.equal(silhouettes.size, 3);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";

const { plan } = resolveSource(
  readFileSync("houses/atrium-house.plandl.json", "utf8"),
);
const model = buildScene(plan);
const site = sitePlan(plan, model);
const { solids } = siteFeatures(model, site);
function bench(tiered) {
  const f = site.furniture.find(
    (f) => f.type === "BENCH" && !!f.tiers === tiered,
  );
  return solids.find((s) => s.id === f.prefix + "furniture@" + f.location.line);
}
const porch = bench(false);
const styles = ["Modern", "Art Deco", "Country"];

test("BENCH changes seat and support geometry while preserving sauna tiers and Basic", () => {
  const sauna = bench(true);
  const original = structuredClone(porch);
  assert.ok(porch.bench);
  assert.ok(!sauna.bench);
  assert.equal(furnitureParts(porch), porch.parts);
  const seats = [],
    feet = [];
  for (const style of styles) {
    const parts = furnitureParts(porch, style);
    const geometry = parts.map(({ material, ...shape }) => shape);
    seats.push(JSON.stringify(geometry.filter((p) => p.top === porch.top)));
    feet.push(
      JSON.stringify(geometry.filter((p) => p.bottom === porch.bottom)),
    );
    assert.deepEqual(furnitureParts(sauna, style), sauna.parts);
  }
  assert.equal(new Set(seats).size, 3);
  assert.equal(new Set(feet).size, 3);
  assert.deepEqual(porch, original);
});

test("short, long and mirrored porch benches follow the specified seat height and footprint", () => {
  for (const [w, depth, sign] of [
    [600, 350, 1],
    [2600, 600, -1],
  ]) {
    const point = (u, v) => ({
      x: 12000 + u * 0.8 - sign * v * 0.6,
      y: 9500 + u * 0.6 + sign * v * 0.8,
    });
    const placed = {
      ...porch,
      footprint: [point(0, 0), point(w, 0), point(w, depth), point(0, depth)],
    };
    for (const style of styles) {
      const low = [Infinity, Infinity, Infinity],
        high = [-Infinity, -Infinity, -Infinity];
      for (const { positions, normals } of batches(
        { solids: [placed] },
        style,
      )) {
        assert.ok(normals.every(Number.isFinite));
        for (let i = 0; i < positions.length; i += 3) {
          const x = positions[i] * 1000 - 12000,
            y = positions[i + 1] * 1000 - 9500;
          const local = [
            0.8 * x + 0.6 * y,
            sign * (0.8 * y - 0.6 * x),
            positions[i + 2] * 1000,
          ];
          for (let j = 0; j < 3; j++) {
            low[j] = Math.min(low[j], local[j]);
            high[j] = Math.max(high[j], local[j]);
          }
        }
      }
      for (const [actual, expected] of [
        [low, [0, 0, porch.bottom]],
        [high, [w, depth, porch.top]],
      ]) {
        for (const [axis, limit] of expected.entries())
          assert.ok(Math.abs(actual[axis] - limit) < 1e-5);
      }
    }
  }
});

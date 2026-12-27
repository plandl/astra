import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { cooktopZones, sinkBowl } from "@plandl/core/geometry";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";
import { houseSource } from "./houses.js";

const styles = ["Modern", "Art Deco", "Country"];
function kitchen(source) {
  const { plan } = resolveSource(source);
  const model = buildScene(plan);
  return siteFeatures(model, sitePlan(plan, model)).solids.filter(
    (s) => s.kitchen,
  );
}
const example = kitchen(
  readFileSync("examples/kitchen-furniture.plandl.json", "utf8"),
);

test("built-in ovens keep plain stone tops when a separate cooktop supplies the zones", () => {
  const plain = example.find((s) => s.kitchen === "OVEN" && !s.hob);
  const separate = example.find((s) => s.kitchen === "COOKTOP");
  const combined = example.find((s) => s.kitchen === "OVEN" && s.hob);
  for (const style of styles) {
    const oven = furnitureParts(plain, style);
    assert.ok(oven.every((p) => p.top <= plain.top));
    assert.ok(oven.includes(plain.parts.find((p) => p.material === "stone")));
    for (const s of [separate, combined]) {
      const parts = furnitureParts(s, style);
      const zones = parts.filter((p) =>
        style === "Country"
          ? p.material === "copper" && p.form?.shape === "round"
          : p.form?.shape === "rim",
      );
      assert.equal(
        zones.length,
        cooktopZones(600, 600).length * (style === "Art Deco" ? 2 : 1),
      );
      assert.equal(
        parts.some((p) => p.material === "smoked"),
        s === combined,
      );
    }
  }
});

test("kitchen taps face into their cutouts including the reversed island sink", () => {
  const sinks = example.filter((s) => s.kitchen === "SINK");
  assert.equal(sinks.length, 3); // Exclude bathroom and utility fixtures.
  assert.equal(sinks.filter((s) => s.reversed).length, 1);
  for (const s of sinks) {
    const [a, b, , d] = s.footprint;
    const depth = Math.hypot(d.x - a.x, d.y - a.y);
    const hole = sinkBowl(Math.hypot(b.x - a.x, b.y - a.y), depth);
    const local = (p) => {
      const v = ((p.x - a.x) * (d.x - a.x) + (p.y - a.y) * (d.y - a.y)) / depth;
      return s.reversed ? depth - v : v;
    };
    const lips = new Set();
    for (const style of styles) {
      const parts = furnitureParts(s, style);
      const path = parts.find((p) => p.form?.shape === "hose").form.knots;
      assert.ok(local(path[0]) > 0 && local(path[0]) < hole.d0);
      assert.ok(Math.abs(local(path.at(-1)) - (hole.d0 + hole.d1) / 2) < 1e-6);
      const rim = parts.find(
        (p) => p.form?.shape === "rim" && p.bottom === s.top,
      );
      lips.add(rim.top);
      assert.deepEqual(
        parts.filter((p) => p.material === "stone"),
        s.parts.filter((p) => p.material === "stone"),
      );
    }
    assert.equal(lips.size, 3);
  }
});

test("Court House keeps its kitchen footprint and hood height with and without the plot", () => {
  const source = JSON.parse(
    readFileSync("houses/court-house.plandl.json", "utf8"),
  );
  for (const plot of [false, true]) {
    const solids = kitchen(houseSource(source, plot));
    assert.deepEqual(solids.map((s) => s.kitchen).sort(), [
      "HOOD",
      "OVEN",
      "SINK",
    ]);
    for (const s of solids) {
      const original = structuredClone(s);
      assert.equal(furnitureParts(s), s.parts);
      const profiles = new Set();
      for (const style of styles) {
        const parts = furnitureParts(s, style);
        profiles.add(JSON.stringify(parts.map((p) => [p.bottom, p.top])));
        const groups = batches({ solids: [s] }, style, true);
        for (const g of groups) {
          assert.ok(
            g.positions.length > 0 && g.positions.every(Number.isFinite),
          );
          assert.equal(g.normals.length, g.positions.length);
          assert.ok(g.normals.every(Number.isFinite));
        }
        if (s.kitchen === "HOOD") {
          assert.equal(Math.min(...parts.map((p) => p.bottom)), s.bottom);
          assert.equal(Math.max(...parts.map((p) => p.top)), s.top);
        }
      }
      assert.equal(profiles.size, 3);
      assert.deepEqual(s, original);
    }
  }
});

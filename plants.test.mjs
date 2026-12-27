import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { pottedPlantType } from "@plandl/core/geometry";
import { buildScene } from "./engine/scene.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";
import { houseSource } from "./houses.js";

const styles = ["Modern", "Art Deco", "Country"];
const { plan } = resolveSource(
  readFileSync("examples/indoor-plants.plandl.json", "utf8"),
);
const plants = (plan) =>
  buildScene(plan).solids.filter((s) => s.material === "potted");

test("each plant type gets three pot and blade shapes without moving stems or flowers", () => {
  const species = new Set();
  for (const s of plants(plan)) {
    const item = plan.furniture.find(
      (f) => s.id === "furniture@" + f.location.line,
    );
    species.add(pottedPlantType(item));
    const original = structuredClone(s.parts);
    const pots = new Set(),
      blades = new Set();
    for (const style of styles) {
      const parts = furnitureParts(s, style);
      const end = parts.findIndex((p) => p.material === "compost");
      assert.ok(end > 0);
      pots.add(
        JSON.stringify(
          parts.slice(0, end).map((p) => [p.footprint, p.top, p.form]),
        ),
      );
      const plant = parts.slice(end);
      let firstBlade;
      assert.equal(plant.length, original.length - 2);
      for (const [i, p] of plant.entries()) {
        const source = original[i + 2];
        assert.equal(p.material, source.material);
        assert.deepEqual(p.footprint, source.footprint);
        assert.equal(p.bottom, source.bottom);
        assert.equal(p.top, source.top);
        const sections = p.form?.sections;
        if (sections?.length === 4 || sections?.length === 7) {
          firstBlade ??= sections;
          assert.deepEqual(sections[0], source.form.sections[0]);
          assert.deepEqual(sections.at(-1), source.form.sections.at(-1));
        } else assert.deepEqual(p, source);
      }
      blades.add(JSON.stringify(firstBlade));
    }
    assert.equal(pots.size, 3);
    assert.equal(blades.size, 3);
    assert.deepEqual(furnitureParts(s), original);
  }
  assert.deepEqual(species, new Set(["PALM", "FLOWERING", "UPRIGHT", "LEAFY"]));
});

test("pots fit the compiled rim and extend from a raised plot floor to its soil", () => {
  const house = JSON.parse(
    readFileSync("houses/fern-cottage.plandl.json", "utf8"),
  );
  const solids = plants(resolveSource(houseSource(house, true)).plan);
  assert.ok(solids.some((s) => s.bottom > 0));
  for (const style of styles) {
    for (const s of solids) {
      const [base, rim, soil] = s.parts;
      const p = rim.footprint[0],
        q = rim.footprint[rim.footprint.length / 2];
      const x = (p.x + q.x) / 2,
        y = (p.y + q.y) / 2,
        radius = Math.max(
          ...rim.footprint.map((v) => Math.hypot(v.x - x, v.y - y)),
        );
      let bottom = base.bottom;
      for (const part of furnitureParts(s, style)) {
        if (part.material === "compost") break;
        assert.equal(part.bottom, bottom);
        assert.ok(part.top > part.bottom);
        bottom = part.top;
        const scale = Math.max(1, part.form.taper);
        for (const point of part.footprint)
          assert.ok(
            Math.hypot(point.x - x, point.y - y) * scale <= radius + 1e-6,
          );
      }
      assert.equal(bottom, soil.bottom);
    }
    for (const b of batches({ solids }, style)) {
      assert.ok(b.positions.length > 0 && b.positions.every(Number.isFinite));
      assert.ok(b.normals.every(Number.isFinite));
    }
  }
});

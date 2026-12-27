import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";
import { LOOKS } from "./engine/catalog.js";

const { plan } = resolveSource(
  readFileSync("houses/fern-cottage.plandl.json", "utf8"),
);
const mat = buildScene(plan).solids.find((s) => s.kind === "mat");
const styles = ["Modern", "Art Deco", "Country"];

test("the three entrance mats change silhouette and retain the compiled mat for Basic", () => {
  const original = structuredClone(mat);
  const silhouettes = styles.map((style) => {
    const parts = furnitureParts(mat, style);
    assert.deepEqual(parts, furnitureParts(mat, style));
    assert.ok(parts.every((p) => LOOKS[p.material] && p.top > p.bottom));
    return JSON.stringify(parts.find((p) => p.bottom === mat.bottom).footprint);
  });
  assert.equal(new Set(silhouettes).size, 3);
  assert.deepEqual(mat, original);
  assert.equal(furnitureParts(mat), mat.parts);
});

test("all entrance mat meshes respect rotated, mirrored and compact placements", () => {
  for (const [width, depth, angle, mirror] of [
    [900, 450, Math.PI / 2, 1],
    [450, 350, 0.4, -1],
  ]) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const point = (u, v) => ({
      x: 5000 + u * c - mirror * v * s,
      y: 7500 + u * s + mirror * v * c,
    });
    const placed = {
      ...mat,
      footprint: [
        point(0, 0),
        point(width, 0),
        point(width, depth),
        point(0, depth),
      ],
    };
    for (const style of styles) {
      const mesh = batches({ solids: [placed] }, style);
      const vertices = mesh.flatMap((b) => b.positions);
      assert.ok(vertices.length && vertices.every(Number.isFinite));
      assert.ok(mesh.every((b) => b.normals.every(Number.isFinite)));
      const z = [];
      for (let i = 0; i < vertices.length; i += 3) {
        const x = vertices[i] * 1000 - 5000,
          y = vertices[i + 1] * 1000 - 7500;
        const u = x * c + y * s,
          v = mirror * (y * c - x * s);
        assert.ok(u >= -1e-6 && u <= width + 1e-6);
        assert.ok(v >= -1e-6 && v <= depth + 1e-6);
        z.push(vertices[i + 2] * 1000);
      }
      assert.equal(Math.min(...z), placed.bottom);
      assert.equal(Math.max(...z), placed.top);
    }
  }
});

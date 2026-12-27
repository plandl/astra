import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Mesh, MeshStandardMaterial } from "three";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { batches } from "./engine/geometry.js";
import { isStack, stackParts } from "./engine/chimney.js";
import { changeRoof, roofPose } from "./engine/roof-transition.js";

test("Barn Loft chimney profiles change shape without shifting the flue or the roof cut", () => {
  const { plan } = resolveSource(
    readFileSync("houses/barn-loft.plandl.json", "utf8"),
  );
  const solids = buildScene(plan).solids.filter(isStack);
  assert.ok(solids.some((s) => s.id.endsWith(":pot")));
  const profiles = new Set();
  const center = (pts) =>
    ["x", "y"].map((k) =>
      Math.round(pts.reduce((sum, p) => sum + p[k], 0) / pts.length),
    );
  for (const style of ["Modern", "Art Deco", "Country"]) {
    const groups = batches({ solids }, style);
    assert.ok(groups.length);
    assert.ok(
      groups.every(
        (b) =>
          b.stack &&
          b.ceiling &&
          b.phase === "roof" &&
          b.positions.every(Number.isFinite),
      ),
    );
    const profile = [];
    for (const s of solids) {
      const parts = stackParts(s, style);
      let z = s.bottom;
      for (const part of parts) {
        assert.equal(part.bottom, z);
        assert.ok(part.top > z);
        assert.deepEqual(center(part.footprint), center(s.footprint));
        z = part.top;
        profile.push([z, part.footprint]);
      }
      assert.equal(z, s.top);
    }
    profiles.add(JSON.stringify(profile));
  }
  assert.equal(profiles.size, 3);
});

test("reversing a roof lift continues from the same pose and restores cutaway materials after each frame", () => {
  const material = new MeshStandardMaterial();
  const ghost = new MeshStandardMaterial();
  const mesh = new Mesh(undefined, material);
  const frames = [];
  const v = {
    model: {},
    options: { roof: true },
    motion: { matches: false },
    materials: new Map([["roof", material]]),
    buckets: [{ mesh, ceiling: true, material: "roof" }],
    render() {},
    drawScene() {
      frames.push({ lift: mesh.position.z, opacity: mesh.material.opacity });
    },
  };
  changeRoof(v, false);
  v.options.roof = false;
  mesh.material = ghost;
  v.roofTransition.draw(0);
  assert.deepEqual(frames.at(-1), { lift: 0, opacity: 1 });
  v.roofTransition.draw(590);
  const half = frames.at(-1);
  assert.deepEqual(half, roofPose(0.5));
  assert.ok(half.lift > 0 && half.opacity > 0 && half.opacity < 1);
  assert.equal(mesh.material, ghost);
  assert.equal(mesh.position.z, 0);
  changeRoof(v, true);
  v.options.roof = true;
  mesh.material = material;
  v.roofTransition.draw(600);
  assert.deepEqual(frames.at(-1), half);
  v.roofTransition.draw(1800);
  assert.equal(v.roofTransition, undefined);
  assert.equal(mesh.material, material);
  assert.deepEqual(frames.at(-1), { lift: 0, opacity: 1 });
  v.motion.matches = true;
  changeRoof(v, false);
  assert.equal(v.roofTransition, undefined);
});

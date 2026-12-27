import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { seasonAt } from "@plandl/3d";
import { MeshBasicMaterial } from "three";
import { buildScene } from "./engine/scene.js";
import { SpruceLights } from "./engine/festive.js";

test("spruce ornaments follow the shared calendar, cut, style and motion settings", () => {
  const { plan } = resolveSource(
    readFileSync("houses/barn-loft.plandl.json", "utf8"),
  );
  const strings = buildScene(plan).festive;
  const original = structuredClone(strings);
  const greenery = new MeshBasicMaterial();
  const lights = new SpruceLights(greenery);
  lights.build(strings, "Modern");
  assert.equal(lights.spruces.length, 1);
  const [{ group, balls, halo }] = lights.spruces;
  assert.ok(balls.count > 10);
  const palettes = new Set();
  for (const style of ["Modern", "Art Deco", "Country"]) {
    lights.style(style);
    palettes.add(balls.instanceColor.array.slice(0, 12).join());
  }
  assert.equal(palettes.size, 3);
  for (const day of [328, 329, 359, 1, 25, 26, 180]) {
    lights.show(seasonAt(day, 51).festive, 1, 0, true);
    assert.equal(group.visible, day >= 329 || day <= 25);
  }
  lights.show(true, 1, -1, false);
  assert.equal(group.visible, false);
  lights.show(true, 0, 0, true);
  assert.equal(group.visible, true);
  assert.equal(lights.frame(0, true), false);
  lights.show(true, 1, 0, true);
  assert.equal(lights.frame(0, false), false);
  const colors = halo.geometry.attributes.color.array;
  const still = colors.slice();
  lights.frame(3, false);
  assert.deepEqual(colors, still);
  assert.equal(lights.frame(3, true), true);
  assert.notDeepEqual(colors, still);
  lights.build([], "Modern");
  assert.equal(lights.spruces.length, 0);
  assert.equal(lights.group.children.length, 0);
  assert.deepEqual(strings, original);
  lights.dispose();
  greenery.dispose();
});

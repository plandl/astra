import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { Group, MeshBasicMaterial } from "three";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { buildScene } from "./engine/scene.js";
import { Interaction } from "./engine/interaction.js";
import { meshFor } from "./engine/geometry.js";
import { furnitureParts } from "./engine/furniture.js";
import { houseSource } from "./houses.js";

const styles = ["Modern", "Art Deco", "Country"];
const house = JSON.parse(
  readFileSync("houses/fern-cottage.plandl.json", "utf8"),
);
function wardrobes(plot) {
  const { plan } = resolveSource(houseSource(house, plot));
  const scene = buildScene(plan);
  return siteFeatures(scene, sitePlan(plan, scene)).solids.filter(
    (s) => s.wardrobe,
  );
}

test("wardrobes change panel profiles and pulls in place with and without a plot", () => {
  for (const plot of [false, true]) {
    const solids = wardrobes(plot);
    assert.ok(solids.some((s) => !s.open));
    assert.ok(solids.some((s) => s.open && s.hinge && s.grip));
    const original = structuredClone(solids);
    for (const s of solids) {
      const versions = styles.map((style) => furnitureParts(s, style));
      if (!s.open) {
        for (const parts of versions)
          assert.ok(
            parts.every((p, i) => p.footprint === s.parts[i].footprint),
          );
        continue;
      }
      const [a, b, , c] = s.footprint;
      const range = (q, dest) =>
        ((q.x - a.x) * (dest.x - a.x) + (q.y - a.y) * (dest.y - a.y)) /
        Math.hypot(dest.x - a.x, dest.y - a.y);
      const width = range(b, b),
        depth = range(c, c);
      for (const parts of versions) {
        for (const part of parts) {
          assert.ok(
            part.top > part.bottom &&
              part.bottom >= s.bottom &&
              part.top <= s.top,
          );
          for (const point of part.footprint) {
            assert.ok(
              range(point, b) >= -0.001 && range(point, b) <= width + 0.001,
            );
            assert.ok(
              range(point, c) >= -0.001 && range(point, c) <= depth + 25.001,
            );
          }
        }
        assert.ok(
          parts.some((p) => p.footprint.some((q) => range(q, c) > depth + 20)),
        );
      }
      const shapes = versions.map((parts) =>
        JSON.stringify(parts.map(({ material, ...shape }) => shape)),
      );
      assert.equal(new Set(shapes).size, 3);
    }
    assert.deepEqual(solids, original);
  }
});

test("style changes retain the moving leaf, its grip and angle and dispose old geometry", () => {
  const viewer = Object.assign(Object.create(Interaction.prototype), {
    styleName: "Modern",
    scene: new Group(),
    doors: [],
    gripMaterial: new MeshBasicMaterial(),
    meshOf: (material, data) => meshFor(new Map(), material, data),
  });
  viewer.buildDoors({ solids: wardrobes(false) });
  const door = viewer.doors[0];
  door.openness = 0.6;
  door.target = 1;
  viewer.poseDoor(door);
  const { leaf, grip } = door;
  const angle = leaf.rotation.z;
  assert.notEqual(angle, 0);
  for (const name of ["Art Deco", "Country", "Modern"]) {
    let disposed = 0;
    const old = door.meshes;
    for (const m of old)
      m.geometry.addEventListener("dispose", () => disposed++);
    viewer.styleName = name;
    viewer.restyleWardrobes();
    assert.equal(disposed, old.length);
    assert.equal(door.leaf, leaf);
    assert.equal(leaf.rotation.z, angle);
    assert.equal(door.grip, grip);
    assert.equal(grip.parent, leaf);
    assert.equal(door.target, 1);
    assert.equal(leaf.children.length, door.meshes.length + 1);
    assert.ok(
      door.meshes.every(
        (m) =>
          m.parent === leaf &&
          m.geometry.attributes.position.array.every(Number.isFinite),
      ),
    );
  }
  viewer.buildDoors({ solids: [] });
});

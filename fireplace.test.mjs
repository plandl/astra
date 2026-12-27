import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DoubleSide, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { basicFireplaces } from "./engine/chimney.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches, meshFor } from "./engine/geometry.js";
import { LOOKS, SEE_THROUGH } from "./engine/catalog.js";
import { houseSource } from "./houses.js";

const styles = ["Modern", "Art Deco", "Country"];
const scene = (source) => buildScene(resolveSource(source).plan);

// Cast from the room to the centre flame in the actual drawing direction,
// which is diagonal on a corner fire. A liner or a new trim must not mask it.
function checkOpening(s, parts) {
  const { light, flames } = s.fire;
  const [a, , c] = flames[1].footprint;
  const origin = new Vector3(light.x, light.y, light.z).multiplyScalar(0.001);
  const delta = new Vector3((a.x + c.x) / 2, (a.y + c.y) / 2, light.z)
    .multiplyScalar(0.001)
    .sub(origin);
  const ray = new Raycaster(
    origin,
    delta.clone().normalize(),
    0,
    delta.length(),
  );
  const glass = parts.find((p) => p.material === "glass");
  const fuel = parts.find((p) => p.material === "bark");
  const logs = new Raycaster(
    origin.clone().setZ((fuel.bottom + fuel.top) / 2000),
    delta.clone().normalize(),
    0,
    delta.length(),
  );
  const mat = new MeshBasicMaterial({ side: DoubleSide });
  for (const g of batches({ solids: [{ ...s, parts }] })) {
    assert.ok(LOOKS[g.material], g.material);
    assert.ok(
      g.positions.every(Number.isFinite) && g.normals.every(Number.isFinite),
    );
    const mesh = meshFor({ get: () => mat }, g.material, g);
    if (!SEE_THROUGH.has(g.material))
      assert.equal(
        ray.intersectObject(mesh).length,
        0,
        g.material + " obscures " + s.id,
      );
    if (glass && g.material !== "bark" && !SEE_THROUGH.has(g.material)) {
      assert.equal(
        logs.intersectObject(mesh).length,
        0,
        g.material + " hides the logs in " + s.id,
      );
    }
    mesh.geometry.dispose();
  }
  mat.dispose();
}

function checkFire(s) {
  const original = structuredClone(s);
  const basic = basicFireplaces({ solids: [s] }).solids[0];
  assert.equal(basic.fire, s.fire);
  assert.equal(furnitureParts(s), s.parts);
  const variants = [
    basic.parts,
    ...styles.map((style) => furnitureParts(s, style)),
  ];
  for (const parts of variants) {
    for (const p of parts) {
      assert.ok(p.bottom >= s.bottom && p.top <= s.top && p.bottom < p.top);
      for (const { x, y } of p.footprint)
        for (const k of ["x", "y"]) {
          const range = s.footprint.map((point) => point[k]);
          const v = k === "x" ? x : y;
          assert.ok(
            v >= Math.min(...range) - 0.01 && v <= Math.max(...range) + 0.01,
            s.id + " extends past hearth",
          );
        }
    }
    const fuel = s.parts.filter((p) => p.material === "bark");
    for (const p of fuel) assert.ok(parts.includes(p));
    const door = s.parts.find((p) => p.material === "glass");
    if (door) {
      const glass = parts.find((p) => p.material === "glass");
      assert.deepEqual(glass.footprint, door.footprint);
      assert.equal(glass.bottom, Math.min(...fuel.map((p) => p.bottom)));
      assert.equal(glass.top, door.top);
    }
    checkOpening(s, parts);
  }
  // Strip material names before comparing. Finishes need different shapes.
  assert.equal(
    new Set(
      variants.map((parts) =>
        JSON.stringify(parts.map(({ material, ...p }) => p)),
      ),
    ).size,
    4,
  );
  assert.deepEqual(s, original);
}

test("wall, stove and both corner fireplaces stay open across finishes", () => {
  const model = scene(readFileSync("examples/fireplaces.plandl.json", "utf8"));
  const fires = model.solids.filter((s) => s.fire);
  assert.equal(fires.length, 4);
  fires.forEach(checkFire);
});

test("fireplace trim follows the compiled gallery hearth on and off a plot", () => {
  for (const name of [
    "court-house",
    "library-lodge",
    "timber-hearth",
    "barn-loft",
    "three-wings",
  ]) {
    const house = JSON.parse(readFileSync("houses/" + name + ".plandl.json"));
    for (const plot of [false, true]) {
      const fire = scene(houseSource(house, plot)).solids.find((s) => s.fire);
      checkFire(fire);
    }
  }
});

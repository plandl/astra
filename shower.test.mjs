import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { houseSource } from "./houses.js";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { bathroomModel } from "./engine/bathroom.js";
import { furnitureParts } from "./engine/furniture.js";
import { batches } from "./engine/geometry.js";
import { designs } from "./engine/styles.js";

function showers(path, plot = false) {
  const text = readFileSync(path + ".plandl.json", "utf8");
  const { plan } = resolveSource(
    path.startsWith("houses/") ? houseSource(JSON.parse(text), plot) : text,
  );
  const model = buildScene(plan);
  const raw = model.solids.map((s) => s.parts);
  const styled = bathroomModel(model, sitePlan(plan, model));
  assert.ok(model.solids.every((s, i) => !s.shower && s.parts === raw[i]));
  return styled.solids.filter((s) => s.bathFixture === "SHOWER");
}

// Check the rendered mesh, including the flexible hose and rolled fittings.
// A bounding box alone would miss parts protruding through a curved door.
function checkTray(s, style) {
  const tray = s.parts[0].footprint;
  const edges = tray.map((a, i) => {
    const b = tray[(i + 1) % tray.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const offset = (x, y) =>
      ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / length;
    const inside = Math.sign(
      tray.reduce((sum, p) => sum + offset(p.x, p.y), 0),
    );
    return (x, y) => offset(x, y) * inside >= -0.01;
  });
  const groups = batches({ solids: [s] }, style);
  for (const { positions, normals, material } of groups) {
    assert.equal(positions.length, normals.length);
    assert.ok(normals.every(Number.isFinite));
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] * 1000,
        y = positions[i + 1] * 1000,
        z = positions[i + 2] * 1000;
      if (
        !(
          z >= s.parts[0].bottom - 0.01 &&
          z <= s.top + 0.01 &&
          edges.every((inside) => inside(x, y))
        )
      )
        assert.fail([s.id, style, material, x, y, z].join(" "));
    }
  }
}

test("all shower profiles and mirrored trays keep their fittings inside the compiled footprint", () => {
  const fixtures = showers("examples/shower-shapes");
  assert.deepEqual(
    fixtures.map((s) => s.shower.shape),
    [undefined, "QUADRANT", "QUADRANT", "PENTAGON", "CORNER_ENTRY", "WALK_IN"],
  );
  for (const s of fixtures) {
    const compiled = structuredClone(s.parts);
    const profiles = new Set();
    for (const style of Object.keys(designs)) {
      const parts = furnitureParts(s, style);
      const glass = parts.filter((p) => p.material === "shower-glass");
      assert.ok(parts.some((p) => p.form?.shape === "hose"));
      assert.equal(parts.filter((p) => p.material === "shower-tile").length, 2);
      if (s.shower.shape === "QUADRANT") {
        assert.equal(glass.length, 3);
        assert.ok(glass[1].footprint.length > 4);
      }
      profiles.add(JSON.stringify(parts.map(({ material, ...p }) => p)));
      checkTray(s, style);
    }
    assert.equal(profiles.size, 3);
    assert.deepEqual(s.parts, compiled);
    assert.equal(furnitureParts(s), s.parts);
  }
});

test("both walk-in entry directions retain the compiler's fixed screen and opening", () => {
  for (const path of ["examples/changeset-after", "examples/shower-shapes"]) {
    const s = showers(path).find((s) => s.shower.shape === "WALK_IN");
    const original = s.parts.filter((p) => p.material === "glass");
    assert.equal(original.length, 1);
    for (const style of Object.keys(designs)) {
      const screen = furnitureParts(s, style).filter(
        (p) => p.material === "shower-glass",
      );
      assert.deepEqual(
        screen.map((p) => p.footprint),
        original.map((p) => p.footprint),
      );
      checkTray(s, style);
    }
  }
});

test("plain screens respect partitions and return around window sills on a plot", () => {
  const [niche] = showers("houses/sky-terrace");
  assert.equal(niche.shower.panes.length, 1);
  assert.ok(niche.shower.panes[0].door);
  for (const plot of [false, true]) {
    const [bath] = showers("houses/atrium-house", plot);
    assert.deepEqual(bath.shower.back, [[50, 800]]);
    const origin = bath.parts[0].footprint[0];
    const points = bath.shower.panes.flatMap((p) => p.footprint);
    assert.ok(points.every((p) => p.x - origin.x > 128 || p.y - origin.y > 68));
    assert.ok(points.some((p) => p.x - origin.x < 15 && p.y - origin.y < 100));
    checkTray(bath, "Art Deco");
  }
});

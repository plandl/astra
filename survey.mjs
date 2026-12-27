import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { resolveSource } from "@plandl/core";
import { buildScene, WalkWorld } from "@plandl/3d";
import { batches } from "./engine/geometry.js";
import { LOOKS } from "./engine/catalog.js";
import { bathroomModel } from "./engine/bathroom.js";
import { diningModel } from "./engine/dining.js";
import { layoutLights, lightingUniforms } from "./engine/lighting.js";
import { interior, wallPanels } from "./engine/interior.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { Matrix4, Vector3 } from "three";
import { arc, threshold } from "./engine/course.js";
import { loungerParts, recline } from "./engine/lounger.js";
import { designs } from "./engine/styles.js";

const read = (k) => fs.readFileSync("examples/" + k + ".json", "utf8");
const placed = JSON.parse(read("site-three-houses.placed"));
const styles = Object.keys(designs);
function scene(source) {
  const { plan } = resolveSource(source, (h) => placed[h]);
  assert.deepEqual(
    plan.diagnostics.filter((d) => d.severity === "error"),
    [],
  );
  const model = buildScene(plan),
    p = sitePlan(plan, model);
  return [p, siteFeatures(diningModel(bathroomModel(model, p), p), p)];
}
const frame = new Matrix4();
const finite = (data) => {
  for (const n of data)
    if (!Number.isFinite(n)) assert.fail("Non-finite geometry");
};
for (const k of Object.keys(JSON.parse(read("index")))) {
  test(k + " in every style", () => {
    const [p, m] = scene(read(k + ".plandl"));
    for (const l of layoutLights(p, m, frame)) finite(l.point.toArray());
    assert.equal(
      m.trees.length,
      p.furniture.filter((f) => f.type === "TREE").length,
    );
    for (const style of styles) {
      const trim = interior(p, m, frame, style, lightingUniforms([]));
      for (const mesh of trim.children)
        if (mesh.isInstancedMesh) finite(mesh.instanceMatrix.array);
      trim.dispose();
      const groups = batches(m, style);
      assert.ok(groups.length);
      for (const g of groups) {
        assert.ok(LOOKS[g.material], style + " " + g.material);
        assert.equal(g.positions.length % 9, 0);
        assert.equal(g.positions.length, g.normals.length);
        finite(g.positions);
        finite(g.normals);
        finite(g.plants);
        for (const chart of g.charts) finite(chart.uv);
      }
    }
  });
}
test("kitchen finish, room panels and entrance route", () => {
  const [p, m] = scene(fs.readFileSync("house.json", "utf8"));
  assert.ok(m.solids.some((s) => s.regions?.tiles.length));
  for (const style of styles)
    for (const room of ["KITCHEN", "BEDROOM", "BATHROOM", "UTILITY"])
      assert.equal(wallPanels(style, room), false);
  assert.deepEqual(
    styles.map((s) => wallPanels(s, "LIVING")),
    [false, true, true],
  );
  const w = new WalkWorld(m),
    spot = w.entrance(),
    target = threshold(m, spot);
  const end = w.move(spot, target.x - spot.x, target.y - spot.y);
  assert.ok(Math.hypot(end.x - target.x, end.y - target.y) < 100);
  const a = new Vector3(4, 2, 8),
    b = new Vector3(-6, -2, 2),
    path = arc(a, b, new Vector3(), 10);
  assert.ok(path(0).distanceTo(a) < 1e-6 && path(1).distanceTo(b) < 1e-6);
  assert.ok(path(0.5).z > 10);
});
test("openable gates and species in the garden", () => {
  const [p, m] = scene(read("garden-plants.plandl"));
  assert.equal(new Set(m.trees.map((t) => t.type)).size, 5);
  const gate = m.solids.find((s) => s.id.startsWith("gate@"));
  assert.ok(gate.open && gate.grip && gate.hinge);
  const w = new WalkWorld(m),
    e = m.entrances.find((e) => e.id === gate.id);
  w.shut(gate, true);
  assert.equal(w.clear(e.x, e.y, 0), false);
  w.shut(gate, false);
  assert.equal(w.clear(e.x, e.y, 0), true);
});
test("pool deck, coping and hinged lounger cushions", () => {
  const [, m] = scene(read("sauna-pool-garage.plandl"));
  assert.ok(
    m.solids.some((s) => s.material === "deck" && s.sides === "coping"),
  );
  assert.ok(
    m.solids
      .find((s) => s.material === "water")
      .parts.some((p) => p.material === "coping"),
  );
  const lounger = m.solids.find((s) => s.lounger);
  const counts = new Set();
  for (const style of styles) {
    const parts = loungerParts(lounger, style);
    counts.add(parts.length);
    const pad = parts.find((p) => p.hinge),
      { x, y, z, dx, dy } = pad.hinge;
    const g = {
      positions: [x, y, z, x + 0.5 * dx, y + 0.5 * dy, z],
      normals: [0, 0, 1, 0, 0, 1],
    };
    recline(g, 0, pad.hinge);
    assert.equal(g.positions[2], z);
    assert.ok(g.positions[5] > z + 0.2 && g.positions[5] < z + 0.35);
  }
  assert.equal(counts.size, 3);
});

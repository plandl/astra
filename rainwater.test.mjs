import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { catalog, houseSource } from "./houses.js";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { batches, meshFor } from "./engine/geometry.js";
import { movingParts, roofEnd } from "./engine/origami.js";
import { roofRuns, outlet, rainwater } from "./engine/rainwater.js";

function house(id, plot) {
  const site = JSON.parse(
    readFileSync("houses/" + id + ".plandl.json", "utf8"),
  );
  const { plan } = resolveSource(houseSource(site, plot));
  const model = buildScene(plan);
  return siteFeatures(model, sitePlan(plan, model));
}

test("gallery houses collect water on real eaves and drain down supported walls", () => {
  for (const { id } of catalog)
    for (const plot of [false, true]) {
      const { solids } = house(id, plot);
      const roofs = solids.filter(
        (s) => s.kind === "roof" && s.surfaces && /^(House\/)?roof:/.test(s.id),
      );
      const drops = roofs
        .flatMap((s) =>
          roofRuns(s)
            .filter((run) => !run.ridge)
            .map((run) => outlet(run, s, solids)),
        )
        .filter(Boolean);
      assert.ok(drops.length, id + " " + plot);
      for (const style of ["Modern", "Art Deco", "Country"]) {
        const detail = batches(
          { solids: roofs, context: solids, rainwaterOnly: true },
          style,
          true,
        );
        assert.ok(detail.length);
        assert.ok(
          detail.every((b) => b.phase === "roof" && b.ceiling && b.rainwater),
        );
        assert.ok(
          detail.every(
            (b) =>
              b.positions.every(Number.isFinite) &&
              b.normals.every(Number.isFinite),
          ),
        );
        assert.ok(detail.some((b) => b.pieces.some((p) => p.part.downpipe)));
      }
    }
});

test("a gable has two open channels and one common ridge, with style-specific profiles", () => {
  const { solids } = house("glassfront-house", false);
  const roof = solids.find((s) => s.id === "roof:0:0");
  const edges = roofRuns(roof);
  assert.equal(edges.filter((e) => e.ridge).length, 1);
  const eaves = edges.filter((e) => !e.ridge);
  assert.equal(eaves.length, 2);
  assert.deepEqual(eaves.map((e) => Math.sign(e.dy)).sort(), [-1, 1]);
  assert.ok(eaves.every((e) => outlet(e, roof, solids)));
  const profiles = new Set();
  for (const style of ["Modern", "Art Deco", "Country"]) {
    const parts = rainwater(roof, solids, style);
    profiles.add(parts.find((p) => !p.downpipe && !p.ridge).positions.length);
  }
  assert.equal(profiles.size, 3);
});

test("a window head and sill cannot support a pipe across the glazing", () => {
  const wall = {
    id: "wall",
    kind: "wall",
    sides: "outer-wall",
    footprint: [
      { x: 0, y: 400 },
      { x: 3000, y: 400 },
      { x: 3000, y: 680 },
      { x: 0, y: 680 },
    ],
    outdoors: [{ x: 1500, y: 400 }],
    bottom: 0,
    top: 2700,
    storey: 0,
  };
  const edge = { x: 0, y: 0, z: 2950, dx: 1, dy: 0, length: 3000 };
  const roof = { id: "roof:0:0" };
  assert.ok(outlet(edge, roof, [wall]));
  assert.equal(
    outlet(edge, roof, [
      { ...wall, top: 900 },
      { ...wall, bottom: 2100 },
    ]),
    undefined,
  );
});

test("roof animation hides pipes while folding and restores the complete detail exactly", () => {
  const model = house("barn-loft", false);
  const buckets = batches(
    {
      solids: model.solids.filter((s) => s.kind === "roof"),
      context: model.solids,
      rainwaterOnly: true,
    },
    "Country",
    true,
  ).map((b) => ({ ...b, mesh: meshFor(new Map(), b.material, b) }));
  const before = buckets.map((b) =>
    b.mesh.geometry.attributes.position.array.slice(),
  );
  const moving = movingParts({ model, buckets, doors: [] }, [], true);
  moving.draw(0.82);
  let pipes = 0;
  for (const { pieces, mesh } of buckets)
    for (const [i, p] of pieces.entries()) {
      if (!p.part.downpipe) continue;
      pipes++;
      const a = mesh.geometry.attributes.position.array;
      assert.ok(
        a
          .slice(p.start, pieces[i + 1]?.start ?? a.length)
          .every((x) => x === 0),
      );
    }
  assert.ok(pipes > 0);
  moving.draw(roofEnd);
  for (const [i, b] of buckets.entries())
    assert.deepEqual(b.mesh.geometry.attributes.position.array, before[i]);
  moving.dispose();
  for (const b of buckets) b.mesh.geometry.dispose();
});

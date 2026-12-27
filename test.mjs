import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "@plandl/3d";
import { evaluate } from "./sandbox.js";

test("example house compiles with a roof", () => {
  const { plan } = resolveSource(readFileSync("house.json", "utf8"));
  assert.deepEqual(plan.diagnostics, []);
  assert.ok(buildScene(plan).solids.some((s) => s.kind === "roof"));
});
const base = 'base("#aa3322",1.2,.95);';
test("seeded drawings are reproducible", async () => {
  const code = base + 'dot(rand()*512,0,5,"#ffffee88")';
  assert.deepEqual(await evaluate(code), await evaluate(code));
});
test("no host APIs", async () => {
  await evaluate(
    base +
      'if(typeof fetch!=="undefined"||typeof document!=="undefined"||typeof process!=="undefined")throw Error("Unexpected host access")',
  );
});
test("invalid colors, dimensions, empty tiles and unknown functions", async () => {
  for (const code of [
    "",
    base + 'rect(0,0,-1,2,"#ffbb00")',
    base + 'dot(2,1,NaN,"#112233")',
    'base("blue",1,.2)',
    base + "stripe()",
  ])
    await assert.rejects(evaluate(code));
});
test("bounded execution and recovery", async () => {
  await assert.rejects(evaluate("while(true){}"), /interrupted/);
  await assert.rejects(
    evaluate(base + 'while(true)dot(0,0,1,"#ffffff")'),
    /6000/,
  );
  assert.equal((await evaluate(base)).length, 1);
});

import { cliEnv, requireChatGPT } from "./generate.mjs";
import { interpret } from "./voice.js";
import { batches, meshFor } from "./engine/geometry.js";
import { surfaces } from "./engine/skins.js";
import { LOOKS } from "./engine/catalog.js";
import { Studio } from "./engine/renderer.js";

test("CLI authentication fails closed and removes API key configuration", () => {
  assert.deepEqual(
    cliEnv({
      PATH: "path",
      OPENAI_API_KEY: "test",
      OPENAI_BASE_URL: "test",
      CODEX_API_KEY: "test",
    }),
    { PATH: "path" },
  );
  requireChatGPT("Logged in using ChatGPT\n");
  for (const status of ["Logged in using an API key", "", "Not logged in"])
    assert.throws(() => requireChatGPT(status));
});
test("typed and spoken commands route to actions or semantic surfaces", () => {
  assert.equal(interpret("Walk inside.").action, "walk");
  assert.equal(interpret("Make the roof slate.").surface, "Roof");
  assert.equal(interpret("Make the interior walls blue").surface, "Interior");
  assert.equal(interpret("Glazed ceramic", "Tile").surface, "Tile");
});
test("scene batches preserve finite coordinates, UVs and the storey cut", () => {
  const model = buildScene(
    resolveSource(readFileSync("house.json", "utf8")).plan,
  );
  const layers = batches(model);
  assert.ok(layers.some((b) => b.ceiling));
  assert.deepEqual(new Set(layers.map((b) => b.storey)), new Set([0, 1]));
  for (const b of layers) {
    assert.ok(LOOKS[b.material]);
    const mesh = meshFor(new Map(), b.material, b);
    for (const attr of Object.values(mesh.geometry.attributes)) {
      assert.equal(attr.count, b.positions.length / 3);
      assert.ok(attr.array.every(Number.isFinite));
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  for (const keys of Object.values(surfaces))
    for (const key of keys) assert.ok(LOOKS[key]);
  for (const fn of [
    "show",
    "set",
    "startWalk",
    "walkOutside",
    "stopWalk",
    "setModelView",
    "setShading",
    "resetView",
    "setSkins",
    "dispose",
  ])
    assert.equal(typeof Studio.prototype[fn], "function");
});

import { orientPlan } from "@plandl/core";
import { Vector3 } from "three";
import { siteFrame } from "./engine/site.js";
import { designs } from "./engine/styles.js";
import { ornaments } from "./engine/ornaments.js";
import { phaseAt } from "./engine/assembly.js";

test("construction phases are monotonic and finish at the original coordinates", () => {
  for (const phase of ["base", "shell", "furnish", "roof"])
    for (const level of [0, 1]) {
      assert.equal(phaseAt(0, phase, level), 0);
      assert.equal(phaseAt(1, phase, level), 1);
      for (let i = 1; i <= 100; i++)
        assert.ok(
          phaseAt(i / 100, phase, level) >=
            phaseAt((i - 1) / 100, phase, level),
        );
    }
  assert.equal(phaseAt(0.4, "roof", 1), 0);
  assert.equal(phaseAt(0.5, "shell", 1), 1);
});
test("rotations and reflections keep the porch aligned and window trim local", () => {
  const raw = readFileSync("house.json", "utf8");
  for (const mirror of [false, true])
    for (let i = 0; i < 4; i++) {
      const model = buildScene(resolveSource(orientPlan(raw, i, mirror)).plan);
      const { local, matrix } = siteFrame(model),
        door = model.entrances[0];
      assert.ok(
        new Vector3(4.8, 1.5, 0)
          .applyMatrix4(matrix)
          .distanceTo(new Vector3(door.x / 1000, door.y / 1000, 0)) < 0.001,
      );
      const points = local.solids.flatMap((s) => s.footprint);
      assert.equal(Math.min(...points.map((p) => p.x)), -162);
      assert.equal(Math.max(...points.map((p) => p.x)), 9462);
    }
});
test("each style supplies a different set of architectural details", () => {
  const model = buildScene(
    resolveSource(readFileSync("house.json", "utf8")).plan,
  );
  const counts = Object.keys(designs).map((name) => {
    const trim = ornaments(model, name);
    return trim.children.reduce((sum, mesh) => sum + mesh.count, 0);
  });
  assert.equal(new Set(counts).size, 3);
  assert.ok(counts.every((n) => n > 0));
});

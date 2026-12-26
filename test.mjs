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

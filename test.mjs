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

import {
  layoutLights,
  lightingUniforms,
  updateLights,
} from "./engine/lighting.js";
import { furnitureParts } from "./engine/furniture.js";
import { project } from "./engine/shadows.js";

const sample = resolveSource(readFileSync("house.json", "utf8")).plan;
const home = buildScene(sample);
const frame = siteFrame(home).matrix;
test("room profiles include the open kitchen, two living pendants and eight bedside lamps", () => {
  const lights = layoutLights(sample, home, frame);
  assert.equal(new Set(lights.map((l) => l.key)).size, 24);
  for (const [type, count] of [
    ["LIVING", 2],
    ["BEDSIDE", 8],
    ["KITCHEN", 1],
    ["BEDROOM", 4],
  ])
    assert.equal(lights.filter((l) => l.type === type).length, count);
  for (const { bounds: b, point: p, floor, ceiling } of lights) {
    assert.ok(p.x > b.x && p.x < b.y && p.y > b.z && p.y < b.w);
    assert.ok(p.z > floor && p.z < ceiling);
  }
});
test("individual switches override the sun and respect floor cuts and walking", () => {
  const lamps = layoutLights(sample, home, frame).map((l) => ({
    ...l,
    group: {},
    shade: {},
  }));
  const upstairs = lamps.findIndex((l) => l.storey === 1);
  const mesh = { material: {} };
  const v = {
    lamps,
    lighting: lightingUniforms([]),
    switches: new Map(),
    spills: [{ mesh, lights: [lamps[0]] }],
  };
  updateLights(v, 1, 1, false);
  assert.ok(mesh.visible && lamps.every((l) => l.level === 1));
  v.switches.set(lamps[0].key, false);
  updateLights(v, 1, 0, false);
  assert.ok(!mesh.visible && lamps[1].level === 1);
  assert.equal(v.lighting.lampTint.value[upstairs].x, 0);
  v.switches.set(lamps[1].key, true);
  updateLights(v, 0, 1, true);
  assert.equal(v.lighting.windowGain.value, 0);
  assert.equal(lamps[1].level, 1);
  assert.equal(lamps[2].level, 0);
});
test("furniture silhouettes vary with the style and leave the compiler model intact", () => {
  const saved = JSON.stringify(home.solids);
  for (const id of [
    "furniture@38",
    "furniture@38:chair:0",
    "furniture@39",
    "furniture@22",
  ]) {
    const item = home.solids.find((s) => s.id === id);
    const shapes = Object.keys(designs).map((style) =>
      JSON.stringify(furnitureParts(item, style)),
    );
    assert.equal(new Set(shapes).size, 3);
  }
  for (const style of Object.keys(designs))
    for (const b of batches(home, style).filter((b) => b.phase === "furnish")) {
      assert.ok(
        b.positions.every(Number.isFinite) && b.normals.every(Number.isFinite),
      );
    }
  assert.equal(JSON.stringify(home.solids), saved);
});
test("different pendants project different dining table shadows within their room", () => {
  const lights = layoutLights(sample, home, frame);
  const table = home.solids.find((s) => s.id === "furniture@38").parts[0];
  const shadow = (l) => project(table, l, frame.clone().invert());
  const [a, b] = lights.filter((l) => l.type === "LIVING").map(shadow);
  assert.ok(a.length && b.length);
  assert.notDeepEqual(a, b);
  assert.deepEqual(shadow(lights.find((l) => l.type === "KITCHEN")), []);
});

test("all six dining chairs have padded seats and curved backs within the plan envelope", () => {
  const chairs = home.solids.filter((s) => s.id.includes(":chair:"));
  assert.equal(chairs.length, 6);
  for (const chair of chairs)
    for (const style of Object.keys(designs)) {
      const parts = furnitureParts(chair, style);
      const pad = parts.find((p) => p.top === chair.bottom + 465);
      assert.ok(
        ["soft", "linen"].includes(pad.material) && pad.top - pad.bottom >= 80,
      );
      const backs = parts.filter((p) => p.form?.shape === "loft");
      assert.equal(backs.length, style === "Art Deco" ? 7 : 1);
      for (const back of backs) {
        assert.ok(back.bottom < pad.top && back.top > pad.top + 340);
        for (const { v, ring } of back.form.sections) {
          assert.ok(v >= 0 && v <= 1);
          assert.ok(
            ring.every(([u, w]) => u >= 0 && u <= 1 && w >= 0 && w <= 1),
          );
        }
      }
    }
});

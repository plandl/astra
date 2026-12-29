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
import { Matrix4, Vector3 } from "three";
import { designs } from "./engine/styles.js";
import { elevations, exteriorWindows } from "./engine/details.js";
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
      const { plan } = resolveSource(orientPlan(raw, i, mirror));
      const model = buildScene(plan);
      const [entry] = elevations(plan, model).entries;
      const [door] = model.entrances;
      assert.deepEqual(entry.point(0), { x: door.x / 1000, y: door.y / 1000 });
      const porch = entry.point(1);
      assert.deepEqual(porch, {
        x: door.x / 1000 + door.out.x,
        y: door.y / 1000 + door.out.y,
      });
      const windows = exteriorWindows(plan, model);
      assert.ok(windows.length);
      for (const w of windows) {
        const footprint = model.solids.find((s) => s.id === w.id).footprint;
        const mid = w.point(0, w.glass);
        for (const axis of ["x", "y"]) {
          const coords = footprint.map((p) => p[axis]);
          assert.ok(
            Math.abs(
              mid[axis] * 1000 -
                (Math.min(...coords) + Math.max(...coords)) / 2,
            ) < 1,
          );
        }
      }
    }
});
test("each style supplies a different set of architectural details", () => {
  const model = buildScene(
    resolveSource(readFileSync("house.json", "utf8")).plan,
  );
  const counts = Object.keys(designs).map((name) => {
    const trim = ornaments(exteriorWindows(sample, model), name);
    return trim.children.reduce((sum, mesh) => sum + mesh.count, 0);
  });
  assert.equal(new Set(counts).size, 3);
  assert.ok(counts.every((n) => n > 0));
});

import {
  layoutLights,
  lightingUniforms,
  updateGlazing,
  updateLights,
} from "./engine/lighting.js";
import { furnitureParts } from "./engine/furniture.js";
import { project } from "./engine/shadows.js";

const sample = resolveSource(readFileSync("house.json", "utf8")).plan;
import { diningModel } from "./engine/dining.js";
const home = diningModel(buildScene(sample), sample);
const frame = new Matrix4();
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
  for (const [i, l] of lamps.entries()) {
    assert.equal(l.group.visible, l.type === "BEDSIDE");
    assert.ok(v.lighting.lampTint.value[i].x > 0);
  }
  v.options = { roof: true };
  updateLights(v, 1, 1, false);
  assert.ok(lamps.every((l) => l.group.visible));
  v.options.roof = false;
  v.switches.set(lamps[0].key, false);
  updateLights(v, 1, 0, false);
  assert.ok(!mesh.visible && lamps[1].level === 1);
  assert.equal(v.lighting.lampTint.value[0].x, 0);
  assert.equal(v.lighting.lampTint.value[upstairs].x, 0);
  v.switches.set(lamps[1].key, true);
  updateLights(v, 0, 1, true);
  assert.ok(lamps.every((l) => l.group.visible));
  assert.equal(lamps[1].level, 1);
  assert.equal(lamps[2].level, 0);
});

test("glass follows the camera through a lit window, including Walk", () => {
  const lamp = layoutLights(sample, home, frame)[0];
  const position = lamp.point.clone();
  const v = {
    camera: { position },
    plan: sample,
    model: home,
    materials: new Map([
      ["pane", {}],
      ["glass", {}],
    ]),
    lighting: lightingUniforms([]),
    windowDusk: 1,
  };
  updateGlazing(v);
  assert.equal(v.lighting.windowGain.value, 0);
  for (const m of v.materials.values()) assert.equal(m.opacity, 0.19);
  position.z = home.bounds.max.z / 1000 + 1;
  updateGlazing(v);
  assert.ok(v.lighting.windowGain.value > 0);
  const night = v.materials.get("pane").opacity;
  assert.ok(night > 0.19 && night < 0.22);
  assert.equal(v.materials.get("pane").emissiveIntensity, 0);
  v.windowDusk = 0;
  updateGlazing(v);
  for (const m of v.materials.values())
    assert.ok(m.opacity > night && m.opacity < 0.32);
  v.isWalking = true;
  v.walking = { arriving: false };
  updateGlazing(v);
  assert.equal(v.lighting.windowGain.value, 0);
});
test("furniture silhouettes vary with the style and leave the compiler model intact", () => {
  const saved = JSON.stringify(home.solids);
  for (const id of ["furniture@38:chair:0", "furniture@39", "furniture@22"]) {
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
      assert.equal(backs.length, 1);
      if (style === "Art Deco") assert.ok(backs[0].top - chair.bottom <= 850);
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

import { bathroomModel } from "./engine/bathroom.js";
test("style changes each bathroom fixture's geometry and preserves kitchen fittings", () => {
  const model = bathroomModel(home, sample);
  const fixtures = model.solids.filter((s) => s.bathFixture);
  assert.equal(fixtures.length, 9);
  for (const s of fixtures) {
    const shapes = Object.keys(designs).map((style) =>
      furnitureParts(s, style).map(({ material, ...geometry }) => geometry),
    );
    assert.equal(
      new Set(shapes.map((parts) => JSON.stringify(parts))).size,
      3,
      s.id,
    );
    for (const parts of shapes)
      for (const p of parts)
        assert.ok(
          p.bottom >= home.storeys[s.storey].elevation && p.top > p.bottom,
        );
    if (s.bathFixture === "SHOWER")
      for (const parts of shapes)
        assert.equal(Math.max(...parts.map((p) => p.top)), s.parts[2].top);
  }
  const kitchen = model.solids.find((s) => s.id === "furniture@28");
  for (const style of Object.keys(designs)) {
    assert.equal(furnitureParts(kitchen, style)[0], kitchen.parts[0]);
    for (const batch of batches({ solids: fixtures }, style)) {
      assert.ok(
        batch.positions.every(Number.isFinite) &&
          batch.normals.every(Number.isFinite),
      );
    }
  }
});
test("chair backs land on the frame with no seat overhang behind the upholstery", () => {
  for (const s of home.solids.filter((s) => s.id.includes(":chair:"))) {
    const [front, , , rear] = s.footprint;
    const depth = (p) =>
      ((p.x - front.x) * (rear.x - front.x) +
        (p.y - front.y) * (rear.y - front.y)) /
      450;
    for (const style of Object.keys(designs)) {
      const parts = furnitureParts(s, style);
      const back = parts.find((p) => p.form?.shape === "loft");
      const seat = parts.find((p) => p.top === s.bottom + 465);
      const rail = parts.find((p) => p.top === s.bottom + 386);
      assert.ok(back.bottom <= rail.top);
      const ring = back.form.sections.find((s) => s.v === 0.5).ring;
      const rearDepth = Math.max(
        ...ring.filter(([, w]) => w < 0.2).map(([u]) => 225 * (1 + u)),
      );
      assert.ok(Math.max(...seat.footprint.map(depth)) < rearDepth);
      assert.ok(
        Math.abs(Math.max(...rail.footprint.map(depth)) - rearDepth) < 2,
      );
    }
  }
});

test("table flowers follow the compiled table without duplicating the native vase", () => {
  const raw = JSON.parse(readFileSync("house.json", "utf8"));
  const table = raw["plan:House"]["storey:Ground"]["room:Living"].table;
  assert.equal(table.flowers, true);
  table.offset += 200;
  for (const turn of [0, 1, 2, 3]) {
    const plan = resolveSource(
      orientPlan(JSON.stringify(raw), turn, true),
    ).plan;
    const scene = buildScene(plan);
    const model = diningModel(scene, plan);
    const bouquets = model.decor.filter((d) => d.type === "bouquet");
    assert.equal(bouquets.length, 1);
    const pot = scene.solids.find((s) =>
      s.parts?.some((p) => p.material === "pot"),
    );
    assert.ok(pot);
    const center = pot.footprint
      .reduce(
        (sum, p) => sum.add(new Vector3(p.x, p.y, pot.top)),
        new Vector3(),
      )
      .multiplyScalar(0.001 / pot.footprint.length);
    assert.ok(bouquets[0].position.distanceTo(center) < 1e-6);
    const rug = model.decor.find((d) => d.type === "rug");
    assert.ok(
      Math.hypot(rug.position.x - center.x, rug.position.y - center.y) < 1e-6,
    );
    const styled = model.solids.find((s) => s.id === pot.id);
    assert.equal(styled.parts.length, 6);
    assert.ok(pot.parts.length > styled.parts.length);
  }
  delete table.flowers;
  const plain = resolveSource(JSON.stringify(raw)).plan;
  const plainModel = diningModel(buildScene(plain), plain);
  assert.deepEqual(
    plainModel.decor.map((d) => d.type),
    ["rug"],
  );
  assert.ok(Math.abs(plainModel.decor[0].position.x - 2.35) < 1e-6);
});

for (const style of Object.keys(designs))
  test(
    style + " backrests recline away from the table across the whole cushion",
    () => {
      for (const chair of home.solids.filter((s) => s.id.includes(":chair:"))) {
        const back = furnitureParts(chair, style).find(
          (p) => p.form?.shape === "loft",
        );
        for (const { ring } of back.form.sections) {
          const lower = ring.filter(([, w]) => w < 0.18).map(([u]) => u);
          const upper = ring.filter(([, w]) => w > 0.72).map(([u]) => u);
          // Loft depth spans half a 450 mm seat from the centre towards the rear rail.
          assert.ok((Math.min(...upper) - Math.min(...lower)) * 225 > 35);
          assert.ok((Math.max(...upper) - Math.max(...lower)) * 225 > 10);
        }
      }
    },
  );

import { wallRuns, interior } from "./engine/interior.js";
test("PlanDL owns the tabletop outline and supports across all styles", () => {
  for (const shape of ["rectangle", "round", "oval"]) {
    const raw = JSON.parse(readFileSync("house.json", "utf8"));
    const table = raw["plan:House"]["storey:Ground"]["room:Living"].table;
    table.shape = shape;
    if (shape === "round") table.width = 1200;
    const plan = resolveSource(JSON.stringify(raw)).plan;
    assert.deepEqual(plan.diagnostics, []);
    const scene = buildScene(plan);
    const tableSolid = diningModel(scene, plan).solids.find((s) => s.table);
    const geometry = ({ material, ...rest }) => rest;
    const original = scene.solids
      .find((s) => s.id === tableSolid.id)
      .parts.filter((p) => p.bottom < tableSolid.top)
      .map(geometry);
    for (const style of Object.keys(designs))
      assert.deepEqual(
        furnitureParts(tableSolid, style).map(geometry),
        original,
      );
  }
});
test("wall trim respects open plans, picture windows, passages and storey cuts", () => {
  const living = wallRuns(sample, home).filter((r) => r.room.name === "Living");
  assert.equal(living.length, 4);
  const south = living.find((r) => r.face === 7050);
  assert.ok(south.start >= 4000);
  assert.deepEqual(south.holes, [{ a: 4300, b: 5300, sill: 0, head: 2100 }]);
  assert.equal(living.find((r) => r.face === 9250).holes[0].sill, 0);
  assert.equal(living.find((r) => r.face === 10750).holes.length, 2);
  for (const style of Object.keys(designs)) {
    const trim = interior(sample, home, frame, style, lightingUniforms([]));
    for (const storey of [0, 1])
      for (const ceiling of [true, false])
        assert.ok(
          trim.children.some(
            (m) =>
              m.userData.storey === storey && m.userData.ceiling === ceiling,
          ),
        );
    for (const m of trim.children)
      if (m.isInstancedMesh)
        assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    trim.dispose();
  }
});

import { siteFeatures } from "./engine/site-features.js";
import { sitePlan } from "./engine/site-plan.js";
import { recline } from "./engine/lounger.js";

test("inclined lounger cushions rest on a supported frame in both plan axes", () => {
  const { plan } = resolveSource(
    readFileSync("examples/outdoor-furniture.plandl.json", "utf8"),
  );
  const scene = buildScene(plan);
  const beds = siteFeatures(scene, sitePlan(plan, scene)).solids.filter(
    (s) => s.lounger,
  );
  const axes = new Set();
  for (const bed of beds)
    for (const style of Object.keys(designs)) {
      const parts = furnitureParts(bed, style);
      const frame = parts[4];
      const pad = parts.find((p) => p.hinge && p.bottom === frame.top);
      const { dx, dy, angle, x, y, z } = pad.hinge;
      axes.add(Math.abs(dx) > 0.5 ? "x" : "y");
      const supports = parts.filter(
        (p) => p.hinge && p.material === frame.material,
      );
      const board = supports.find((p) => p.hinge === pad.hinge);
      assert.ok(board, style);
      assert.equal(board.top, pad.bottom);
      const braces = supports.filter((p) => p !== board);
      assert.equal(braces.length, 2);
      // Project the rendered brace ends back into the tilted board's local plane.
      const along = (p) => (p.x - 1000 * x) * dx + (p.y - 1000 * y) * dy;
      const run = board.footprint.map(along);
      for (const brace of braces) {
        const group = {
          positions: brace.footprint.flatMap((p) => [
            p.x / 1000,
            p.y / 1000,
            (brace.bottom + brace.top) / 2000,
          ]),
          normals: [],
        };
        recline(group, 0, brace.hinge);
        const ends = [];
        for (let i = 0; i < group.positions.length; i += 3) {
          const [u, v, w] = group.positions.slice(i, i + 3);
          const t = (u - x) * dx + (v - y) * dy,
            h = w - z;
          ends.push({
            height: w * 1000,
            along: 1000 * (t * Math.cos(angle) + h * Math.sin(angle)),
            offset: 1000 * (h * Math.cos(angle) - t * Math.sin(angle)),
          });
        }
        ends.sort((a, b) => a.height - b.height);
        assert.ok(Math.abs(ends[0].height - frame.top) < 1);
        const head = ends.at(-1);
        assert.ok(
          head.along > Math.min(...run) && head.along < Math.max(...run),
        );
        assert.ok(head.offset < 0 && head.offset >= board.bottom - board.top);
      }
    }
  assert.equal(axes.size, 2);
});

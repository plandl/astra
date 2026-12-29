import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { chooseStop, tourRooms } from "./engine/compositions.js";
import { planInFrames, tourRoute } from "./engine/route.js";
import { activeTourPlan, tourPlan } from "./engine/tour-state.js";

function itinerary(source) {
  const { plan } = resolveSource(source);
  const model = buildScene(plan);
  const stops = tourRooms(plan, model);
  const { legs, missing } = tourRoute(model, stops);
  assert.deepEqual(missing, []);
  return legs.map((leg) => leg.label);
}

test("3D Build recovers a failed worker without dropping or reordering rooms", async (t) => {
  const { plan } = resolveSource(
    readFileSync("examples/open-plan.plandl.json", "utf8"),
  );
  const model = buildScene(plan);
  const viewer = { model, plan };
  let frames = 0,
    attempts = 0,
    recovering = 0;
  globalThis.Worker = class {
    postMessage() {
      attempts++;
      queueMicrotask(() => this.onerror());
    }
    terminate() {}
  };
  globalThis.requestAnimationFrame = (fn) => {
    frames++;
    setImmediate(fn);
  };
  t.after(() => {
    delete globalThis.Worker;
    delete globalThis.requestAnimationFrame;
  });
  const tour = await activeTourPlan(
    viewer,
    () => true,
    () => recovering++,
  );
  assert.ok(frames >= 2);
  assert.equal(recovering, 1);
  assert.deepEqual(tour, tourRoute(model, tourRooms(plan, model)));
  assert.equal(await tourPlan(viewer), tour);
  assert.equal(attempts, 1);
  assert.equal(
    await planInFrames(model, tourRooms(plan, model), () => false),
    undefined,
  );
});

test("a rejected path cannot leave the previous camera position selected", () => {
  const room = { stop: { x: 50, y: 50 }, candidates: [] };
  chooseStop(room, {}, { solids: [] });
  assert.equal(room.stop, undefined);
});

test("an open kitchen has its own stop without requiring a terrace", () => {
  const source = readFileSync("examples/open-plan.plandl.json", "utf8");
  const labels = itinerary(source);
  assert.equal(labels.length, 4);
  assert.match(labels[0], /hall/i);
  assert.match(labels[1], /living/i);
  assert.match(labels[2], /kitchen/i);
  assert.match(labels[3], /bedroom/i);
});

test("small custom plans keep a useful stop even without an entrance hall", () => {
  for (const type of [undefined, "office", "dining", "living"]) {
    const source = JSON.stringify({
      version: "1.0",
      "plan:Cabin": {
        grid: { lines_x: [5000], lines_y: [5000] },
        "room:Studio": {
          type,
          x: [0, 1],
          y: [0, 1],
          door: { wall: "bottom", offset: 2000, width: 1000 },
        },
      },
    });
    assert.deepEqual(itinerary(source), ["Studio"]);
  }
});

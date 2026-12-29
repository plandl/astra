import test from "node:test";
import assert from "node:assert/strict";
import { activityIndicator, afterPaint } from "./engine/activity.js";

test("overlapping updates only clear their own status", () => {
  const status = { hidden: true };
  const begin = activityIndicator(status);
  const prepared = begin("Preparing 3D view…");
  const planned = begin("Planning room tour…");
  prepared();
  assert.equal(status.textContent, "Planning room tour…");
  const styled = begin("Applying Country…");
  assert.equal(status.textContent, "Applying Country…");
  styled();
  styled();
  assert.equal(status.textContent, "Planning room tour…");
  assert.equal(status.hidden, false);
  planned();
  assert.deepEqual(status, { hidden: true, textContent: "" });
});

test("a frame can paint before a blocking update starts", async (t) => {
  const frames = [];
  globalThis.requestAnimationFrame = (f) => frames.push(f);
  t.after(() => delete globalThis.requestAnimationFrame);
  let started = false;
  const work = afterPaint().then(() => (started = true));
  frames.shift()();
  await Promise.resolve();
  assert.equal(started, false);
  frames.shift()();
  await work;
  assert.equal(started, true);
});

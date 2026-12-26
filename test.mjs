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

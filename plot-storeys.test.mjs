import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { renderSvg as basic } from "@plandl/svg";
import { buildScene, WalkWorld } from "./engine/scene.js";
import {
  renderSvg,
  storeyChoices,
  syncStoreyPicker,
  walkPlan,
} from "./engine/plot-storeys.js";
import {
  nearestPanel,
  planToSheet,
  sheetFrame,
  sheetToPlan,
} from "./node_modules/@plandl/viewer/dist/drawing-point.js";
import { catalog, houseSource } from "./houses.js";

function load(id, plot = true) {
  const site = JSON.parse(
    readFileSync("houses/" + id + ".plandl.json", "utf8"),
  );
  return resolveSource(houseSource(site, plot)).plan;
}
const options = { grid: true, keepGridSpace: true, labels: true };

test("Barn Loft's plot offers a real loft drawing, with or without the visible grid", () => {
  const plan = load("barn-loft");
  const control = { hidden: true };
  const select = {
    value: "1",
    options: [
      { value: "", text: "All storeys" },
      ...storeyChoices(plan).map(({ value, label }) => ({
        value,
        text: label,
      })),
    ],
  };
  assert.equal(syncStoreyPicker(select, control, plan, false), "1");
  assert.equal(control.hidden, false);
  const ground = renderSvg(plan, { ...options, storey: "0" });
  const loft = renderSvg(plan, { ...options, storey: "1", grid: false });
  assert.match(ground, />Bedroom 1</);
  assert.doesNotMatch(ground, />Gallery</);
  assert.match(loft, />Gallery</);
  assert.doesNotMatch(loft, />Bedroom 1</);
  assert.match(loft, /class="plandl-grid" display="none"/);
  assert.deepEqual(sheetFrame(loft, plan.grid), sheetFrame(ground, plan.grid));
  assert.equal(plan.storeys, undefined);
});

test("the unplaced home and single-level plot keep their native 2D drawings", () => {
  for (const plan of [load("barn-loft", false), load("fern-cottage")]) {
    assert.equal(renderSvg(plan, options), basic(plan, options));
    assert.equal(walkPlan(plan), plan);
  }
});

for (const house of catalog.filter((h) => h.storeys === 2)) {
  test(house.name + " plot maps an upstairs press to the upper slab", () => {
    const plan = load(house.id);
    const svg = renderSvg(plan, options);
    const panels = [
      ...svg.matchAll(
        /class="plandl-storey" data-storey="(\d+)" transform="translate\(([\d.]+) /g,
      ),
    ];
    assert.equal(panels.length, 2);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    const world = new WalkWorld(buildScene(plan));
    const upstairs = world.start(1, "House");
    assert.ok(upstairs);
    const frame = sheetFrame(svg, plan.grid);
    const sheet = planToSheet(upstairs, frame);
    const pointer = sheet.x + Number(panels[1][2]);
    const points = panels.map((m) =>
      sheetToPlan({ x: pointer - Number(m[2]), y: sheet.y }, frame),
    );
    const index = nearestPanel(points, plan.grid);
    const level = walkPlan(plan).storeys.findIndex(
      (s) => s.name === panels[index][1],
    );
    assert.equal(level, 1);
    const { x, y } = points[index];
    assert.equal(world.standAt(x, y, level), upstairs.z);
    assert.notEqual(world.standAt(x, y, 0), upstairs.z);
  });
}

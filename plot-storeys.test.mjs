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
  groundIndex,
  storeyIndex,
  walkStoreys,
} from "./engine/plot-storeys.js";
import {
  nearestPanel,
  planToSheet,
  sheetFrame,
  sheetToPlan,
} from "./node_modules/@plandl/viewer/dist/drawing-point.js";
import { catalog, houseSource } from "./houses.js";
import {
  sunPatches,
  buildScene as drawingScene,
} from "./engine/drawing-scene.js";
import { groundShadows } from "./engine/plot-sun.js";
import { patchShapes, updateStudy } from "./engine/sun-study.js";

function load(id, plot = true) {
  const site = JSON.parse(
    readFileSync("houses/" + id + ".plandl.json", "utf8"),
  );
  return resolveSource(houseSource(site, plot)).plan;
}
const options = { grid: true, keepGridSpace: true, labels: true };

test("Sun study refreshes a loft sheet in place and matches a full drawing with Grid off", () => {
  const at = { azimuth: 90, altitude: 35 };
  for (const plot of [true, false]) {
    const plan = load("barn-loft", plot);
    const sunlight = sunPatches(plan, at);
    const svg = renderSvg(plan, {
      ...options,
      grid: false,
      sunlight,
      storey: plot ? "1" : "Upper",
    });
    const offset = svg.match(
      /class="astra-plot-sun"[^>]*translate\(([-.\d]+) ([-.\d]+)\)/,
    );
    const frame = plot
      ? { x: Number(offset[1]), y: Number(offset[2]) }
      : sheetFrame(svg, plan.grid);
    const shapes = patchShapes(sunlight, {
      frame,
      house: plot ? "House" : undefined,
      storey: "Upper",
    });
    assert.ok(shapes && svg.includes(shapes));
    const group = {
      closest: () => (plot ? { dataset: { plan: "House" } } : null),
    };
    const attributes = {};
    const yard = {
      transform: {
        baseVal: { getItem: () => ({ matrix: { e: frame.x, f: frame.y } }) },
      },
      querySelectorAll: () =>
        Array(3).fill({ setAttribute: (k, v) => (attributes[k] = v) }),
    };
    const sheet = {
      dataset: { storey: plot ? "1" : "Upper" },
      querySelector: () => (plot ? yard : { outerHTML: svg }),
      querySelectorAll: () => [group],
    };
    let binds = 0;
    const paper = {
      querySelectorAll: () => {
        binds++;
        return [sheet];
      },
    };
    const drawing = { querySelector: () => paper };
    assert.ok(updateStudy(drawing, plan, { position: at }));
    assert.equal(group.innerHTML, shapes);
    if (plot) assert.ok(attributes.d.length > 0 && svg.includes(attributes.d));
    assert.ok(
      updateStudy(drawing, plan, { position: { azimuth: 0, altitude: -5 } }),
    );
    assert.equal(group.innerHTML, "");
    if (plot) assert.equal(attributes.d, "");
    assert.equal(binds, 1);
  }
});

test("plot sun casts towards the opposite bearing and preserves the room study on each sheet", () => {
  const plan = load("barn-loft");
  const morning = sunPatches(plan, { azimuth: 90, altitude: 45 }, 0);
  const evening = sunPatches(plan, { azimuth: 90, altitude: 45 }, 180);
  const model = {
    solids: [
      {
        kind: "wall",
        bottom: 0,
        top: 1000,
        footprint: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 80 },
          { x: 0, y: 80 },
        ],
      },
    ],
  };
  assert.match(groundShadows(model, morning.plotSun), /-1000,/);
  assert.match(groundShadows(model, evening.plotSun), /1010,/);
  const both = renderSvg(plan, { ...options, sunlight: morning, grid: false });
  assert.match(both, /url\(#level-0-plandl-yard\)/);
  assert.match(both, /url\(#level-1-plandl-yard\)/);
  assert.match(both, /class="plandl-sunlight"/);
  assert.doesNotMatch(both, /NaN|Infinity/);
  const night = sunPatches(plan, { azimuth: 30, altitude: -10 }, 0);
  assert.equal(groundShadows(model, night.plotSun), "");
  const single = load("fern-cottage");
  const svg = renderSvg(single, {
    grid: false,
    sunlight: sunPatches(single, { azimuth: 0, altitude: -5 }),
  });
  assert.match(svg, /class="astra-plot-sun"/);
  assert.doesNotMatch(renderSvg(single), /astra-plot-sun/);
});

test("equivalent drawings reuse the prepared scene and plot changes invalidate it", () => {
  const first = drawingScene(load("barn-loft"));
  assert.equal(drawingScene(load("barn-loft")), first);
  assert.notEqual(drawingScene(load("barn-loft", false)), first);
});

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
    const svg = renderSvg(plan, options);
    const interactive =
      / role="button" tabindex="0" aria-label="Change surroundings on edge (\d+)" data-edge="\1"/g;
    assert.equal(
      [...svg.matchAll(interactive)].length,
      plan.plot?.edges.length ?? 0,
    );
    assert.equal(svg.replace(interactive, ""), basic(plan, options));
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

function picker(plan) {
  return {
    value: "",
    options: [
      { value: "", text: "All storeys" },
      ...storeyChoices(plan).map(({ value, label }) => ({
        value,
        text: label,
      })),
    ],
  };
}

test("a plot starts on ground and remembers an explicit All storeys or loft choice", () => {
  const plan = load("barn-loft");
  const select = picker(plan);
  const control = {};
  assert.equal(syncStoreyPicker(select, control, plan, false), "0");
  assert.equal(select.value, "0");
  select.value = "";
  assert.equal(syncStoreyPicker(select, control, plan, false), undefined);
  select.value = "1";
  assert.equal(syncStoreyPicker(select, control, plan, false), "1");
  // Removing Plot restores both floors, including after selecting the loft.
  const standalone = load("barn-loft", false);
  select.options = picker(standalone).options;
  assert.equal(syncStoreyPicker(select, control, standalone, false), undefined);
  assert.equal(select.value, "");
  select.value = "Upper";
  assert.equal(syncStoreyPicker(select, control, standalone, false), "Upper");
  select.options = picker(plan).options;
  assert.equal(syncStoreyPicker(select, control, plan, false), "1");
});

test("basement garage plot offers the same floor indices in 2D, 3D and Walk", () => {
  const { plan } = resolveSource(
    readFileSync("examples/basement-garage.plandl.json", "utf8"),
  );
  const select = picker(plan);
  const control = {};
  assert.equal(syncStoreyPicker(select, control, plan, false), "1");
  assert.equal(control.hidden, false);
  assert.equal(groundIndex(plan), 1);
  assert.deepEqual(
    storeyChoices(plan).map((c) => c.label),
    ["Basement", "Ground floor"],
  );
  assert.deepEqual(walkStoreys(plan, "House"), [
    { index: 0, label: "Basement" },
    { index: 1, label: "Ground floor" },
  ]);
  const ground = renderSvg(plan, { ...options, storey: select.value });
  assert.match(ground, />Living room</);
  assert.doesNotMatch(ground, />Garage</);
  select.value = "0";
  const basement = renderSvg(plan, {
    ...options,
    storey: syncStoreyPicker(select, control, plan, false),
  });
  assert.match(basement, />Garage</);
  assert.doesNotMatch(basement, />Living room</);
  assert.equal(storeyIndex(plan, select.value), 0);
  assert.equal(walkPlan(plan).storeys[0].name, select.value);
  assert.deepEqual(
    sheetFrame(basement, plan.grid),
    sheetFrame(ground, plan.grid),
  );
  const model = buildScene(plan);
  const world = new WalkWorld(model);
  assert.equal(model.groundStorey, 1);
  for (const collection of [
    model.solids,
    model.glows,
    model.mirrors,
    model.lamps,
    model.beams,
    model.festive,
  ])
    for (const part of collection)
      assert.ok(model.storeys[part.storey], part.id);
  for (const [i, z] of [-2600, 0].entries()) {
    const spot = world.start(i, "House");
    assert.equal(spot.z, z);
    assert.equal(world.standAt(spot.x, spot.y, i), z);
  }
});

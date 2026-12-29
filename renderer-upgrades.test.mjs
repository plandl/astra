import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Matrix4 } from "three";
import { resolveSource } from "@plandl/core";
import { spaceContains } from "@plandl/core/geometry";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { coverGrid, underCover } from "@plandl/3d";
import { vaultedRooms, vaultHeight, shelterVaults } from "./engine/vaults.js";
import { layoutLights } from "./engine/lighting.js";
import { designs, finishRelief } from "./engine/styles.js";
import { orientedSource } from "./engine/orientation.js";
import { catalog, configurations, houseSource } from "./houses.js";
import { galleryPlots } from "./gallery-plots.mjs";

const load = (id) =>
  JSON.parse(readFileSync("houses/" + id + ".plandl.json", "utf8"));

test("gallery grids have no 150 mm or narrower strips, including the implicit origin", () => {
  for (const { id } of catalog) {
    const grid = load(id)["plan:House"].grid;
    for (const axis of ["lines_x", "lines_y"]) {
      const lines = [0, ...grid[axis]];
      for (let i = 1; i < lines.length; i++)
        assert.ok(
          lines[i] - lines[i - 1] > 150,
          id + " " + axis + " at " + lines[i],
        );
    }
  }
});

test("the glazed living space follows the gable in all orientations, on and off the plot", async () => {
  const id = "glassfront-house",
    source = load(id),
    plots = (await galleryPlots())[id];
  for (const state of configurations)
    for (const plot of [false, true]) {
      const { plan } = resolveSource(
        orientedSource(houseSource(source, plot), state, plots),
      );
      const original = buildScene(plan),
        site = sitePlan(plan, original);
      const model = vaultedRooms(original, site);
      assert.equal(original.vaults, undefined);
      assert.equal(model.gableWindows.length, 5);
      const faces = model.solids
        .flatMap((s) => s.surfaces ?? [])
        .filter((s) => s.vault);
      assert.ok(
        faces.every(
          (f) =>
            f.positions.length % 9 === 0 && f.positions.every(Number.isFinite),
        ),
      );
      assert.ok(faces.some((f) => f.material === "pane"));
      assert.ok(
        model.solids.some(
          (s) =>
            s.ceiling && s.id.includes(":over:") && s.lining === "inner-wall",
        ),
      );
      for (const w of model.gableWindows) {
        assert.ok(w.top > w.base + 300);
        assert.ok(
          site.openings.some(
            (o) =>
              o.type === "WINDOW" &&
              o.room === w.room &&
              ["x", "y"].every(
                (axis) =>
                  w.centre[axis] >= Math.min(o.start[axis], o.end[axis]) &&
                  w.centre[axis] <= Math.max(o.start[axis], o.end[axis]),
              ),
          ),
        );
      }
      const lamps = layoutLights(site, model, new Matrix4());
      const cover = coverGrid(
        model.solids.filter((s) =>
          ["slab", "roof", "carport-roof"].includes(s.kind),
        ),
        model.bounds,
      );
      const dining = lamps.find((l) => l.type === "DINING");
      const { x, y } = dining.point;
      assert.equal(underCover(cover, x, y, dining.ceiling - 0.1), false);
      shelterVaults(cover, model.vaults);
      assert.equal(underCover(cover, x, y, dining.ceiling - 0.1), true);
      assert.equal(underCover(cover, x, y, dining.ceiling + 0.25), false);
      const flat = model.solids.filter(
        (s) => s.ceiling && s.kind === "roof" && !s.surfaces,
      );
      for (const lamp of lamps.filter((l) =>
        ["LIVING", "KITCHEN", "DINING", "BEDROOM"].includes(l.type),
      )) {
        const p = { x: lamp.point.x * 1000, y: lamp.point.y * 1000 };
        const height = vaultHeight(model.vaults, lamp.room, p);
        const covered = flat.some((s) =>
          spaceContains(
            {
              bounds: {
                minX: Math.min(...s.footprint.map((v) => v.x)),
                maxX: Math.max(...s.footprint.map((v) => v.x)),
                minY: Math.min(...s.footprint.map((v) => v.y)),
                maxY: Math.max(...s.footprint.map((v) => v.y)),
              },
            },
            p,
          ),
        );
        assert.equal(covered, lamp.type === "BEDROOM");
        if (lamp.type === "BEDROOM") assert.equal(height, undefined);
        else {
          assert.ok(Math.abs(lamp.ceiling * 1000 - height) < 0.01);
          assert.ok(
            underCover(cover, lamp.point.x, lamp.point.y, lamp.ceiling - 0.05),
          );
        }
      }
      assert.equal(lamps.filter((l) => l.vaulted).length, 3);
      assert.ok(Math.max(...lamps.map((l) => l.ceiling - l.floor)) > 5.5);
      assert.doesNotThrow(() => structuredClone(model.vaults));
    }
});

test("a hip roof and a second storey both retain their flat ceilings", () => {
  for (const id of ["fern-cottage", "barn-loft"]) {
    const { plan } = resolveSource(houseSource(load(id), false));
    const model = buildScene(plan),
      site = sitePlan(plan, model);
    if (id === "barn-loft") site.roofs = [{ type: "GABLE" }];
    assert.equal(vaultedRooms(model, site), model);
  }
});

test("roof and wall relief are deterministic and use separate height and roughness channels", () => {
  const signatures = new Set();
  for (const style of Object.keys(designs))
    for (const roof of [false, true]) {
      const a = finishRelief(style, roof),
        b = finishRelief(style, roof);
      const data = a.image.data;
      assert.deepEqual(data, b.image.data);
      assert.ok(data.some((h, i) => i % 4 === 0 && h !== data[i + 1]));
      signatures.add(data.filter((_, i) => i % 1028 === 0).join(","));
      a.dispose();
      b.dispose();
    }
  assert.equal(signatures.size, 6);
});

test("House 541 keeps three upper lights and a pentagonal centre pane through every orientation", () => {
  const source = readFileSync("examples/projecting-gable.plandl.json", "utf8");
  for (const state of configurations) {
    const { plan } = resolveSource(orientedSource(source, state));
    assert.deepEqual(
      plan.diagnostics.filter((d) => d.severity !== "advice"),
      [],
    );
    const model = vaultedRooms(buildScene(plan), plan);
    const lights = model.gableWindows;
    assert.equal(lights.length, 3);
    assert.ok(lights.every((w) => w.room === "Living" && w.top > w.base + 300));
    const high = lights.toSorted((a, b) => b.top - a.top)[0];
    assert.ok(high.width > 1200 && high.top > 4000);
    const panes = model.solids
      .flatMap((s) => s.surfaces ?? [])
      .filter((s) => s.vault && s.material === "pane");
    assert.ok(panes.every((s) => s.positions.every(Number.isFinite)));
    // Two trapezoids and a pentagon, triangulated on both faces.
    assert.equal(
      panes.reduce((n, s) => n + s.positions.length, 0),
      7 * 2 * 9,
    );
  }
});

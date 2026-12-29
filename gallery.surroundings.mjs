import test from "node:test";
import assert from "node:assert/strict";
import { resolveSource } from "@plandl/core";
import { catalog } from "./houses.js";
import { sites } from "./gallery-sites.js";
import { scenery, withScenery, accessReason } from "./engine/edge-options.js";
import { frame } from "./engine/plot-trees.js";
import { placeNeighbours } from "./engine/neighbour-house.js";
import { ravines } from "./engine/terrain.js";
import { streets } from "./engine/neighbourhood/street.js";

const choices = Object.keys(scenery);
for (const { id } of catalog)
  test(id + " validates all three editable sides and the driveway", () => {
    const source = JSON.stringify(sites[id]);
    const { plan: original } = resolveSource(source);
    const [front, ...edges] = original.plot.edges;
    assert.equal(edges.length, 3);
    assert.deepEqual(
      choices.filter((type) => !accessReason(original, front, type)),
      ["ROAD"],
    );
    for (const edge of edges)
      assert.ok(choices.every((type) => !accessReason(original, edge, type)));
    for (const left of choices)
      for (const back of choices)
        for (const right of choices) {
          const expected = ["ROAD", right, back, left];
          const changes = new Map(
            edges.map((e) => [e.index, expected[e.index - 1]]),
          );
          const { plan } = resolveSource(withScenery(source, changes));
          assert.deepEqual(
            plan.diagnostics.filter((d) => d.severity !== "advice"),
            [],
            id + " " + expected.join("/"),
          );
          const { plot } = plan;
          assert.deepEqual(
            plot.edges.map((e) => e.beyond),
            expected,
          );
          const sides = plot.edges.map(frame);
          placeNeighbours(sides, plot);
          const count = (kind) => expected.filter((x) => x === kind).length;
          const homes = sides.filter((s) => s.lot);
          assert.equal(homes.length, count("NEIGHBOUR"));
          assert.ok(homes.every((s) => s.lot.home.storeys === 2));
          assert.equal(
            new Set([id, ...homes.map((s) => s.lot.home.id)]).size,
            1 + homes.length,
          );
          assert.equal(ravines(plot).length, count("CLIFF"));
          assert.equal(streets(plot).length, count("ROAD") + count("FOOTPATH"));
        }
  });

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { tourRoute } from "./engine/route.js";
import { tourRooms } from "./engine/compositions.js";
import { stroll } from "./engine/cinematic.js";
import { catalog, houseSource } from "./houses.js";

for (const { id } of catalog)
  for (const plot of [false, true]) {
    test(
      id + (plot ? " on a plot" : " standalone") + " visits every room",
      () => {
        const site = JSON.parse(readFileSync("houses/" + id + ".plandl.json"));
        const { plan } = resolveSource(houseSource(site, plot));
        const model = buildScene(plan),
          rooms = tourRooms(sitePlan(plan, model));
        // Match the worker's structured clone. Decorative parts are omitted.
        const route = tourRoute(
          { ...model, solids: model.solids.map(({ parts, ...s }) => s) },
          rooms,
        );
        assert.ok(route.outside);
        assert.deepEqual(route.missing, []);
        assert.deepEqual(
          route.legs.map((l) => l.label).sort(),
          rooms.map((r) => r.label || r.name).sort(),
        );
        let previous = route.start;
        for (const leg of route.legs) {
          const shot = stroll(leg, previous);
          for (const t of [0, shot.duration / 2, shot.duration]) {
            const pose = shot.pose(t);
            assert.ok(
              [...Object.values(pose), shot.field(t)].every(Number.isFinite),
              leg.label,
            );
            if (t === shot.duration) previous = pose;
          }
        }
      },
    );
  }

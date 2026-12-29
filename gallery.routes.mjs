import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { vaultedRooms } from "./engine/vaults.js";
import { tourRoute } from "./engine/route.js";
import { tourRooms } from "./engine/compositions.js";
import { screens, wallDistance } from "./engine/sightlines.js";
import { stroll } from "./engine/cinematic.js";
import { catalog, houseSource } from "./houses.js";

for (const { id } of catalog)
  for (const plot of [false, true]) {
    test(
      id +
        (plot ? " on a plot" : " standalone") +
        " tours the main spaces in order",
      () => {
        const site = JSON.parse(readFileSync("houses/" + id + ".plandl.json"));
        const { plan } = resolveSource(houseSource(site, plot));
        const raw = buildScene(plan),
          siteView = sitePlan(plan, raw),
          model = vaultedRooms(raw, siteView),
          rooms = tourRooms(siteView, model);
        // Match the worker's structured clone. Decorative parts are omitted.
        const route = tourRoute(
          { ...model, solids: model.solids.map(({ parts, ...s }) => s) },
          rooms,
        );
        assert.ok(route.outside);
        assert.deepEqual(
          rooms.slice(0, 4).map((r) => r.tourRank),
          [0, 1, 2, 3],
        );
        assert.ok(rooms.slice(4).every((r) => r.roomType === "BEDROOM"));
        assert.deepEqual(
          route.legs.map(
            (l) => rooms.find((r) => (r.label || r.name) === l.label)?.tourRank,
          ),
          rooms.map((r) => r.tourRank),
        );
        if (id === "glassfront-house") {
          const high = route.legs.filter((l) => l.subject === "GABLE");
          assert.equal(high.length, 1);
          assert.ok(high[0].lift > 0);
          assert.ok(route.legs.some((l) => l.subject === "SINK"));
        }
        if (id === "barn-loft")
          assert.ok(
            route.legs.some((l) => l.subject === "GALLERY" && l.lift > 0),
          );
        if (id === "court-house")
          assert.ok(route.legs.some((l) => l.subject === "HEARTH"));
        if (id === "t-house")
          assert.ok(route.legs.some((l) => l.subject === "GLAZING"));
        assert.deepEqual(route.missing, []);
        assert.deepEqual(
          route.legs.map((l) => l.label).sort(),
          rooms.map((r) => r.label || r.name).sort(),
        );
        const walls = screens(model.solids);
        let previous = route.start;
        for (const leg of route.legs) {
          const shot = stroll(leg, previous);
          if (id === "barn-loft" && leg === route.legs[0]) {
            // At the threshold the longest axis leads to a 1.7 m-deep
            // dead end. Turn into the open living space before stopping.
            assert.match(leg.label, /Entrance$/);
            const at = shot.pose(shot.duration);
            const next = route.legs[1].points.at(-1);
            const onward = Math.atan2(next.y - at.y, next.x - at.x);
            assert.ok(Math.cos(at.heading - onward) > 0.9);
            assert.ok(wallDistance(walls, at, 5000) > 4000);
          }
          let angle = previous.heading,
            speed = 0;
          if (!leg.cut) assert.equal(shot.pose(0).heading, angle);
          // Unreachable rooms cut straight to the final still.
          const step = 1 / 30;
          for (
            let t = leg.cut ? shot.duration : step;
            t <= shot.duration;
            t += step
          ) {
            const pose = shot.pose(t);
            const distance = wallDistance(walls, pose);
            assert.ok(
              distance >= (t > shot.duration - 2.15 ? 900 : 600),
              leg.label + " at " + t + "s: " + distance + " mm",
            );
            const turn = (pose.heading - angle) / step;
            if (!leg.cut) {
              assert.ok(Math.abs(turn) < 1.6, leg.label + " yaw speed " + turn);
              assert.ok(
                Math.abs(turn - speed) / step < 6,
                leg.label + " yaw acceleration " + (turn - speed) / step,
              );
            }
            angle = pose.heading;
            speed = turn;
          }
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

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { Group, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { diningModel } from "./engine/dining.js";
import { bathroomModel } from "./engine/bathroom.js";
import { layoutLights } from "./engine/lighting.js";
import {
  batches,
  houseNames,
  meshFor,
  isSiteObject,
} from "./engine/geometry.js";
import { walkingEntrances } from "./engine/course.js";
import { driveway, driveAt } from "./engine/departure.js";
import { designs } from "./engine/styles.js";
import { inhabited, isDrape } from "./engine/inhabited/index.js";
import { layerLayout, offsets } from "./engine/exploded.js";
import { movingParts } from "./engine/origami.js";
import {
  frontage,
  streets,
  streetCamera,
} from "./engine/neighbourhood/street.js";
import { miniatureCamera } from "./engine/miniature.js";
import { flyover } from "./engine/cinematic.js";
import { sunAt, minutesAt, roomLight } from "./engine/day.js";
import { seasonFrame } from "./engine/seasons.js";
import { weatherLight } from "./engine/weather.js";
import { closeups } from "./showcase.js";
import { catalog, houseSource } from "./houses.js";

test("ten distinct homes from small to large, at most 250 m² and two storeys", () => {
  assert.equal(catalog.length, 10);
  assert.equal(new Set(catalog.map((h) => h.source)).size, 10);
  let last = 0;
  for (const h of catalog) {
    assert.ok(last < h.area && h.area <= 250);
    assert.ok([1, 2].includes(h.storeys));
    last = h.area;
  }
});
test("season and daylight players support independent time and lamp schedules", () => {
  const frames = [2, 11, 18, 28].map((t) => seasonFrame(t, 155));
  assert.deepEqual(
    frames.map((f) => f.season.name),
    ["Spring", "Summer", "Autumn", "Winter"],
  );
  assert.ok(frames[3].season.snow > 0);
  assert.ok(sunAt(minutesAt(14)).altitude > 0);
  assert.ok(sunAt(minutesAt(32)).altitude < 0);
  assert.equal(roomLight({ type: "LIVING" }, 1210), 1);
  assert.equal(roomLight({ type: "BEDSIDE" }, 1380), 1);
  assert.equal(roomLight({ type: "KITCHEN" }, 1380), 0);
  assert.ok(weatherLight("storm", 0) > weatherLight("rain", 0));
});
function finite(...values) {
  for (const value of values)
    if (!Number.isFinite(value)) assert.fail("Invalid coordinate");
}
for (const h of catalog)
  for (const plot of [false, true]) {
    test(
      h.name +
        (plot ? " with plot" : " standalone") +
        " has usable cameras and geometry in every style",
      () => {
        const site = JSON.parse(
          readFileSync("houses/" + h.id + ".plandl.json"),
        );
        const { plan: raw } = resolveSource(houseSource(site, plot));
        assert.deepEqual(
          raw.diagnostics.filter((d) => d.severity !== "advice"),
          [],
        );
        assert.equal(!!raw.plot, plot);
        const scene = buildScene(raw),
          plan = sitePlan(raw, scene);
        assert.equal(scene.storeys.length, h.storeys);
        const model = siteFeatures(
          diningModel(bathroomModel(scene, plan), plan),
          plan,
        );
        const buildings = houseNames(plan);
        if (plot) {
          assert.deepEqual([...buildings], ["House"]);
          assert.equal(plan.plot.gates.length, 2);
          assert.ok(model.solids.some((s) => s.material === "water"));
          assert.ok(model.solids.some((s) => s.material === "car"));
          assert.ok(model.trees.length >= 3);
          const { axle, car } = driveway(plan, model);
          assert.equal(axle.tyres.length, 4);
          const carDoors = model.solids.filter((s) =>
            s.id.startsWith(car.id + ":door:"),
          );
          assert.ok(
            carDoors.length >= 2 &&
              carDoors.every((d) => isSiteObject(d, buildings)),
          );
          assert.ok(walkingEntrances(model)[0].width < 3000);
          for (let i = 110; i <= 280; i++) {
            const pose = driveAt(i / 10, axle);
            finite(...Object.values(pose));
            if (pose.y > -3 && pose.y < 2) {
              assert.equal(pose.gate, 1);
              assert.equal(pose.heading, 0);
            }
          }
          assert.ok(driveAt(28, axle).x > 40);
          assert.ok(minutesAt(10, true) > 445 && minutesAt(10, true) < 462);
          const outer = model.solids.find((s) => s.outdoors?.length);
          assert.ok(
            outer.footprint.some((a, i) => {
              const b = outer.footprint[(i + 1) % outer.footprint.length];
              return outer.outdoors.some(
                (p) =>
                  Math.hypot(p.x - (a.x + b.x) / 2, p.y - (a.y + b.y) / 2) < 1,
              );
            }),
          );
        }
        const tvIds = plan.furniture
          .filter((f) => f.type === "TV_STAND")
          .map((f) => (f.prefix ?? "") + "furniture@" + f.location.line);
        for (const stand of model.solids.filter((s) => tvIds.includes(s.id))) {
          for (const art of model.artwork.filter(
            (a) => a.storey === stand.storey,
          )) {
            const xs = stand.footprint.map((p) => p.x / 1000),
              ys = stand.footprint.map((p) => p.y / 1000);
            const dx = Math.abs(Math.cos(art.angle)) * 0.37,
              dy = Math.abs(Math.sin(art.angle)) * 0.37;
            assert.ok(
              art.x + dx < Math.min(...xs) ||
                art.x - dx > Math.max(...xs) ||
                art.y + dy < Math.min(...ys) ||
                art.y - dy > Math.max(...ys),
              "art intersects a TV",
            );
          }
        }
        const camera = new PerspectiveCamera(38, 1.6, 0.05, 500);
        const tiny = miniatureCamera({
          model,
          camera,
          canvas: { clientWidth: 1280, clientHeight: 800 },
        });
        camera.position.copy(tiny.position);
        const flight = flyover(model, camera, tiny.target);
        for (const t of [0, 0.5, 1]) {
          const pose = flight.pose(t * flight.duration);
          finite(
            ...pose.position.toArray(),
            ...pose.target.toArray(),
            pose.fov,
          );
        }
        const [road] = streets(frontage(plan, model));
        assert.ok(road.road);
        for (const type of ["pavement", "street"]) {
          const shot = streetCamera(road, type);
          finite(
            ...Object.values(shot.position),
            ...Object.values(shot.target),
          );
        }
        const life = inhabited(plan, model);
        const lamps = layoutLights(plan, model, new Matrix4());
        const solids = model.solids.filter((s) => !isDrape(s));
        for (const name of Object.keys(designs)) {
          life.style(name);
          const details = closeups({ plan, life });
          assert.ok(details.length);
          for (const d of details)
            finite(...d.position.toArray(), ...d.target.toArray());
          const buckets = batches({ solids }, name, true, buildings).map(
            (b) => ({ ...b, mesh: meshFor(new Map(), b.material, b) }),
          );
          const layout = layerLayout(buckets, model.storeys, lamps);
          assert.ok(layout.layers.length >= 3);
          finite(...offsets(layout.layers, 1));
          if (plot)
            for (const b of buckets.filter((b) => !b.site))
              assert.ok(b.pieces.every((p) => p.solid.id.startsWith("House/")));
          const parts = movingParts(
            { model, plan, buckets, doors: [] },
            model.storeys.map(() => new Group()),
          );
          for (const t of [0.18, 0.48, 0.82]) {
            parts.draw(t);
            for (const b of buckets)
              assert.ok(
                b.mesh.geometry.attributes.position.array.every(
                  Number.isFinite,
                ),
                name + " / " + b.material,
              );
          }
          parts.dispose();
          for (const b of buckets) b.mesh.geometry.dispose();
        }
        life.dispose();
      },
    );
  }

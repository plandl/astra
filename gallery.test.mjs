import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { openingHeights, windowGlass } from "@plandl/core/geometry";
import { wallRuns } from "./engine/interior.js";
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
import { seasonAt } from "@plandl/3d";
import { departureTime, roomLight } from "./engine/day.js";
import { seasonFrame } from "./engine/seasons.js";
import { weatherLight } from "./engine/weather.js";
import { moveItinerary } from "./engine/tour-state.js";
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
  const frames = [100, 180, 290, 350].map((dayOfYear) =>
    seasonFrame({ dayOfYear, latitude: 51 }, seasonAt(dayOfYear, 51)),
  );
  assert.deepEqual(
    frames.map((f) => f.season.name),
    ["Spring", "Summer", "Autumn", "Winter"],
  );
  assert.ok(frames[3].season.snow > 0);
  assert.ok(frames[2].seconds > 16.6 && frames[2].seconds < 20.4);
  assert.equal(departureTime(300), 300);
  assert.equal(departureTime(1260), 1260);
  assert.equal(roomLight({ type: "LIVING" }, 1210), 1);
  assert.equal(roomLight({ type: "BEDSIDE" }, 1380), 1);
  assert.equal(roomLight({ type: "KITCHEN" }, 1380), 0);
  assert.ok(weatherLight("storm", 0) > weatherLight("rain", 0));
});
function finite(...values) {
  for (const value of values)
    if (!Number.isFinite(value)) assert.fail("Invalid coordinate");
}
// On a plot the room floor can sit above the site's storey elevation.
// The clear opening in the trim must still have PlanDL's room-relative height.
function checkWindowTrim(plan, model) {
  const runs = wallRuns(plan, model);
  let checked = 0;
  for (const o of plan.openings) {
    if (o.type !== "WINDOW") continue;
    const axis = o.start.x === o.end.x ? "y" : "x";
    const a = Math.min(o.start[axis], o.end[axis]);
    const b = Math.max(o.start[axis], o.end[axis]);
    for (const { room, storey, vertical, holes } of runs) {
      if (o.room !== room.name || vertical !== (axis === "y")) continue;
      const hole = holes.find((h) => h.a === a && h.b === b);
      if (!hole) continue;
      const level = model.storeys[storey];
      const heights = openingHeights(
        room.roomHeight ?? level.height,
        level.basement,
      );
      assert.deepEqual(hole, { a, b, ...windowGlass(o, heights) }, room.name);
      assert.equal(
        holes.filter((h) => h.a < b && h.b > a).length,
        1,
        "one casing per opening",
      );
      checked++;
    }
  }
  assert.ok(checked > 0);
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
        checkWindowTrim(plan, model);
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
          assert.ok(departureTime(465) > 445 && departureTime(465) < 462);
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
        if (h.id === "barn-loft") {
          const pendants = lamps.filter((l) => l.type === "LIVING");
          assert.ok(pendants.length);
          for (const l of pendants) {
            assert.equal(l.ceiling, plot ? 5.74 : 5.49);
            assert.ok(Math.abs(l.ceiling - l.drop - l.point.z) < 0.001);
          }
          if (plot) {
            for (const strip of ["under:33", "over:34"]) {
              const edge = model.solids.find(
                (s) => s.id === "House/slab:1:" + strip,
              );
              assert.equal(edge.lining, "inner-wall");
              assert.equal(edge.lined.length, 4);
            }
          }
        }
        const solids = model.solids.filter((s) => !isDrape(s));
        for (const name of Object.keys(designs)) {
          life.style(name);
          const details = closeups({ plan, life });
          for (const subject of ["Sleeping cat", "Coffee"]) {
            assert.ok(details.some((d) => d.name === subject));
            const anchor = life.root.getObjectByName(subject);
            const selected = anchor.children.filter(
              (c) => c.visible && Object.hasOwn(designs, c.name),
            );
            assert.deepEqual(
              selected.map((c) => c.name),
              [name],
              subject,
            );
          }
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

test("Plot keeps the tour aligned to the same door and preserves light switches", () => {
  for (const h of catalog) {
    const site = JSON.parse(readFileSync("houses/" + h.id + ".plandl.json"));
    const [home, garden] = [false, true].map((plot) => {
      const { plan: raw } = resolveSource(houseSource(site, plot));
      const model = buildScene(raw);
      const plan = sitePlan(raw, model);
      const keys = layoutLights(plan, model, new Matrix4()).map((l) => l.key);
      return { model, keys };
    });
    for (const key of home.keys)
      assert.ok(garden.keys.includes(key), h.name + " " + key);
    const door = home.model.entrances.find((e) => e.id.startsWith("door@"));
    const target = garden.model.entrances.find((e) =>
      e.id.startsWith("House/door@"),
    );
    const start = { x: door.x, y: door.y, z: door.z, heading: 0.4 };
    const end = { ...start, x: start.x + 700, z: start.z + 800 };
    const route = { start, legs: [{ points: [start, end], look: 1.1 }] };
    const moved = moveItinerary(route, home.model, garden.model);
    assert.deepEqual(moved.start, {
      x: target.x,
      y: target.y,
      z: target.z,
      heading: 0.4,
      house: "House",
    });
    assert.deepEqual(
      moveItinerary(moved, garden.model, home.model).legs,
      route.legs,
    );
  }
});

test("Court House has a paved landing flush with the terrace steps", () => {
  const source = readFileSync("houses/court-house.plandl.json", "utf8");
  const site = JSON.parse(source);
  assert.deepEqual(site["plot:Garden"]["path:TerraceWalk"], {
    from: "Bay",
    to: "Landing",
    width: 1200,
  });
  const { plan } = resolveSource(source);
  const { solids } = buildScene(plan);
  const edge = solids
    .filter((s) => s.id.startsWith("Landing/slab:"))
    .flatMap((s) => s.footprint);
  const y = Math.max(...edge.map((p) => p.y));
  const xs = edge.filter((p) => p.y === y).map((p) => p.x);
  const step = solids.find(
    (s) =>
      s.id.startsWith("House/steps@") && s.footprint.some((p) => p.y === y),
  );
  assert.ok(step);
  assert.deepEqual(
    step.footprint
      .filter((p) => p.y === y)
      .map((p) => p.x)
      .sort((a, b) => a - b),
    [Math.min(...xs), Math.max(...xs)],
  );
});

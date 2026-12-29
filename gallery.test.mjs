import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import {
  area,
  clipConvex,
  openingHeights,
  windowGlass,
} from "@plandl/core/geometry";
import { interior, wallRuns } from "./engine/interior.js";
import { exteriorWindows, reveals } from "./engine/details.js";
import { Box2, Group, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { buildScene, WalkWorld } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { diningModel } from "./engine/dining.js";
import { bathroomModel } from "./engine/bathroom.js";
import {
  layoutLights,
  lightingUniforms,
  updateGlazing,
} from "./engine/lighting.js";
import {
  batches,
  houseNames,
  meshFor,
  isSiteObject,
} from "./engine/geometry.js";
import { walkEntry, walkingEntrances } from "./engine/course.js";
import { driveway, driveAt } from "./engine/departure.js";
import { designs } from "./engine/styles.js";
import { inhabited, isDrape } from "./engine/inhabited/index.js";
import { Exploded, layerLayout, offsets } from "./engine/exploded.js";
import { movingParts } from "./engine/origami.js";
import { frontage, streets } from "./engine/neighbourhood/street.js";
import { miniatureCamera } from "./engine/miniature.js";
import { prepareLens } from "./engine/miniature-lens.js";
import { cameraTrack, paperLayout } from "./engine/unfold.js";
import { flyover, flyoverBounds, exteriorTrack } from "./engine/cinematic.js";
import { seasonAt, daylight } from "@plandl/3d";
import { dayClock } from "./engine/day-clock.js";
import { departureTime, roomLight } from "./engine/day.js";
import { seasonFrame } from "./engine/seasons.js";
import { weatherLight } from "./engine/weather.js";
import { moveItinerary, moveWalker } from "./engine/tour-state.js";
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

test("Back takes one step from inspection to the stack and then to the prior view", () => {
  const diagram = Object.create(Exploded.prototype);
  const calls = [];
  diagram.go = (amount, focus, duration, closing = false) => {
    calls.push([amount, focus, closing]);
    diagram.focus = focus;
  };
  diagram.focus = 0;
  diagram.toggle(true);
  assert.deepEqual(calls, [[1, null, false]]);
  diagram.toggle(true);
  assert.deepEqual(calls.at(-1), [0, null, true]);
});

test("Day to night gives the car ten seconds and finishes at the following dawn", () => {
  for (const dayOfYear of [80, 172, 365]) {
    const settings = {
      dayOfYear,
      latitude: 51.5,
      longitude: -0.1,
      utcOffset: 0,
    };
    const today = daylight(settings);
    const tomorrow = (dayOfYear % 365) + 1;
    const next = daylight({ ...settings, dayOfYear: tomorrow });
    const clock = dayClock(settings, true);
    assert.ok(clock.sample(0).minutes < today.sunrise);
    assert.ok(clock.leave > today.sunrise);
    assert.ok(clock.duration > dayClock(settings, false).duration + 9);
    let driving = 0,
      previous = 0;
    for (let t = 0; t < clock.duration; t += 0.05) {
      const sample = clock.sample(t);
      const minute =
        sample.minutes + (sample.dayOfYear === tomorrow ? 1440 : 0);
      assert.ok(
        minute >= previous && minute - previous < (previous ? 10 : 1440),
      );
      if (minute >= clock.leave && minute < clock.leave + 17) driving += 0.05;
      previous = minute;
    }
    assert.ok(Math.abs(driving - 10) < 0.1);
    const end = clock.sample(clock.duration);
    assert.equal(end.dayOfYear, tomorrow);
    assert.ok(Math.abs(end.minutes - next.sunrise - 10) < 0.01);
    const repeat = dayClock({ ...settings, ...end }, true, true);
    assert.deepEqual(repeat.sample(0), end);
    assert.ok(repeat.leave > end.minutes);
    assert.equal(
      repeat.sample(repeat.duration).dayOfYear,
      (tomorrow % 365) + 1,
    );
  }
});

test("aerial views resolve thin window bars and return to the Walk near plane", () => {
  const camera = new PerspectiveCamera(38, 1.6, 0.05, 500);
  const model = { bounds: { max: { z: 9500 } } };
  const depth = (z) =>
    Math.round(
      ((new Vector3(0, 0, -z).applyMatrix4(camera.projectionMatrix).z + 1) *
        0xffffff) /
        2,
    );
  camera.position.z = 65;
  prepareLens({ camera, model }, false);
  assert.ok(depth(100.001) > depth(100));
  camera.position.z = 1.6;
  prepareLens({ camera, model }, false);
  assert.equal(camera.near, 0.05);
});
// On a plot the room floor can sit above the site's storey elevation.
// The clear opening in the trim must still have PlanDL's room-relative height.
function checkWindowTrim(plan, model) {
  // The back edge of each trim piece must meet the exterior face without
  // protruding into the plaster opening (visible through the glass in Walk).
  const windows = exteriorWindows(plan, model).filter((w) => !w.combined);
  const trim = reveals(windows);
  const instance = new Matrix4();
  let index = 0;
  for (const win of windows) {
    const opening = plan.openings.find(
      (o) => (o.prefix ?? "") + "window@" + o.location.line === win.id,
    );
    assert.equal(win.tall, !!opening.tall);
    const face = win.point(0, win.face);
    const normal = win.point(0, win.face + 1);
    for (let j = 0; j < (opening.tall ? 3 : 4); j++) {
      trim.getMatrixAt(index++, instance);
      const bottom = new Vector3(0, 0, -0.5).applyMatrix4(instance).z;
      assert.equal(bottom < win.z - 0.00001, j === 3, win.id + " sill");
      // Local positive Y points inwards for the tangent used by reveals.
      const back = new Vector3(0, 0.5, 0).applyMatrix4(instance);
      const offset =
        (back.x - face.x) * (normal.x - face.x) +
        (back.y - face.y) * (normal.y - face.y);
      assert.ok(Math.abs(offset) < 0.00001, win.id + " trim offset " + offset);
    }
  }
  assert.equal(trim.count, index);
  trim.geometry.dispose();
  trim.material.dispose();
  trim.dispose();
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

test("stair and void openings stay clear of trim while the kitchen keeps its lintel", () => {
  const lodge = JSON.parse(readFileSync("houses/library-lodge.plandl.json"));
  for (const plot of [false, true]) {
    const { plan: raw } = resolveSource(houseSource(lodge, plot));
    const scene = buildScene(raw),
      plan = sitePlan(raw, scene);
    const model = siteFeatures(scene, plan);
    const runs = wallRuns(plan, model);
    const wall = (name, vertical, sign) =>
      runs.find(
        (r) =>
          r.room.name === (plot ? "House/" : "") + name &&
          r.vertical === vertical &&
          r.sign === sign,
      );
    const stair = wall("Living", false, -1);
    const voidEdge = wall("UpperHall", false, 1);
    const kitchen = wall("Living", true, -1);
    for (const style of Object.keys(designs)) {
      const trim = interior(
        plan,
        model,
        new Matrix4(),
        style,
        lightingUniforms([]),
      );
      // Probe just inside the wall at the centre of each opening, floor to ceiling.
      function across(run) {
        const { a, b } = run.holes[0];
        const along = (a + b) / 2,
          into = run.face + run.sign * 6;
        const x = (run.vertical ? into : along) / 1000;
        const y = (run.vertical ? along : into) / 1000;
        const heights = [],
          matrix = new Matrix4();
        for (const mesh of trim.children) {
          if (!mesh.isInstancedMesh || mesh.userData.storey !== run.storey)
            continue;
          mesh.geometry.computeBoundingBox();
          for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, matrix);
            const { min, max } = mesh.geometry.boundingBox
              .clone()
              .applyMatrix4(matrix);
            if (min.x < x && x < max.x && min.y < y && y < max.y)
              heights.push(Math.round(1000 * min.z - run.floor));
          }
        }
        return heights;
      }
      assert.deepEqual(across(stair), [], style);
      assert.deepEqual(across(voidEdge), [], style);
      assert.ok(across(kitchen).includes(2100), style);
      trim.dispose();
    }
  }
});

test("flush window trim leaves the counter, sink surround and dishwasher top clear", () => {
  const barn = JSON.parse(readFileSync("houses/barn-loft.plandl.json"));
  for (const source of [
    houseSource(barn, false),
    houseSource(barn, true),
    readFileSync("examples/kitchen-furniture.plandl.json", "utf8"),
  ]) {
    const { plan: raw } = resolveSource(source);
    const scene = buildScene(raw),
      plan = sitePlan(raw, scene);
    const model = siteFeatures(scene, plan);
    const tops = [];
    for (const s of model.solids) {
      if (s.kind !== "furniture") continue;
      for (const p of s.parts ?? [])
        if (p.material === "stone")
          tops.push({
            z: p.top,
            bounds: new Box2().setFromPoints(p.footprint),
          });
    }
    assert.ok(tops.length);
    for (const style of Object.keys(designs)) {
      const trim = interior(
        plan,
        model,
        new Matrix4(),
        style,
        lightingUniforms([]),
      );
      const matrix = new Matrix4();
      let exposed = 0;
      for (const mesh of trim.children) {
        if (!mesh.isInstancedMesh) continue;
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          const { min, max } = mesh.geometry.boundingBox
            .clone()
            .applyMatrix4(matrix);
          min.multiplyScalar(1000);
          max.multiplyScalar(1000);
          if (Math.abs(max.z - min.z - 65) < 0.05) exposed++;
          for (const { z, bounds } of tops) {
            if (Math.abs(z - max.z) > 0.05) continue;
            const overlap = bounds.clone().intersect({ min, max });
            assert.ok(
              overlap.max.x - overlap.min.x < 0.05 ||
                overlap.max.y - overlap.min.y < 0.05,
              style + " coplanar sill",
            );
          }
        }
      }
      assert.ok(exposed > 0, "unobstructed sills remain");
      trim.dispose();
    }
  }
});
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
          checkCarportWalks(raw, model);
          assert.deepEqual([...buildings], ["House"]);
          assert.equal(plan.plot.gates.length, 2);
          assert.ok(model.solids.some((s) => s.material === "water"));
          assert.ok(model.solids.some((s) => s.material === "car"));
          assert.ok(model.trees.length >= 3);
          const spruce = model.trees.find((t) => t.type === "CONIFER");
          assert.ok(spruce);
          // All gallery plots face the road along the bottom edge.
          // Keep the whole crown behind the house, clear of the pool deck.
          const house = raw.sockets.find((s) => s.name === "House").bounds;
          assert.ok((spruce.y - spruce.r) * 1000 > house.maxY);
          for (const { bounds } of raw.sockets) {
            const x = spruce.x * 1000,
              y = spruce.y * 1000;
            const dx = Math.max(bounds.minX - x, 0, x - bounds.maxX);
            const dy = Math.max(bounds.minY - y, 0, y - bounds.maxY);
            assert.ok(Math.hypot(dx, dy) > spruce.r * 1000);
          }
          const strand = model.festive.find((s) => s.kind === "tree");
          assert.ok(strand?.bulbs.length > 0);
          assert.equal(strand.star.x, Math.round(spruce.x * 1000));
          assert.equal(strand.star.y, Math.round(spruce.y * 1000));
          assert.ok(strand.star.z > (spruce.z + spruce.h) * 1000);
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
          assert.equal(departureTime(530, 520), 455);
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
        const firstShot = flight.pose(0);
        assert.ok(firstShot.position.distanceTo(camera.position) < 1e-6);
        if (plot) {
          const world = new WalkWorld({
            ...model,
            entrances: walkingEntrances(model),
          });
          const { spot, entry } = walkEntry(model, world);
          const end = world.move(spot, entry.x - spot.x, entry.y - spot.y);
          assert.ok(world.outdoors(spot.x, spot.y, spot.z));
          assert.ok(!world.outdoors(end.x, end.y, end.z));
          const { min, max } = flyoverBounds(model);
          const house = plan.plans.find((p) => p.name === "House").bounds;
          const sheetView = {
            plan,
            model,
            options: { roof: true },
            camera: camera.clone(),
            controls: { target: tiny.target },
          };
          const sheet = paperLayout(sheetView);
          assert.deepEqual(sheet.bounds, house);
          const draw = cameraTrack(sheetView, { span: 60 }, sheet);
          draw(0.4);
          sheetView.camera.updateMatrixWorld();
          for (let i = 0; i < h.storeys; i++) {
            const x = sheet.spread(i, 0.4);
            if (i)
              assert.ok(
                x - sheet.spread(i - 1, 0.4) > (house.maxX - house.minX) / 1000,
              );
            for (const u of [house.minX, house.maxX])
              for (const v of [house.minY, house.maxY]) {
                const p = new Vector3(x + u / 1000, v / 1000, 0).project(
                  sheetView.camera,
                );
                assert.ok(
                  Math.max(Math.abs(p.x), Math.abs(p.y)) < 1,
                  "Both sheets fit during furnishing",
                );
              }
          }
          draw(1);
          assert.ok(
            sheetView.camera.position.distanceTo(camera.position) < 1e-6,
          );
          assert.ok(max.x - min.x < model.bounds.max.x - model.bounds.min.x);
          assert.ok(max.y - min.y < model.bounds.max.y - model.bounds.min.y);
          const close = flight.pose(flight.duration * 0.7);
          assert.ok(
            close.target.x * 1000 > house.minX &&
              close.target.x * 1000 < house.maxX,
          );
          assert.ok(
            close.target.y * 1000 > house.minY &&
              close.target.y * 1000 < house.maxY,
          );
        }
        for (const t of [0, 0.5, 1]) {
          const pose = flight.pose(t * flight.duration);
          finite(
            ...pose.position.toArray(),
            ...pose.target.toArray(),
            pose.fov,
          );
        }
        const track = exteriorTrack(model);
        const box = flyoverBounds(model);
        for (const aspect of [0.6, 1.7])
          for (const a of [-1, 0, 1, 2, 3]) {
            const pose = track(a, aspect);
            const camera = new PerspectiveCamera(pose.fov, aspect, 0.05, 500);
            camera.up.set(0, 0, 1);
            camera.position.copy(pose.position);
            camera.lookAt(pose.target);
            camera.updateMatrixWorld();
            for (const x of [box.min.x, box.max.x])
              for (const y of [box.min.y, box.max.y])
                for (const z of [box.min.z, box.max.z]) {
                  const p = new Vector3(x, y, z)
                    .multiplyScalar(0.001)
                    .project(camera);
                  assert.ok(
                    Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
                  );
                }
          }
        const [road] = streets(frontage(plan, model));
        assert.ok(road.road);
        finite(...road.frame.elements);
        const life = inhabited(plan, model);
        const glazing = {
          plan,
          model,
          materials: new Map([
            ["pane", {}],
            ["glass", {}],
          ]),
          lighting: lightingUniforms([]),
          windowDusk: weatherLight("storm", 0),
        };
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
          assert.ok(details.some((d) => d.name === "Television"));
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
          for (const d of details) {
            finite(...d.position.toArray(), ...d.target.toArray());
            updateGlazing({ ...glazing, camera: d });
            assert.equal(glazing.lighting.windowGain.value, 0, d.name);
            assert.equal(glazing.materials.get("pane").opacity, 0.19, d.name);
          }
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
    const world = new WalkWorld(home.model);
    for (const i of home.model.storeys.keys()) {
      const p = { ...world.start(i), heading: 0.31, pitch: -0.17 };
      const there = moveWalker(p, home.model, garden.model, "solid");
      assert.equal(there.plan, "House");
      assert.equal(there.walker.x - p.x, target.x - door.x, h.id);
      assert.equal(there.walker.y - p.y, target.y - door.y, h.id);
      assert.equal(there.walker.z - p.z, target.z - door.z, h.id);
      const back = moveWalker(there.walker, garden.model, home.model, "solid");
      assert.deepEqual(back.walker, p);
      assert.equal(back.plan, undefined);
    }
  }
});

function checkCarportWalks(plan, model) {
  const walks = plan.paths.filter((p) => p.from === "Bay");
  const entrance = walks.find((p) => p.to === "House");
  const terrace = walks.find((p) => p.to.startsWith("House.Terrace"));
  const house = plan.sockets.find((s) => s.name === "House");
  assert.deepEqual(entrance.points.at(-1), house.entrance.point);
  const foot = terrace.points.at(-1);
  assert.notDeepEqual(foot, house.entrance.point);
  assert.ok(
    model.solids.some(
      (s) =>
        s.id.startsWith("House/steps@") &&
        s.footprint.some((a, i, ring) => {
          const b = ring[(i + 1) % ring.length];
          return (a.x + b.x) / 2 === foot.x && (a.y + b.y) / 2 === foot.y;
        }),
    ),
    "the path meets the middle of the terrace steps",
  );

  // PlanDL cuts shared sections out of subsequent walks. Check the actual
  // paving across the whole route, including junctions and surrounds.
  const paved = model.solids.filter((s) => s.id.startsWith("path:"));
  for (const walk of [entrance, terrace]) {
    assert.equal(walk.width, 1200);
    assert.ok(walk.polygons.length);
    for (const piece of walk.polygons) {
      const coverage = paved.reduce(
        (sum, s) => sum + area(clipConvex(s.footprint, piece)),
        0,
      );
      assert.ok(
        Math.abs(coverage - area(piece)) < 1,
        walk.name + " has a gap or duplicate paving",
      );
    }
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Group, Vector2, Vector3 } from "three";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { galleryPlots } from "./gallery-plots.mjs";
import { catalog, configurations, plotIndex, houseSource } from "./houses.js";
import { flyoverBounds } from "./engine/cinematic.js";
import { overviewShot } from "./engine/framing.js";
import { cameraTrack, paperLayout } from "./engine/unfold.js";
import {
  mainHouse,
  nextOrientation,
  orientedSource,
  pivot,
  turnWalker,
  houseMotion,
} from "./engine/orientation.js";

test("the four turns and their reflections cover all eight configurations", () => {
  const indices = new Set();
  for (const state of configurations) {
    indices.add(plotIndex(state));
    let turn = state;
    for (let i = 0; i < 4; i++) turn = nextOrientation(turn, "rotate");
    assert.deepEqual(turn, state);
    const mirror = nextOrientation(state, "mirror");
    assert.equal(mirror.rotate, (360 - state.rotate) % 360);
    assert.deepEqual(nextOrientation(mirror, "mirror"), state);
  }
  assert.equal(indices.size, 8);
});

test("a person moves with their room and retains the same eye height and pitch", () => {
  const p = { x: 4200, y: 6800, z: 2800, pitch: 0.24, heading: 0 };
  const center = { x: 5200, y: 5100 };
  const turned = turnWalker(p, center, center, "rotate");
  assert.deepEqual(turned, { ...p, x: 6900, y: 6100, heading: -Math.PI / 2 });
  const mirrored = turnWalker(p, center, center, "mirror");
  assert.deepEqual(mirrored, { ...p, x: 6200, heading: Math.PI });
  assert.deepEqual(turnWalker(mirrored, center, center, "mirror"), p);
});

test("a 3D turn and reflection animate the house while the site meshes keep their positions", () => {
  const scene = new Group(),
    house = new Group(),
    pool = new Group(),
    gate = new Group(),
    door = new Group();
  scene.add(house, pool, gate, door);
  const model = {
    resolvedPlan: {
      plans: [
        {
          name: "House",
          bounds: { minX: 2000, maxX: 10000, minY: 3000, maxY: 11000 },
        },
      ],
    },
  };
  const view = {
    scene,
    buckets: [{ mesh: house }, { mesh: pool, site: true }],
    doors: [
      { leaf: gate, solid: { id: "gate@1" } },
      { leaf: door, solid: { id: "House/door@1" } },
    ],
    lamps: [],
    reflections: [],
    fires: [],
  };
  const motion = houseMotion(view, model);
  const v = new Vector3(9, 8, 1);
  motion.pose("rotate", 0.5);
  assert.ok(house.localToWorld(v.clone()).distanceTo(v) > 0.5);
  motion.pose("rotate", 1);
  assert.ok(
    house.localToWorld(v.clone()).distanceTo(new Vector3(7, 4, 1)) < 1e-6,
  );
  motion.pose("mirror", 1);
  assert.ok(
    door.localToWorld(v.clone()).distanceTo(new Vector3(3, 8, 1)) < 1e-6,
  );
  for (const fixed of [pool, gate])
    assert.deepEqual(fixed.localToWorld(v.clone()), v);
  motion.restore();
  assert.ok([pool, gate, door, house].every((node) => node.parent === scene));
  assert.equal(scene.children.length, 4);
});

function checkCameras(plan, model) {
  for (const aspect of [390 / 844, 1280 / 720]) {
    const camera = new PerspectiveCamera(38, aspect, 0.05, 1000);
    camera.up.set(0, 0, 1);
    for (const look of ["top", "outside"]) {
      const view = {
        camera,
        plan,
        model,
        options: { roof: look === "outside" },
        controls: { target: new Vector3() },
        canvas: {},
      };
      const shot = overviewShot(view, look);
      const { min, max } =
        look === "outside" && plan.plot ? flyoverBounds(model) : model.bounds;
      if (
        plan.plot &&
        look === "outside" &&
        model.entrances.some((e) => e.id.includes("/door@"))
      ) {
        assert.equal(shot.target.x, (min.x + max.x) / 2000);
        assert.equal(shot.target.y, (min.y + max.y) / 2000);
      }
      view.controls.target.copy(shot.target);
      camera.position.copy(shot.position);
      camera.lookAt(shot.target);
      camera.updateMatrixWorld();
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const point = new Vector3(x, y, z)
              .multiplyScalar(0.001)
              .project(camera);
            assert.ok(
              Math.max(...point.toArray().map(Math.abs)) < 1,
              look === "top" ? "entire scene fits" : "entire house fits",
            );
          }
      const end = camera.quaternion.clone();
      const track = cameraTrack(view, { span: 60 }, paperLayout(view));
      track(0);
      track(1);
      assert.ok(camera.position.distanceTo(shot.position) < 1e-6);
      assert.ok(Math.abs(end.dot(camera.quaternion)) > 1 - 1e-6);
    }
  }
}

function centreOf({ footprint }) {
  const sum = new Vector2();
  for (const point of footprint) sum.add(point);
  return sum.divideScalar(footprint.length);
}

function checkSeating(plan, model) {
  // A kitchen and living room can share one seating group across a merge.
  const house = mainHouse(plan)?.plan ?? plan;
  const spaces = new Map(
    [...house.rooms, ...house.terraces].map((r) => [r.name, r.compound]),
  );
  function faces(item, target) {
    // PlanDL puts the back edge first. Allow angled seating within 60°.
    const [back, , , front] = item.footprint;
    const facing = new Vector2().subVectors(front, back).normalize();
    const towards = centreOf(target).sub(centreOf(item)).normalize();
    assert.ok(
      facing.dot(towards) > 0.5,
      `${item.type} in ${item.room} faces past its nearest ${target.type}`,
    );
  }
  for (const item of house.furniture) {
    if (!["ARMCHAIR", "SOFA", "TV_STAND"].includes(item.type)) continue;
    const tv = item.type === "TV_STAND";
    const origin = centreOf(item);
    const distance = (f) => origin.distanceToSquared(centreOf(f));
    const nearby = house.furniture.filter(
      (f) =>
        f.storey === item.storey &&
        spaces.get(f.room) === spaces.get(item.room) &&
        (tv ? f.type === "SOFA" : f.tableType === "COFFEE"),
    );
    if (!nearby.length) continue;
    const closest = nearby.reduce((a, b) => (distance(a) < distance(b) ? a : b));
    faces(item, closest);
    if (tv) faces(closest, item);
  }

  // Table and desk chairs are generated by the compiler, including in pavilions.
  const byId = new Map(model.solids.map((s) => [s.id, s]));
  for (const chair of model.solids) {
    if (!chair.id.includes(":chair:")) continue;
    const table = centreOf(byId.get(chair.id.split(":chair:")[0]));
    const back = chair.parts.reduce((a, b) => (a.top > b.top ? a : b));
    assert.ok(
      table.distanceTo(centreOf(back)) > table.distanceTo(centreOf(chair)),
      chair.id + " has its backrest toward the table or desk",
    );
  }
}

const sites = await galleryPlots();
for (const { id, storeys } of catalog) {
  test(id + " has eight checked house placements on one fixed plot", () => {
    const original = JSON.parse(
      readFileSync("houses/" + id + ".plandl.json", "utf8"),
    );
    const plots = sites[id];
    assert.equal(plots.length, 8);
    const { "building:House": base, ...surroundings } = original["plot:Garden"];
    let centre, driveway;
    for (const state of configurations) {
      const { "building:House": house, ...fixed } = plots[plotIndex(state)];
      assert.deepEqual(fixed, surroundings);
      assert.equal(house.rotate, state.rotate);
      assert.equal(house.mirror, state.mirror);
      for (const plot of [true, false]) {
        const source = orientedSource(
          houseSource(original, plot),
          state,
          plots,
        );
        const { plan } = resolveSource(source);
        assert.deepEqual(
          plan.diagnostics.filter((d) => d.severity !== "advice"),
          [],
        );
        const model = buildScene(plan);
        assert.equal(model.storeys.length, storeys);
        checkSeating(plan, model);
        checkCameras(plan, model);
        if (!plot) continue;
        const building = plan.plans.find((p) => p.name === "House");
        assert.equal(building.rotate, state.rotate);
        assert.equal(building.mirror, state.mirror);
        const position = pivot(model);
        centre ??= position;
        assert.ok(
          Math.abs(centre.x - position.x) <= 0.5 &&
            Math.abs(centre.y - position.y) <= 0.5,
        );
        const paths = Object.fromEntries(
          plan.paths.map((w) => [w.name, w.points]),
        );
        driveway ??= paths.Driveway;
        assert.deepEqual(paths.Driveway, driveway);
        const entry = plan.sockets.find((s) => s.name === "House").entrance
          .point;
        assert.deepEqual(paths.Walk.at(-1), entry);
        assert.deepEqual(paths.EntranceWalk.at(-1), entry);
        const foot = paths.TerraceWalk.at(-1);
        assert.ok(
          model.solids.some(
            (s) =>
              s.id.startsWith("House/steps@") &&
              s.footprint.some((a, i, ring) => {
                const b = ring[(i + 1) % ring.length];
                return (a.x + b.x) / 2 === foot.x && (a.y + b.y) / 2 === foot.y;
              }),
          ),
          "the carport walk reaches the terrace steps",
        );
      }
    }
  });
}

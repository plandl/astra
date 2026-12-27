import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { resolveSource } from "@plandl/core";
import { placeLabel } from "./node_modules/@plandl/svg/dist/labels.js";
import { buildScene, northInView } from "./engine/scene.js";
import { catalog, houseSource } from "./houses.js";
import { overviewShot } from "./engine/framing.js";
import { cameraTrack, paperLayout } from "./engine/unfold.js";
import {
  nextOrientation,
  sheetBearing,
  worldBearing,
  turnShot,
  worldOffset,
  paperSize,
  roomLayout,
  presentation,
  mirrorKey,
} from "./engine/orientation.js";

const orientations = [0, 90, 180, 270].flatMap((rotate) =>
  [false, true].map((mirror) => ({ rotate, mirror })),
);
function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);
}

test("a turn is clockwise on the current sheet, including after reflection", () => {
  for (const state of orientations) {
    const rotate = nextOrientation(state, "rotate");
    const mirror = nextOrientation(state, "mirror");
    for (const north of [0, 62, 180, 341]) {
      const onPage = sheetBearing(state, north);
      near(worldBearing(state, onPage), north);
      near(sheetBearing(rotate, north), (onPage + 90) % 360);
      near(sheetBearing(mirror, north), (360 - onPage) % 360);
    }
    assert.deepEqual(nextOrientation(mirror, "mirror"), state);
    let turn = state;
    for (let i = 0; i < 4; i++) turn = nextOrientation(turn, "rotate");
    assert.deepEqual(turn, state);
  }
});

test("the top camera and the folded sheets agree with the compass at all eight orientations", () => {
  for (const state of orientations) {
    const camera = new PerspectiveCamera();
    camera.up.set(0, 0, 1);
    const shot = turnShot(
      { position: new Vector3(6, -4.001, 50), target: new Vector3(6, -4, 0) },
      state,
    );
    camera.position.copy(shot.position);
    camera.lookAt(shot.target);
    camera.updateMatrixWorld();
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const sign = state.mirror ? -1 : 1;
    near((sign * northInView(23, right) + 360) % 360, sheetBearing(state, 23));
    const p = worldOffset({ x: -14, y: 3 }, state);
    const world = new Vector3(p.x, p.y, 0);
    near(world.dot(right) * sign, -14);
    near(world.dot(new Vector3(0, 0, 1).cross(right)), 3);
  }
});

test("rotate each drawing independently of the header, gaps and other floors", () => {
  const paper = {
    width: 64000,
    height: 23500,
    header: 1500,
    step: 22000,
    count: 3,
  };
  for (const rotate of [90, 270]) {
    const size = paperSize(paper, rotate);
    assert.deepEqual(size, {
      width: 70000,
      height: 21500,
      stride: 24000,
      across: 22000,
      down: 20000,
    });
    const back = paperSize({ ...paper, ...size, step: size.stride }, 90);
    assert.equal(back.width, paper.width);
    assert.equal(back.height, paper.height);
  }
  const single = paperSize(
    { width: 21000, height: 34000, header: 0, count: 1, step: 21000 },
    270,
  );
  assert.equal(single.width, 34000);
  assert.equal(single.height, 21000);
});

test("room names reflow to the displayed width while their anchor stays on the floor", () => {
  const room = {
    value: "Living and dining room",
    note: "16 m²",
    centre: { x: 4500, y: 1500 },
    shapes: [
      [
        { x: 500, y: 500 },
        { x: 8500, y: 500 },
        { x: 8500, y: 2500 },
        { x: 500, y: 2500 },
      ],
    ],
    members: [{ bounds: { minX: 500, minY: 500, maxX: 8500, maxY: 2500 } }],
    nameSize: 260,
    areaSize: 200,
    inset: 100,
    walls: [],
    obstacles: [],
  };
  for (const state of orientations) {
    const label = roomLayout(room, placeLabel, state);
    assert.deepEqual(label.at, room.centre);
    assert.equal(label.lines.length > 1, !!(state.rotate % 180));
    assert.equal(label.lines.join(" "), room.value);
  }
});

test("Rotate and Mirror keep a manually aimed camera, reverse picking and turn a walker in place", async () => {
  const camera = new PerspectiveCamera();
  camera.up.set(0, 0, 1);
  camera.position.set(2, -4, 10);
  const target = new Vector3(2, 1, 0);
  const view = {
    camera,
    controls: { target, enabled: true, update() {} },
    render() {},
    stopSpin() {},
    cancelFlight() {},
    place() {},
  };
  const events = new Map();
  const box = {
    style: {},
    addEventListener: (type, callback) => events.set(type, callback),
  };
  const stage = {
    box,
    threeD: true,
    viewer: { active: view },
    turnCompass() {},
  };
  const button = { setAttribute() {}, removeAttribute() {}, closest() {} };
  const controls = { rotate: button, mirror: button };
  const ui = presentation({
    reduced: { matches: true },
    busy: () => false,
    start() {},
    finish() {},
    fail: assert.fail,
  });
  ui.connect({
    stage,
    controls,
    orientation: { rotate: 0, mirror: false },
    render: () => assert.fail("unnecessary redraw"),
  });
  await ui.change("rotate");
  near(camera.position.x, 7);
  near(camera.position.y, 1);
  assert.equal(camera.position.z, 10);
  assert.ok(view.controls.enabled);
  await ui.change("mirror");
  assert.equal(box.style.transform, "scaleX(-1)");
  const canvas = {
    tagName: "CANVAS",
    getBoundingClientRect: () => ({ left: 15, right: 415 }),
  };
  const event = { type: "pointerdown", target: canvas, clientX: 65, pageX: 75 };
  events.get("pointerdown")(event);
  assert.equal(event.clientX, 365);
  assert.equal(event.pageX, 375);
  for (const key of ["ArrowLeft", "ArrowRight", "a", "D", "w", "Shift"])
    assert.equal(mirrorKey(mirrorKey(key)), key);
  assert.equal(mirrorKey("ArrowLeft"), "ArrowRight");
  await ui.change("rotate");
  near(camera.position.x, 2);
  near(camera.position.y, -4);
  const walker = { x: 321, y: 678, z: 3100, heading: 0, pitch: 0.15 };
  view.walking = { walker, keys: new Set(["left"]) };
  await ui.change("rotate");
  assert.deepEqual(walker, {
    x: 321,
    y: 678,
    z: 3100,
    heading: -Math.PI / 2,
    pitch: 0.15,
  });
  assert.equal(view.walking.keys.size, 0);
  await ui.change("mirror");
  assert.equal(box.style.transform, "");
});

test("every gallery house and plot fits the rotated 3D and Outside cameras on desktop and phone", () => {
  for (const { id } of catalog) {
    const site = JSON.parse(
      readFileSync(
        new URL(`./houses/${id}.plandl.json`, import.meta.url),
        "utf8",
      ),
    );
    for (const plot of [false, true]) {
      const { plan } = resolveSource(houseSource(site, plot));
      assert.equal(!!plan.plot, plot);
      const model = buildScene(plan);
      const { min, max } = model.bounds;
      for (const aspect of [390 / 844, 1280 / 720]) {
        const camera = new PerspectiveCamera(38, aspect, 0.05, 1000);
        camera.up.set(0, 0, 1);
        for (const orientation of orientations)
          for (const look of ["top", "outside"]) {
            const view = {
              camera,
              orientation,
              plan,
              model,
              options: { roof: look === "outside" },
              controls: { target: new Vector3() },
              canvas: {},
            };
            const shot = overviewShot(view, look);
            view.controls.target.copy(shot.target);
            camera.position.copy(shot.position);
            camera.lookAt(shot.target);
            camera.updateMatrixWorld();
            for (const x of [min.x, max.x])
              for (const y of [min.y, max.y])
                for (const z of [min.z, max.z]) {
                  const p = new Vector3(x, y, z)
                    .multiplyScalar(0.001)
                    .project(camera);
                  assert.ok(
                    Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
                    `${id} plot=${plot} ${aspect} ${look} ${orientation.rotate}`,
                  );
                }
            const end = camera.quaternion.clone();
            const track = cameraTrack(view, { span: 60 }, paperLayout(view));
            track(0);
            const right = new Vector3(1, 0, 0).applyQuaternion(
              camera.quaternion,
            );
            const north = northInView(23, right);
            near(
              (360 + (orientation.mirror ? -north : north)) % 360,
              sheetBearing(orientation, 23),
            );
            track(1);
            near(camera.position.distanceTo(shot.position), 0);
            near(Math.abs(end.dot(camera.quaternion)), 1);
          }
      }
    }
  }
});

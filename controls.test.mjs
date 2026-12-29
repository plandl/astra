import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Raycaster, Vector3 } from "three";
import { memoryStorage } from "./node_modules/@plandl/viewer/dist/storage.js";
import { conditions } from "./engine/conditions.js";
import {
  mobileFrame,
  overviewShot,
  registerSheet,
  shiftLens,
} from "./engine/framing.js";

function panel() {
  return {
    dayOfYear: 80,
    minutes: 840,
    read() {
      return { dayOfYear: this.dayOfYear, minutes: this.minutes };
    },
    set({ dayOfYear, minutes }) {
      Object.assign(this, { dayOfYear, minutes });
    },
  };
}

test("Astra remembers the chosen clock and weather, independently of demo frames", () => {
  const store = memoryStorage(),
    clock = panel();
  const first = conditions(clock, () => store);
  assert.equal(first.weather, "clear");
  assert.equal(clock.selected, undefined);
  const evening = { dayOfYear: 365, minutes: 1387.5 };
  clock.set(evening);
  first.save(clock.read());
  clock.set({ dayOfYear: 15, minutes: 360 });
  first.save({ weather: "rain" });
  assert.deepEqual(clock.selected, { ...evening, weather: "rain" });
  first.preview({ dayOfYear: 315, minutes: 953, weather: "clear" });
  assert.equal(first.weather, "clear");
  assert.deepEqual(clock.read(), { dayOfYear: 315, minutes: 953 });
  const next = panel();
  const second = conditions(next, () => store);
  assert.deepEqual(next.read(), evening);
  assert.equal(second.weather, "rain");
  second.reset();
  assert.equal(second.weather, "clear");
  assert.deepEqual(next.read(), panel().read());
  assert.equal(next.selected, undefined);
  const fresh = panel();
  assert.equal(conditions(fresh, () => store).weather, "clear");
  assert.equal(fresh.selected, undefined);
});

test("unavailable storage and invalid clock records leave controls usable", () => {
  for (const entry of [
    "{",
    null,
    ...[
      { dayOfYear: 0 },
      { dayOfYear: 366 },
      { minutes: 1440 },
      { minutes: "840" },
      { weather: "unknown" },
    ].map((patch) =>
      JSON.stringify({
        dayOfYear: 42,
        minutes: 310,
        weather: "rain",
        ...patch,
      }),
    ),
  ]) {
    const clock = panel();
    const prefs = conditions(clock, () => {
      if (entry === null) throw Error("Storage blocked");
      return { getItem: () => entry };
    });
    assert.equal(clock.selected, undefined);
    assert.equal(prefs.weather, "clear");
    prefs.save({ weather: "storm" });
    assert.equal(prefs.weather, "storm");
    prefs.reset();
    assert.equal(prefs.weather, "clear");
  }
});

test("mobile overviews fit between live controls and pointer rays follow the offset", () => {
  for (const [width, height, top, bottom] of [
    [390, 844, 175, 736],
    [390, 844, 291, 736],
    [320, 568, 281, 464],
    [568, 320, 166, 267],
    [667, 375, 166, 315],
    [844, 390, 112, 390],
  ]) {
    const canvas = { width, height, top: 0, bottom: height };
    const frame = mobileFrame(
      canvas,
      { bottom: top },
      { top: bottom, height: height - bottom },
      true,
    );
    const camera = new PerspectiveCamera(38, 1, 0.05, 500);
    camera.up.set(0, 0, 1);
    const bounds = {
      min: new Vector3(-7000, -5000, 0),
      max: new Vector3(7000, 5000, 8600),
    };
    const viewer = {
      camera,
      model: { bounds, entrances: [] },
      plan: {},
      canvas: { clientWidth: width, clientHeight: height },
      controls: { target: new Vector3() },
    };
    for (const look of ["outside", "top"]) {
      const { position, target } = overviewShot(viewer, look);
      camera.position.copy(position);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      shiftLens(camera, width, height, frame.offset, frame.scale);
      const projected = target.clone().project(camera);
      assert.ok(
        Math.abs(((1 - projected.y) * height) / 2 - (top + bottom) / 2) < 1e-6,
      );
      for (const x of [-7, 7])
        for (const y of [-5, 5])
          for (const z of [0, 8.6]) {
            const point = new Vector3(x, y, z).project(camera);
            const row = ((1 - point.y) * height) / 2;
            assert.ok(Math.abs(point.x) < 1 && row >= top && row <= bottom);
          }
      const ray = new Raycaster();
      ray.setFromCamera(projected, camera);
      assert.ok(ray.ray.distanceToPoint(target) < 1e-6);
      assert.deepEqual(camera.position, position);
      shiftLens(camera, width, height, 0);
      assert.equal(camera.view.enabled, false);
      assert.equal(camera.zoom, 1);
      assert.ok(Math.abs(target.clone().project(camera).y) < 1e-6);
    }
    const walk = mobileFrame(
      canvas,
      { bottom: top },
      { top: bottom, height: height - bottom },
      false,
    );
    assert.equal(walk.scale, 1);
    assert.equal(walk.offset, frame.offset);
  }
});

test("folding a plan registers its storeys without shifting the original drawing twice", () => {
  const camera = new PerspectiveCamera();
  shiftLens(camera, 640, 400, 60, 0.5);
  const layout = { span: 40, positions: new Map([["upper", { x: 1, y: -4 }]]) };
  const result = registerSheet(layout, camera);
  assert.equal(result.span, 20);
  assert.equal(result.positions.get("upper").y, 2);
  assert.equal(layout.positions.get("upper").y, -4);
  assert.deepEqual(registerSheet(layout, camera), result);
});

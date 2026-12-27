import test from "node:test";
import assert from "node:assert/strict";
import { Comparison } from "./engine/comparison.js";

// No WebGL needed to check the stage contract and lifetime of the canvases.
class Renderer {
  builds = 0;
  camera = { fov: 70, updateProjectionMatrix() {} };
  show(scene, options) {
    this.builds++;
    this.scene = scene;
    this.set(options);
  }
  set(options) {
    this.options = options;
  }
  setShading(value) {
    this.shading = value;
  }
  setWalking(value) {
    this.walkMode = value;
  }
  setModelView(view) {
    this.modelView = view;
    this.walking = view.walk ? { walker: { ...view.walk, z: 0 } } : undefined;
  }
  get isWalking() {
    return !!this.walking;
  }
  stopSpin() {}
  cancelFlight() {}
  fit() {
    this.onRender();
  }
  place() {}
  dispose() {
    this.disposed = true;
  }
}
class Astra extends Renderer {}
class Basic extends Renderer {}

test("Basic and Astra share the pose, settings and scene, and reuse each renderer", async (t) => {
  const layers = new Set();
  const host = { append: (layer) => layers.add(layer) };
  let fades = 0;
  globalThis.document = {
    createElement: () => ({
      style: {},
      remove() {
        layers.delete(this);
      },
      animate() {
        assert.equal(layers.size, 2);
        fades++;
        return { finished: Promise.resolve() };
      },
    }),
  };
  globalThis.requestAnimationFrame = (f) => f();
  t.after(() => {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
  });
  const stage = new Comparison(host, Astra);
  const astra = stage.active;
  const scene = {},
    options = { roof: true, sun: { azimuth: 100 } };
  const pose = { doors: { gate: true }, camera: { fov: 52 } };
  stage.setWalking("solid");
  stage.setShading("on");
  stage.wheelZooms = true;
  stage.show(scene, options);
  stage.setModelView(pose);
  assert.equal(layers.size, 1);
  await stage.switchTo(Basic, true);
  const basic = stage.active;
  assert.equal(basic.scene, scene);
  assert.equal(basic.options, options);
  assert.deepEqual(stage.modelView, pose);
  assert.equal(basic.shading, "on");
  assert.equal(basic.walkMode, "solid");
  assert.equal(basic.wheelZooms, true);
  const step = { x: 1400, y: 2500, z: 430, heading: 1.4, pitch: -0.2 };
  stage.setModelView({ walk: { storey: 0 } });
  basic.walking.walker = step;
  await stage.switchTo(Astra, false);
  assert.equal(stage.active, astra);
  assert.deepEqual(astra.walking.walker, step);
  assert.deepEqual(stage.modelView.doors, {});
  assert.equal(astra.builds, 1);
  assert.equal(layers.size, 1);
  assert.equal(fades, 1);
  const changed = {};
  stage.show(changed, options);
  await stage.switchTo(Basic, true);
  assert.equal(stage.active, basic);
  assert.equal(basic.scene, changed);
  assert.equal(basic.builds, 2);
  assert.equal(fades, 2);
  class Broken extends Renderer {
    show() {
      throw Error("unavailable");
    }
  }
  await assert.rejects(stage.switchTo(Broken, true), /unavailable/);
  assert.equal(stage.active, basic);
  assert.equal(layers.size, 1);
  stage.dispose();
  assert.ok(astra.disposed && basic.disposed);
  assert.equal(layers.size, 0);
});

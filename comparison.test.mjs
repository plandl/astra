import test from "node:test";
import assert from "node:assert/strict";
import { Comparison } from "./engine/comparison.js";
import { startPlanner, tourPlan } from "./engine/tour-state.js";

// No WebGL needed to check the stage contract and lifetime of the canvases.
class Renderer {
  builds = 0;
  fires = ["A", "B"].map((id) => ({ solid: { id }, lit: false }));
  showFires() {
    this.burning = this.fires.filter((f) => f.lit).map((f) => f.solid.id);
  }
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

test("3D Build adopts a prepared scene, canvas and in-flight route once", async (t) => {
  const scene = { solids: [] },
    layer = { remove() {} },
    view = new Astra();
  view.show(scene, { roof: true });
  const stage = new Comparison(
    {
      append(element) {
        assert.equal(element, layer);
      },
    },
    Astra,
    { view, scene, layer },
  );
  stage.show(scene, { roof: false });
  assert.equal(stage.active, view);
  assert.equal(view.builds, 1);
  assert.equal(view.options.roof, false);
  const originalWorker = globalThis.Worker;
  let workers = 0,
    jobs = 0;
  globalThis.Worker = class {
    constructor() {
      workers++;
    }
    postMessage() {
      jobs++;
      queueMicrotask(() => this.onmessage({ data: { legs: [] } }));
    }
  };
  t.after(() => {
    if (originalWorker) globalThis.Worker = originalWorker;
    else delete globalThis.Worker;
  });
  startPlanner();
  const preview = { model: scene, plan: { rooms: [] } };
  const prepared = tourPlan(preview);
  assert.equal(tourPlan(preview), prepared);
  await prepared;
  assert.equal(tourPlan(preview), prepared);
  assert.equal(jobs, 1);
  await tourPlan({ ...preview, model: { ...scene } });
  assert.equal(jobs, 2);
  assert.equal(workers, 1);
  stage.dispose();
});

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
  stage.show(scene, { ...options, roof: false });
  assert.equal(astra.builds, 1);
  assert.equal(astra.options.roof, false);
  stage.show(scene, options);
  stage.setModelView(pose);
  assert.equal(layers.size, 1);
  astra.fires[0].lit = true;
  await stage.switchTo(Basic, true);
  const basic = stage.active;
  assert.deepEqual(basic.burning, ["A"]);
  basic.fires[0].lit = false;
  basic.fires[1].lit = true;
  basic.fires.reverse();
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
  assert.deepEqual(astra.burning, ["B"]);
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

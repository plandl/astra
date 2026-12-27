import test from "node:test";
import assert from "node:assert/strict";
import { Euler, Quaternion, Vector3 } from "three";
import { planLift } from "./engine/assembly.js";
import { transport } from "./engine/transport.js";

test("Walk to 2D clears the walls vertically and levels the drawing without roll", () => {
  const top = { position: new Vector3(5, 6, 25), fov: 40 };
  for (const yaw of [0, -Math.PI, Math.PI - 0.001, 1.2]) {
    const eye = {
      position: new Vector3(1, 2, 4.6),
      quaternion: new Quaternion().setFromEuler(new Euler(1.7, 0, yaw, "ZXY")),
      fov: 70,
    };
    const lift = planLift(eye, top);
    let last = lift(0);
    assert.ok(last.quaternion.angleTo(eye.quaternion) < 1e-7);
    assert.deepEqual(last.position, eye.position);
    for (let i = 1; i <= 100; i++) {
      const pose = lift(i / 100);
      if (i <= 30) {
        assert.equal(pose.position.x, eye.position.x);
        assert.equal(pose.position.y, eye.position.y);
      }
      assert.ok(pose.position.z > last.position.z && pose.fov < last.fov);
      const right = new Vector3(1, 0, 0).applyQuaternion(pose.quaternion);
      assert.ok(Math.abs(right.z) < 1e-8);
      assert.ok(last.quaternion.angleTo(pose.quaternion) < 0.08);
      last = pose;
    }
    assert.deepEqual(last.position, top.position);
    assert.equal(last.fov, top.fov);
    assert.ok(last.quaternion.angleTo(new Quaternion()) < 1e-7);
  }
});

test("construction runs without player elements and finishes on Escape", async (t) => {
  globalThis.document = new EventTarget();
  t.after(() => delete globalThis.document);
  let renders = 0;
  const viewer = {
    options: { roof: true },
    motion: new EventTarget(),
    render: () => renders++,
  };
  const stages = [];
  const playing = transport(viewer, (p) => stages.push(p), false);
  viewer.assembly();
  viewer.afterFrame();
  assert.equal(renders, 2);
  const escape = Object.assign(new Event("keydown"), { key: "Escape" });
  document.dispatchEvent(escape);
  viewer.assembly();
  viewer.afterFrame();
  await playing;
  assert.deepEqual(stages, [0, 1]);
  document.dispatchEvent(escape);
  assert.equal(renders, 3);
});

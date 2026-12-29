import assert from "node:assert/strict";
import test from "node:test";
import { Box3, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { chairTravel, furnitureMotion } from "./engine/furniture-motion.js";
import { batches, meshFor } from "./engine/geometry.js";
import { Interaction } from "./engine/interaction.js";
import { inhabited } from "./engine/inhabited/index.js";

const rect = (x, y, w, d) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + d },
  { x, y: y + d },
];

function fixture(id, footprint, bottom = 0, top = 880) {
  return {
    id,
    footprint,
    storey: 0,
    kind: "furniture",
    material: "wood",
    bottom,
    top,
    parts: [{ material: "wood", footprint, bottom, top }],
  };
}

// Use the live raycaster, material batches and occlusion checks, without a WebGL context.
function viewer(solids, style = "Modern", previous) {
  const view = Object.assign(Object.create(Interaction.prototype), {
    model: { solids },
    ghost: {},
    doors: [],
    raycaster: new Raycaster(),
    aim() {},
    life: { pick: () => undefined },
  });
  view.buckets = batches(view.model, style, true).map((b) => ({
    ...b,
    mesh: meshFor(
      new Map([[b.material, new MeshBasicMaterial()]]),
      b.material,
      b,
    ),
  }));
  view.furnitureMotion = furnitureMotion(view, previous);
  return view;
}

function pick(view, origin, dir) {
  view.raycaster.set(new Vector3(...origin), new Vector3(...dir));
  return view.pickDetail({});
}

test("pulling out a chair follows its back edge and stops short of obstructions", () => {
  const s = fixture("furniture@1:chair:0", rect(0, 0, 450, 450));
  const table = fixture("furniture@1", rect(-500, -800, 1600, 900));
  const wall = { ...fixture("wall", rect(-100, 675, 800, 100)), kind: "wall" };
  const raised = fixture("other-floor", rect(-100, 490, 800, 110), 3100, 3900);
  const clear = chairTravel(s, [table, s, raised]);
  assert.deepEqual([clear.dx, clear.dy, clear.distance], [0, 1, 400]);
  const blocked = chairTravel(s, [table, s, wall]);
  assert.ok(blocked.distance > 210 && blocked.distance < 225);
  const turn = (s) => ({
    ...s,
    footprint: s.footprint.map(({ x, y }) => ({ x: 7000 - y, y: 1900 + x })),
  });
  const rotated = chairTravel(turn(s), [table, s, wall].map(turn));
  assert.deepEqual(
    [rotated.dx, rotated.dy, rotated.distance],
    [-1, 0, blocked.distance],
  );
  assert.equal(
    chairTravel(s, [fixture("other-chair", rect(0, 450, 450, 450))]).distance,
    0,
  );
});

test("chair motion needs no popup and returns without vertex drift", () => {
  const s = fixture("furniture@1:chair:0", rect(0, 0, 450, 450));
  const view = viewer([s]);
  const motion = view.furnitureMotion;
  const attr = view.buckets[0].mesh.geometry.attributes.position;
  const initial = attr.array.slice();
  const down = (y) => pick(view, [0.23, y, 1.4], [0, 0, -1]);
  const hit = down(0.1);
  assert.match(hit.label, /pull/i);
  hit.click(true);
  assert.equal(motion.animate(performance.now() + 1000), false);
  assert.equal(down(0.1), undefined);
  const open = down(0.7);
  assert.match(open.label, /push/i);
  assert.equal(motion.transform(s, s.parts[0]).footprint[0].y, 400);
  open.click(true);
  motion.animate(performance.now() + 1000);
  assert.deepEqual(attr.array, initial);
});

test("each cupboard door swings independently, survives restyling and closes from its new face", () => {
  const s = {
    ...fixture("furniture@21", rect(0, 0, 1200, 600), 0, 900),
    fitting: "CABINET",
  };
  s.parts[0] = { ...s.parts[0], material: "stone", bottom: 860 };
  for (const style of ["Modern", "Art Deco", "Country"]) {
    const view = viewer([s], style);
    const motion = view.furnitureMotion;
    const front = (v, x) => pick(v, [x, 1.5, 0.5], [0, -1, 0]);
    assert.equal(motion.items.size, 2);
    const left = front(view, 0.3);
    assert.match(left.label, /open/i);
    left.click(false);
    const moving = [...motion.items.values()].find((i) => i.target);
    assert.equal(motion.animate(moving.start + 235), true);
    assert.ok(moving.amount > 0 && moving.amount < 1);
    assert.equal(motion.animate(moving.start + 1000), false);
    assert.equal(front(view, 0.3), undefined);
    assert.match(front(view, 0.9).label, /open/i);
    const styled = viewer(
      [s],
      style === "Country" ? "Modern" : "Country",
      motion,
    );
    const side = pick(styled, [-1, 0.9, 0.5], [1, 0, 0]);
    assert.match(side.label, /close/i);
    side.click(true);
    styled.furnitureMotion.animate(performance.now() + 1000);
    assert.match(front(styled, 0.3).label, /open/i);
  }
});

test("walls and hidden floors prevent picking through and the ray distance is restored", () => {
  const s = fixture("furniture@1:chair:0", rect(0, 0, 450, 450));
  const wall = {
    ...fixture("wall", rect(0, 600, 450, 100), 0, 2400),
    kind: "wall",
  };
  const view = viewer([s, wall]);
  view.raycaster.far = 9;
  const front = () => pick(view, [0.24, 1, 0.4], [0, -1, 0]);
  assert.equal(front(), undefined);
  assert.equal(view.raycaster.far, 9);
  view.buckets.find((b) => b.phase === "shell").mesh.visible = false;
  assert.match(front().label, /pull/i);
  view.buckets.find((b) => b.phase === "furnish").mesh.material = view.ghost;
  assert.equal(front(), undefined);
});

test("a tap on either curtain operates its own pair across the full rod", () => {
  function pair(x, id) {
    const panel = (side, a, w) => ({
      ...fixture(
        "curtains@" + id + ":" + side,
        rect(x + a, 0, w, 150),
        15,
        2200,
      ),
      kind: "curtain",
      material: side === "rod" ? "dark" : "linen",
    });
    return [
      panel("rod", 0, 3000),
      panel("start", 0, 260),
      panel("end", 2740, 260),
    ];
  }
  const life = inhabited(
    { rooms: [], furniture: [] },
    { solids: [...pair(0, 1), ...pair(4000, 2)] },
  );
  life.root.updateMatrixWorld();
  const tap = (x) =>
    life.pick(new Raycaster(new Vector3(x, 1, 1), new Vector3(0, -1, 0)));
  assert.equal(tap(0.8), undefined);
  tap(0.12).click(true);
  const [a, b] = life.root.children.map((m) =>
    new Box3().setFromObject(m, true),
  );
  assert.ok(Math.abs(a.max.x - 1.5) < 0.001 && Math.abs(b.min.x - 1.5) < 0.001);
  assert.match(tap(2.1).label, /open/i);
  assert.equal(tap(4.8), undefined);
  tap(2.1).click(true);
  assert.equal(tap(0.8), undefined);
  assert.equal(tap(2.1), undefined);
  life.show(-1);
  assert.equal(tap(0.12), undefined);
  life.dispose();
});

test("the TV remains clickable when dark and retains its switch through style changes", () => {
  const stand = {
    ...fixture("furniture@21", rect(0, 0, 1500, 400), 0, 500),
    parts: [
      {
        material: "dark",
        bottom: 620,
        top: 1340,
        footprint: rect(110, 100, 1280, 34),
      },
    ],
  };
  const life = inhabited(
    { rooms: [], furniture: [{ type: "TV_STAND", location: { line: 21 } }] },
    { solids: [stand] },
  );
  const tv = life.root.getObjectByName("Television");
  life.root.updateMatrixWorld();
  const direction = new Vector3(0, 0, 1).applyQuaternion(tv.quaternion);
  const tap = () =>
    life.pick(
      new Raycaster(
        tv.position.clone().add(direction),
        direction.clone().negate(),
      ),
    );
  const indicator = tv.getObjectByName("Standby");
  assert.equal(tv.material.uniforms.power.value, 0);
  assert.ok(indicator.visible);
  assert.match(tap().label, /on/i);
  tap().click(false);
  life.style("Art Deco");
  assert.equal(tv.material.uniforms.power.value, 1);
  assert.ok(!indicator.visible);
  assert.match(tap().label, /off/i);
  tap().click(true);
  assert.equal(tv.material.uniforms.power.value, 0);
  assert.ok(indicator.visible);
  life.dispose();
});

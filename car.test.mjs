import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { batches } from "./engine/geometry.js";
import { driveway, departure } from "./engine/departure.js";
import { vehicleParts, vehicleDoorParts } from "./engine/vehicles.js";
import { Group } from "three";

const { plan } = resolveSource(
  readFileSync("houses/fern-cottage.plandl.json", "utf8"),
);
const model = buildScene(plan);
const { car, axle, gate } = driveway(plan, model);
const styles = ["Modern", "Art Deco", "Country"];

test("the Rover has one flush vertical red strip on each side of its tailgate", () => {
  const parts = vehicleParts(car, "Art Deco");
  const lamps = parts.filter((p) => p.material === "brake");
  assert.equal(lamps.length, 2);
  const [a, b, , rear] = car.footprint;
  const middle = (a.x + b.x) / 2;
  const width = b.x - a.x;
  for (const side of [-1, 1]) {
    const onSide = lamps.filter((lamp) =>
      lamp.footprint.every((p) => (p.x - middle) * side > 0.36 * width),
    );
    assert.equal(onSide.length, 1, side < 0 ? "left strip" : "right strip");
    const [lamp] = onSide;
    assert.ok(lamp.top - lamp.bottom > 400);
    const xs = lamp.footprint.map((p) => p.x);
    assert.ok(Math.max(...xs) - Math.min(...xs) < 0.03 * width);
    for (const p of lamp.footprint) {
      assert.ok(p.y >= rear.y && p.y <= rear.y + 12);
      assert.ok(Math.abs(p.x - middle) < width * 0.425);
    }
  }
});

test("the Rover has a continuous bonnet shoulder", () => {
  const parts = vehicleParts(car, "Art Deco");
  const isHood = (p) =>
    p.material === "car" && p.form?.sections?.[0].ring.length === 23;
  const hood = parts.find(isHood).form.sections;
  const original = car.parts.find(isHood).form.sections;
  for (const [i, { ring }] of hood.entries()) {
    if (i > 0)
      for (const j of [9, 10, 11, 12, 13, 14, 15])
        assert.ok(ring[j][1] >= hood[i - 1].ring[j][1]);
    for (const j of [0, 1, 2, 3, 21, 22])
      assert.deepEqual(ring[j], original[i].ring[j]);
  }
  assert.deepEqual(hood.at(-1), original.at(-1));
});

test("the pickup bonnet rises continuously from the grille to the original cowl", () => {
  const isHood = (p) =>
    p.material === "car" && p.form?.sections?.[0].ring.length === 23;
  const parts = vehicleParts(car, "Country");
  const hood = parts.find(isHood);
  const sections = hood.form.sections;
  const stock = car.parts.find(isHood).form.sections;
  for (const [i, { ring }] of sections.entries()) {
    for (let j = 9; j <= 15; j++) {
      const [x, z] = ring[j];
      assert.ok(z <= 1 && (!i || z >= sections[i - 1].ring[j][1]));
      assert.ok(Math.abs(x + ring[24 - j][0] - 1) < 1e-6);
      assert.equal(z, ring[24 - j][1]);
      if (j < 12) assert.ok(z < ring[j + 1][1]);
    }
    for (const j of [0, 1, 2, 3, 21, 22])
      assert.equal(ring[j][1], stock[i].ring[j][1]);
  }
  assert.deepEqual(
    sections.at(-1).ring.slice(6, 19),
    stock.at(-1).ring.slice(6, 19),
  );
  // No separate raised panel can intersect the bonnet above the grille.
  assert.ok(
    !parts.some(
      (p) =>
        p !== hood &&
        p.material === "car" &&
        p.top > hood.top &&
        p.footprint.every((q) => q.y >= hood.footprint[2].y),
    ),
  );
});

test("car styles reshape the roofline and keep lights, doors, tyres and bounds", () => {
  const original = structuredClone(car);
  const doors = model.solids.filter((s) => s.id.startsWith(car.id + ":door:"));
  assert.equal(doors.length, 4);
  const ends = styles.map((style) => {
    const parts = vehicleParts(car, style);
    assert.ok(axle.tyres.every((tyre) => parts.includes(tyre)));
    for (const door of doors)
      assert.equal(vehicleParts(door, style), door.parts);
    const groups = batches({ solids: [car, ...doors] }, style, true);
    for (const b of groups) {
      assert.equal(b.vehicle, car.id);
      assert.ok(b.positions.every(Number.isFinite));
      assert.ok(b.normals.every(Number.isFinite));
    }
    for (const mat of ["lens", "brake"])
      assert.ok(groups.some((b) => b.material === mat));
    const [a, b, , c] = car.footprint;
    for (const p of parts) {
      assert.ok(
        p.top <= car.top + 1 && p.bottom >= car.bottom && p.top > p.bottom,
      );
      if (car.parts.includes(p)) continue; // stock shut lines project 1.5 mm
      for (const { x, y } of p.footprint)
        assert.ok(x >= a.x - 1 && x <= b.x + 1 && y >= c.y - 1 && y <= a.y + 1);
    }
    const roof = parts.filter(
      (p) => p.top > car.top * 0.9 && p.bottom > car.top * 0.85,
    );
    return Math.min(...roof.flatMap((p) => p.footprint.map((q) => q.y)));
  });
  const [modern, deco, country] = ends;
  assert.ok(country > modern + 500 && modern > deco + 100);
  assert.deepEqual(car, original);
});

test("the day drive uses the same body as the parked car, even mid-turn", (t) => {
  const initial = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ fillRect() {} }) }),
  };
  t.after(() => {
    if (initial) globalThis.document = initial;
    else delete globalThis.document;
  });
  const doors = model.solids
    .filter(
      (s) =>
        s.id.startsWith(car.id + ":door:") ||
        s.id.startsWith("gate@" + gate.location.line + ":leaf:"),
    )
    .map((solid) => ({ solid, leaf: new Group() }));
  let meshes = [];
  const v = {
    scene: new Group(),
    plan,
    model,
    doors,
    styleName: styles[0],
    buckets: [],
    partsGroup(parts) {
      meshes.push(...parts);
      return new Group();
    },
    materials: new Map([
      ["brake", {}],
      ["lens", {}],
    ]),
    poseDoor() {},
    aimDoors() {},
  };
  const drive = departure(v);
  let previous;
  for (const name of styles) {
    v.styleName = name;
    drive.show(454);
    const root = v.scene.children[0];
    assert.equal(v.scene.children.length, 1);
    assert.ok(root.visible && root.rotation.z !== 0);
    if (previous) assert.deepEqual(root.position, previous.position);
    const parked = vehicleParts(car, name);
    for (const material of ["lens", "brake"])
      assert.deepEqual(
        meshes.filter((p) => p.material === material),
        parked.filter((p) => p.material === material),
      );
    previous = root;
    meshes = [];
  }
  drive.dispose();
  assert.equal(v.scene.children.length, 0);
});

test("the same details follow a car rotated on a raised floor", () => {
  const rotate = ({ x, y }) => ({ x: 12000 - y, y: x - 1950 });
  const raise = (part) => ({
    ...part,
    footprint: part.footprint.map(rotate),
    bottom: part.bottom + 850,
    top: part.top + 850,
  });
  const rotated = { ...raise(car), parts: car.parts.map(raise) };
  for (const name of styles) {
    const expected = vehicleParts(car, name).map(raise);
    const actual = vehicleParts(rotated, name);
    assert.equal(actual.length, expected.length);
    for (const [i, part] of actual.entries()) {
      const ref = expected[i];
      assert.equal(part.material, ref.material);
      assert.ok(
        Math.abs(part.bottom - ref.bottom) < 1e-6 &&
          Math.abs(part.top - ref.top) < 1e-6,
      );
      for (const [j, p] of part.footprint.entries()) {
        const q = ref.footprint[j];
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-6);
      }
    }
  }
});

test("the three cars have distinct bonnets and alloys, and arches clear every tyre", () => {
  const doors = model.solids.filter((s) => s.id.startsWith(car.id + ":door:"));
  const front = doors.find(
    (d) => d.parts.filter((p) => p.material === "trim").length >= 5,
  );
  const hood = [];
  const spokes = [];
  for (const style of styles) {
    const parts = vehicleParts(car, style);
    const bonnet = parts.find(
      (p) => p.material === "car" && p.form?.sections?.[0].ring.length === 23,
    );
    const leading = bonnet.form.sections[0].ring;
    hood.push(Math.max(...leading.map((p) => p[1])));
    const wheels = parts.filter(
      (p) =>
        p.material === "trim" &&
        p.form?.sections?.[0].ring.length >= 24 &&
        p.bottom < 150,
    );
    assert.equal(wheels.length, 4);
    spokes.push(wheels[0].form.sections[0].ring.length);
    const arches = parts.filter(
      (p) => p.form?.sections?.[0].ring.length === 42,
    );
    assert.equal(arches.length, style === "Art Deco" ? 0 : 4);
    for (const arch of arches) {
      const [a, b] = arch.footprint;
      const y = (a.y + b.y) / 2;
      const closest =
        Math.abs(y - (axle.rear + axle.base) * 1000) <
        Math.abs(y - axle.rear * 1000)
          ? (axle.rear + axle.base) * 1000
          : axle.rear * 1000;
      const radius = axle.tyres[0].top / 2;
      for (const [v, h] of arch.form.sections[0].ring) {
        const dy = a.y + (b.y - a.y) * v - closest;
        const dz = arch.bottom + (arch.top - arch.bottom) * h - radius;
        assert.ok(Math.hypot(dy, dz) > radius + 5);
      }
    }
    const inserts = vehicleDoorParts(front, style).filter(
      (p) => p.material === "trim",
    );
    assert.equal(inserts.length >= 5, style === "Art Deco");
  }
  assert.ok(hood[0] < hood[1] && hood[1] < hood[2]);
  assert.equal(new Set(spokes).size, 3);
});

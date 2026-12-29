import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera } from "three";
import { resolveSource } from "@plandl/core";
import { sunPosition, sunVector } from "@plandl/3d";
import { coastLight, sunsetClock } from "./engine/coastal-sunset.js";
import { reviews, reviewState } from "./review.js";
import { beach, coastField } from "./engine/beach.js";
import { frame } from "./engine/plot-trees.js";
import {
  edgeAt,
  scenery,
  withScenery,
  accessReason,
} from "./engine/edge-options.js";
import { disposeScenery } from "./engine/surroundings.js";
import { sites } from "./gallery-sites.js";

const source = JSON.stringify(sites["sky-terrace"]);

test("three beaches and three mountain views sit opposite the road", () => {
  const rear = [];
  for (const site of Object.values(sites)) {
    const { plot } = resolveSource(JSON.stringify(site)).plan;
    const edges = plot.edges.map((e) => e.beyond);
    assert.deepEqual(edges, ["ROAD", "NEIGHBOUR", edges[2], "NEIGHBOUR"]);
    rear.push(edges[2]);
  }
  for (const type of ["BEACH", "CLIFF"])
    assert.equal(rear.filter((edge) => edge === type).length, 3);
});

test("sunset preview faces a low setting sun across the real rear beach", () => {
  const site = sites[reviews.sunset[0]];
  const { plot } = resolveSource(JSON.stringify(site)).plan;
  assert.equal(plot.edges[2].beyond, "BEACH");
  const place = { latitude: 51.507, longitude: -0.128, utcOffset: 0 };
  const time = sunsetClock(place);
  const sun = sunPosition({ ...place, ...time });
  assert.ok(sun.altitude > 0 && sun.altitude < 4);
  assert.ok(
    sunPosition({ ...place, ...time, minutes: time.minutes + 30 }).altitude < 0,
  );
  const v = sunVector(sun, site["plot:Garden"].north);
  const { position, target } = reviewState("sunset").camera;
  const dx = target.x - position.x,
    dy = target.y - position.y;
  assert.ok((dx * v.x + dy * v.y) / Math.hypot(dx, dy) > 0.95 && v.y > 0);
  assert.equal(coastLight(sun.altitude, "clear"), 1);
  for (const weather of ["storm", "rain", "fog"])
    assert.equal(coastLight(sun.altitude, weather), 0);
  for (const alt of [-12, 25]) assert.equal(coastLight(alt, "clear"), 0);
  for (const alt of [-6, 9])
    assert.ok(coastLight(alt, "clear") > 0 && coastLight(alt, "clear") < 1);
});

function coast(changes) {
  const { plan } = resolveSource(withScenery(source, new Map(changes)));
  assert.deepEqual(
    plan.diagnostics.filter((d) => d.severity === "error"),
    [],
  );
  return plan;
}
test("the Beach option changes only its side, protects access and resets", () => {
  assert.equal(scenery.BEACH, "Beach");
  const plan = coast([[3, "BEACH"]]);
  assert.deepEqual(
    plan.plot.edges.map((e) => e.beyond),
    ["ROAD", "NEIGHBOUR", "BEACH", "NEIGHBOUR"],
  );
  const edge = plan.plot.edges[2];
  assert.equal(edge.fence, "OPEN");
  assert.match(accessReason(plan, plan.plot.edges[0], "BEACH"), /road/i);
  const { at, l } = frame(edge);
  for (const d of [3, 12, 25])
    assert.equal(edgeAt(plan.plot, at(l / 2, d)), edge);
  assert.equal(coast([]).plot.edges[2].beyond, "CLIFF");
  assert.equal(beach(coast([]).plot, -250), undefined);
});

test("the shore bends continuously around two beaches and leaves the plot and roads intact", () => {
  const plan = coast([
    [2, "BEACH"],
    [3, "BEACH"],
  ]);
  const depth = coastField(plan.plot);
  const x = plan.plot.bounds.maxX / 1000,
    y = plan.plot.bounds.maxY / 1000;
  assert.ok(depth(x / 2, y / 2) <= 0);
  assert.ok(depth(x + 5, -3) <= 0);
  assert.ok(depth(-6, y / 2) <= 0);
  for (let i = 0; i <= 16; i++) {
    const a = (i * Math.PI) / 32;
    assert.ok(
      Math.abs(depth(x + 8 * Math.cos(a), y + 8 * Math.sin(a)) - 8) < 0.001,
    );
  }
  assert.ok(depth(x / 2, y + 160) > 100);
  const m = beach(plan.plot, -250);
  assert.ok(m.children.some((c) => c.name === "Shore stones"));
  assert.ok(m.children.some((c) => c.name === "Dune grass"));
  assert.ok(m.geometry.attributes.position.count < 30000);
  m.season({ snow: 1 });
  assert.equal(m.material.userData.snow.value, 1);
  disposeScenery(m);
});

test("a recessed beach stays in its bay in either winding", () => {
  const points = [
    [0, 0],
    [42000, 0],
    [42000, 38000],
    [30000, 38000],
    [30000, 9000],
    [12000, 9000],
    [12000, 38000],
    [0, 38000],
  ];
  for (const ring of [points, points.toReversed()]) {
    const edge =
      ring.findIndex(
        ([x, y], i) => x === 30000 && ring[(i + 1) % ring.length][0] === 30000,
      ) + 1;
    const {
      plan: { plot },
    } = resolveSource(
      JSON.stringify({
        version: "1.0",
        "plot:Bay": {
          points: ring,
          beyond: "field",
          "fence:1": { edge, beyond: "beach" },
        },
      }),
    );
    const d = coastField(plot);
    assert.ok(d(26, 23) > 0);
    for (const x of [-2, 6, 15, 34]) assert.ok(d(x, 23) <= 0);
    assert.ok(d(26, 5) <= 0);
    const mesh = beach(plot, -250);
    for (const a of Object.values(mesh.geometry.attributes))
      assert.ok(a.array.every(Number.isFinite));
    disposeScenery(mesh);
  }
});

test("surf follows the existing wave clock and can idle when looking inland", () => {
  const plan = coast([[3, "BEACH"]]);
  const clock = { value: 1 };
  const mesh = beach(plan.plot, -250, clock);
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  mesh.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.surfTime, clock);
  assert.equal(shader.uniforms.coastSun, mesh.material.userData.coastSun);
  const camera = new PerspectiveCamera(55, 1, 0.1, 500);
  camera.up.set(0, 0, 1);
  camera.position.set(12, 21, 6);
  camera.lookAt(12, 43, 0);
  camera.updateMatrixWorld();
  assert.ok(mesh.surfVisible(camera));
  camera.lookAt(12, 1, 0);
  camera.updateMatrixWorld();
  assert.equal(mesh.surfVisible(camera), false);
  disposeScenery(mesh);
});

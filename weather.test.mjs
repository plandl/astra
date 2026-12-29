import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { seasonAt, coverGrid } from "@plandl/3d";
import { SeasonUniforms } from "./node_modules/@plandl/3d/dist/season-look.js";
import { Weather, surfaceMoisture } from "./engine/weather.js";
import { weather as autumn } from "./engine/phenology.js";
import { seasonFrame } from "./engine/seasons.js";
import { previewSnow } from "./engine/exterior-demo.js";
import { figures } from "./engine/neighbourhood/figures.js";
import { walker } from "./engine/neighbourhood/walk.js";

test("walkers carry an umbrella in the free hand only during rain and storms", () => {
  const rig = figures(new T.Group());
  const street = { half: 10, left: -28, right: 28 };
  const walkers = [1, -1].map((direction) =>
    walker(rig, () => {}, street, direction),
  );
  const pose = rig.finish();
  for (const [i, weather] of ["clear", "rain", "storm", "fog"].entries()) {
    for (const step of walkers) step(i, 0, weather);
    pose(true);
    for (const actor of rig.root.children) {
      const grip = actor.getObjectByName("Umbrella");
      assert.equal(grip.scale.x, Number(i === 1 || i === 2));
      assert.ok(grip.matrixWorld.elements.every(Number.isFinite));
      if (grip.scale.x) {
        assert.ok(
          actor.children.some(
            (node) => node !== grip && node.position.equals(grip.position),
          ),
        );
        const top = grip.children[0].getWorldPosition(new T.Vector3());
        assert.ok(top.z > 2 && top.z < 2.4);
      }
    }
  }
});

function setup(t) {
  const scene = new T.Scene();
  scene.fog = new T.FogExp2();
  scene.background = new T.Color();
  const viewer = {
    scene,
    masks: new SeasonUniforms(),
    sky: { mesh: { material: { uniforms: {}, fragmentShader: "" } } },
    model: { ground: 0 },
    buckets: [],
    ground: { material: { setHaze() {} } },
    key: new T.DirectionalLight(),
    fill: new T.HemisphereLight(),
    camera: new T.PerspectiveCamera(),
    dusk: 0,
    motion: { matches: false },
    season: seasonAt(5, 51),
  };
  const weather = new Weather(viewer);
  t.after(() => {
    weather.dispose();
    viewer.masks.dispose();
  });
  return { weather, viewer };
}

test("Snow previews a moving winter storm in either hemisphere without overwriting a new date", (t) => {
  const { weather, viewer } = setup(t);
  const date = Object.assign(new EventTarget(), { value: "106" });
  let updates = 0;
  date.addEventListener("input", () => updates++);
  for (const latitude of [51, 0, -33]) {
    const panel = {
      querySelector: (selector) =>
        selector === ".plandl-sun-date" ? date : { value: String(latitude) },
    };
    const stop = previewSnow(weather, panel);
    assert.equal(date.value, latitude < 0 ? "197" : "15");
    weather.mode = "storm";
    viewer.season = weather.previewSeason();
    assert.equal(viewer.season.name, "Winter");
    weather.light(viewer, true);
    assert.ok(weather.blizzard);
    assert.ok(weather.frame(viewer, 10));
    assert.equal(weather.wet, false);
    if (latitude < 0) {
      date.value = "42";
      assert.equal(weather.previewSeason(), undefined);
    }
    stop();
    assert.equal(weather.previewSeason, undefined);
    assert.equal(date.value, latitude < 0 ? "42" : "106");
  }
  assert.equal(updates, 5);
});

test("calendar snow follows local winter and the cover map across model changes", (t) => {
  const { viewer, weather } = setup(t);
  const u = weather.drops.material.uniforms;
  viewer.masks.setCovers(
    coverGrid([], { min: { x: 0, y: 0 }, max: { x: 1000, y: 1000 } }),
  );
  assert.equal(u.shelter, viewer.masks.coverMap);
  assert.equal(u.extent, viewer.masks.coverBounds);
  for (const [day, lat, snow] of [
    [5, 51, true],
    [190, 51, false],
    [190, -51, true],
    [5, -51, false],
    [5, 1, false],
  ]) {
    viewer.season = seasonAt(day, lat);
    weather.light(viewer, true);
    assert.equal(weather.frame(viewer, 21), snow);
    assert.equal(weather.drops.visible, snow);
    assert.equal(u.snowfall.value > 0, snow);
  }
});

test("winter precipitation replaces rain, hides wet paving and respects reduced motion and cutaways", (t) => {
  const { viewer, weather } = setup(t);
  const counts = [];
  for (const mode of ["clear", "rain", "storm"]) {
    weather.mode = mode;
    weather.light(viewer, true);
    assert.equal(weather.frame(viewer, 15), true);
    assert.equal(weather.wet, false);
    assert.ok(weather.uniforms.snowfall.value > 0);
    assert.equal(weather.paving, undefined);
    counts.push(weather.drops.geometry.instanceCount);
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
  weather.mode = "fog";
  weather.light(viewer, true);
  assert.ok(weather.frame(viewer, 22));
  viewer.motion.matches = true;
  assert.equal(weather.frame(viewer, 23), false);
  assert.equal(weather.drops.visible, false);
  viewer.motion.matches = false;
  viewer.assembly = () => {};
  assert.equal(weather.frame(viewer, 24), false);
  viewer.assembly = null;
  weather.light(viewer, false);
  assert.equal(weather.frame(viewer, 25), false);
  assert.equal(weather.drops.visible, false);
  viewer.season = seasonAt(170, 51);
  weather.mode = "rain";
  weather.light(viewer, true);
  assert.ok(weather.frame(viewer, 26));
  assert.equal(weather.wet, true);
  assert.equal(weather.uniforms.snowfall.value, 0);
  // A date change should hide the previous rain pass without rebuilding it.
  weather.paving = new T.Group();
  weather.paving.dispose = () => {};
  viewer.camera.position.z = 2;
  weather.frame(viewer, 27);
  assert.equal(weather.paving.visible, true);
  viewer.season = seasonAt(1, 51);
  weather.light(viewer, true);
  weather.frame(viewer, 28);
  assert.equal(weather.paving.visible, false);
});

test("rain stops immediately while the reflective film evaporates in sunlight", (t) => {
  const { viewer, weather } = setup(t);
  viewer.season = seasonAt(190, 51);
  viewer.camera.position.z = 2;
  weather.mode = "rain";
  weather.paving = new T.Group();
  weather.paving.dispose = () => {};
  const spray = (weather.paving.userData.spray = new T.Group());
  weather.light(viewer, true);
  weather.frame(viewer, 10);
  const wet = weather.uniforms.moisture.value;
  assert.ok(wet > 0.5 && weather.paving.visible && spray.visible);
  weather.mode = "clear";
  weather.light(viewer, true);
  assert.ok(weather.frame(viewer, 11));
  assert.ok(!spray.visible && !weather.drops.visible && weather.paving.visible);
  assert.ok(weather.uniforms.moisture.value < wet);
  assert.equal(weather.frame(viewer, 110), false);
  assert.equal(weather.paving.visible, false);
  const dry = surfaceMoisture(wet, 0, 10, 1, false);
  assert.ok(dry < surfaceMoisture(wet, 0, 10, 0, false));
  assert.ok(dry < surfaceMoisture(wet, 0, 10, 1, true));
  let steps = wet;
  for (let i = 0; i < 600; i++)
    steps = surfaceMoisture(steps, 0, 1 / 60, 1, false);
  assert.ok(Math.abs(dry - steps) < 1e-9);
});

test("only the demo clock advances winter flakes while Four seasons is open", (t) => {
  const { viewer, weather } = setup(t);
  const leaves = autumn(viewer.model);
  viewer.showcase = seasonFrame(
    { dayOfYear: 360, latitude: 51 },
    seasonAt(360, 51),
  );
  viewer.season = viewer.showcase.season;
  leaves.update(viewer.showcase, false);
  assert.ok(leaves.children.every((mesh) => !mesh.visible));
  weather.light(viewer, true);
  assert.equal(weather.frame(viewer, 50), false);
  assert.equal(weather.drops.visible, true);
  assert.equal(weather.uniforms.seconds.value, 360 / 15.6);
  weather.frame(viewer, 60);
  assert.equal(weather.uniforms.seconds.value, 360 / 15.6);
  viewer.showcase = seasonFrame(
    { dayOfYear: 350, latitude: 51 },
    seasonAt(350, 51),
  );
  weather.frame(viewer, 61);
  assert.equal(weather.uniforms.seconds.value, 350 / 15.6);
  viewer.showcase = null;
  assert.ok(weather.frame(viewer, 62));
  assert.equal(weather.uniforms.seconds.value, 62);
});

test("storm drifts stay on exposed lawn, leaving paths and covered floors open", (t) => {
  const { viewer, weather } = setup(t);
  const rect = (x, y, w, d) => [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + d },
    { x, y: y + d },
  ];
  viewer.plan = {
    plot: { bounds: { minX: 0, minY: 0, maxX: 12000, maxY: 10000 } },
  };
  viewer.model = {
    ground: -250,
    bounds: { min: { x: 0, y: 0 }, max: { x: 12000, y: 10000 } },
    solids: [
      {
        id: "plot:Garden:0",
        kind: "slab",
        material: "lawn",
        footprint: rect(0, 0, 12000, 10000),
      },
      {
        id: "path:Garden:0:0",
        kind: "slab",
        material: "terrace",
        footprint: rect(5000, 0, 1200, 10000),
      },
      { id: "Porch/roof", kind: "roof", footprint: rect(0, 0, 4000, 4000) },
    ],
  };
  weather.mode = "storm";
  viewer.motion.matches = true;
  weather.light(viewer, true);
  weather.frame(viewer, 0);
  const bank = weather.banks;
  assert.ok(bank.visible && !weather.drops.visible);
  const { position, normal } = bank.geometry.attributes;
  let high = 0;
  for (const i of bank.geometry.index.array) {
    const x = position.getX(i),
      y = position.getY(i);
    assert.ok(x < 5 || x > 6.2);
    assert.ok(x > 4 || y > 4);
    high = Math.max(high, position.getZ(i));
  }
  assert.ok(high > 0.45 && high < 0.8);
  assert.ok(normal.array.every(Number.isFinite));
  weather.light(viewer, false);
  assert.equal(bank.visible, false);
  weather.light(viewer, true);
  assert.equal(weather.banks, bank);
  weather.mode = "clear";
  weather.light(viewer, true);
  assert.equal(bank.visible, false);
  weather.clearModel();
  assert.equal(bank.parent, null);
});

test("a rotated standalone entrance keeps its generated approach clear", async () => {
  const { snowBanks } = await import("./engine/snow.js");
  const garden = new T.Group();
  garden.position.set(2, 1, -0.25);
  garden.rotation.z = Math.PI / 2;
  garden.userData.paving = [new T.Matrix4().makeScale(1.5, 4, 0.05)];
  const banks = snowBanks({
    garden,
    model: {
      bounds: { min: { x: 0, y: 0 }, max: { x: 6500, y: 7000 } },
      ground: -250,
      solids: [],
    },
  });
  const position = banks.geometry.attributes.position;
  assert.equal(banks.position.z, -0.25);
  for (const i of banks.geometry.index.array)
    assert.ok(
      Math.abs(position.getX(i) - 2) > 2 ||
        Math.abs(position.getY(i) - 1) > 0.75,
    );
  banks.material.dispose();
  banks.geometry.dispose();
});

test("Walk and Outside keep shedding leaves on a fixed autumn date, including generated garden trees", () => {
  const canopy = { x: 7, y: 4, z: 0, r: 1.6, h: 6, base: 2, type: "DECIDUOUS" };
  const cover = {
    minX: 0,
    minY: 0,
    sizeX: 20,
    sizeY: 20,
    width: 1,
    height: 1,
    data: [0],
  };
  const season = seasonAt(296, 51);
  const group = autumn({ trees: [] }, undefined, cover, [canopy]);
  const [leaves] = group.children;
  function airborne(time, reduced = false) {
    const playing = group.live(season, time, reduced);
    const heights = Array.from(
      { length: leaves.count },
      (_, i) => leaves.instanceMatrix.array[16 * i + 14],
    );
    return { playing, heights: heights.filter((z) => z > 0.05) };
  }
  const first = airborne(90);
  assert.ok(first.playing && first.heights.length > 0);
  assert.notDeepEqual(first, airborne(90.1));
  assert.deepEqual(first, airborne(90));
  assert.deepEqual(airborne(90, true), { playing: false, heights: [] });
  assert.equal(group.live(seasonAt(175, 51), 91, false), false);
  assert.equal(leaves.visible, false);
  cover.minY = -10;
  cover.data[0] = 10;
  assert.deepEqual(airborne(90).heights, []);
  const pines = autumn(
    { trees: [{ ...canopy, type: "CONIFER" }] },
    undefined,
    cover,
  );
  assert.equal(pines.live(season, 90, false), false);
});

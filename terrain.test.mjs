import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { configurations, placedPlot } from "./houses.js";
import { plotTrees } from "./engine/plot-trees.js";
import { batches } from "./engine/geometry.js";
import { borderFlower, flowerParts } from "./engine/flowers.js";
import { borderShrub } from "./engine/shrubs.js";
import { terrain, ravines, cornerLandscape } from "./engine/terrain.js";
import { seedLawn, grassTuft, autumnLeaf } from "./engine/groundcover.js";
import { weather } from "./engine/phenology.js";

const garden = (points, beyond = "cliff") =>
  resolveSource(
    JSON.stringify({
      version: "1.0",
      "plot:Garden": {
        points,
        beyond,
        "fence:1": { edge: 2, beyond: "field" },
      },
    }),
  ).plan;

function checkGeometry(geometry) {
  const { position, normal, color } = geometry.attributes;
  for (const attribute of [position, normal, color]) {
    assert.equal(attribute.count, position.count);
    assert.ok(attribute.array.every(Number.isFinite));
  }
  if (geometry.index)
    assert.ok(geometry.index.array.every((i) => i < position.count));
}

test("Sky Terrace retains its cliff and a level plot across all eight house placements", () => {
  const site = JSON.parse(readFileSync("houses/sky-terrace.plandl.json"));
  const { plan } = resolveSource(JSON.stringify(site));
  const house = plan.plans.find((p) => p.name === "House");
  const holes = ravines(plan.plot);
  assert.equal(holes.length, 1);
  for (const state of configurations) {
    const { plan: placed } = resolveSource(
      JSON.stringify({
        ...site,
        "plot:Garden": placedPlot(site["plot:Garden"], house, state),
      }),
    );
    assert.deepEqual(
      placed.diagnostics.filter((d) => d.severity !== "advice"),
      [],
    );
    assert.deepEqual(ravines(placed.plot), holes);
    const edge = placed.plot.edges.find((e) => e.beyond === "CLIFF");
    assert.ok(edge);
    const raw = buildScene(placed);
    const scene = siteFeatures(raw, sitePlan(placed, raw));
    const band = (model) =>
      model.solids.find((s) => s.id === "beyond:Garden:" + edge.index);
    assert.equal(band(raw).material, "stone");
    assert.deepEqual(band(scene).footprint, band(raw).footprint);
    assert.deepEqual(band(scene).parts, []);
    assert.ok(
      raw.solids
        .filter((s) => s.id.startsWith("plot:"))
        .every((s) => s.top === 0),
    );
  }
});

test("the drop and layered ridges extend outward on oblique edges in either winding", () => {
  const points = [
    [15000, 17000],
    [27000, 26000],
    [39000, 10000],
    [27000, 1000],
  ];
  for (const ring of [points, points.toReversed()]) {
    const plan = garden(ring);
    assert.ok(!plan.diagnostics.some((d) => d.severity === "error"));
    assert.deepEqual(
      plan.plot.edges.map((e) => e.beyond),
      ["CLIFF", "FIELD", "CLIFF", "CLIFF"],
    );
    const edge = plan.plot.edges[0];
    const mesh = terrain(edge, buildScene(plan).ground, plan.plot);
    checkGeometry(mesh.geometry);
    const { position } = mesh.geometry.attributes;
    const distance = (x, y) =>
      (edge.start.x / 1000 - x) * edge.inward.x +
      (edge.start.y / 1000 - y) * edge.inward.y;
    let depth = 0;
    // Sight lines from the plot towards three summits and the two passes
    // between them. Horizontal offsets and heights are slopes at the eye.
    const rays = [-0.47, -0.22, 0.016, 0.266, 0.45];
    const skyline = rays.map(() => 0);
    const centre = [
      (edge.start.x + edge.end.x) / 2000,
      (edge.start.y + edge.end.y) / 2000,
    ];
    for (let i = 0; i < position.count; i++) {
      const d = distance(position.getX(i), position.getY(i));
      const z = position.getZ(i);
      if (d > 3 && d < 30) depth = Math.min(depth, z);
      // Compare the skyline seen at eye level 12 m inside the fence.
      // The farther crest can be higher in metres and still appear lower.
      if (d < 50) continue;
      const rise = (z - 1.6) / (d + 12);
      const across =
        (-(position.getX(i) - centre[0]) * edge.inward.y +
          (position.getY(i) - centre[1]) * edge.inward.x) /
        (d + 12);
      for (let j = 0; j < rays.length; j++)
        if (Math.abs(rays[j] - across) < 0.01)
          skyline[j] = Math.max(skyline[j], rise);
    }
    // This minimum includes the buried ends of the pine trunks.
    assert.ok(
      depth < -2.4 && depth > -4.4,
      "a shallow hollow outside the fence",
    );
    const [west, basin, central, pass, east] = skyline;
    assert.ok(
      west > central && central > east && east > 0.32,
      "Almaty summit order",
    );
    assert.ok(
      basin < central - 0.045 && pass < basin - 0.05,
      "deep pass on the right",
    );
    const holes = ravines(plan.plot);
    assert.equal(holes.length, 3);
    assert.ok(holes[0].every((p) => distance(p.x / 1000, p.y / 1000) >= 2.999));
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test("neighbours meet the cliff in two planted corners, leaving both road junctions open", () => {
  const { plan } = resolveSource(
    readFileSync("houses/sky-terrace.plandl.json", "utf8"),
  );
  const { plot } = plan,
    ground = buildScene(plan).ground;
  const corners = [];
  for (const [i, edge] of plot.edges.entries()) {
    const next = plot.edges[(i + 1) % plot.edges.length];
    const corner = cornerLandscape(edge, next, plot, ground);
    if (edge.beyond === "ROAD" || next.beyond === "ROAD") {
      assert.equal(corner, undefined);
      continue;
    }
    const { trees, mesh } = corner;
    checkGeometry(mesh.geometry);
    assert.ok(trees.length > 0);
    for (const tree of trees) {
      const dx = tree.x - edge.end.x / 1000,
        dy = tree.y - edge.end.y / 1000;
      for (const { inward } of [edge, next])
        assert.ok(dx * inward.x + dy * inward.y < 0);
    }
    corners.push(edge.end.x);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  assert.deepEqual(
    corners.sort((a, b) => a - b),
    [plot.bounds.minX, plot.bounds.maxX],
  );
});

test("meadow rows taper below the distant ground and seasonal colour is reversible", () => {
  const plan = garden(
    [
      [0, 0],
      [20000, 0],
      [20000, 16000],
      [0, 16000],
    ],
    "neighbour",
  );
  const ground = buildScene(plan).ground;
  const mesh = terrain(plan.plot.edges[1], ground, plan.plot);
  checkGeometry(mesh.geometry);
  assert.deepEqual(ravines(plan.plot), []);
  const { position, color } = mesh.geometry.attributes;
  const summer = color.array.slice();
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox;
  assert.ok(max.z > ground / 1000);
  assert.ok(min.z < ground / 1000);
  for (let i = 0; i < position.count; i++)
    if (position.getX(i) === max.x) assert.ok(position.getZ(i) < ground / 1000);
  mesh.season({ turn: 1, snow: 0 });
  assert.notDeepEqual(color.array, summer);
  const autumn = color.array.slice();
  mesh.season({ turn: 0, snow: 1 });
  assert.notDeepEqual(color.array, autumn);
  mesh.season({ turn: 0, snow: 0 });
  assert.deepEqual(color.array, summer);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test("flower beds retain their planted centres, seasonal pivots and soil footprint", () => {
  const { plan } = resolveSource(
    readFileSync("houses/sky-terrace.plandl.json", "utf8"),
  );
  const scene = buildScene(plan);
  const bed = siteFeatures(scene, sitePlan(plan, scene)).solids.find(
    (s) => s.fitting === "FLOWERS",
  );
  const centres = bed.parts
    .filter((p) => ["bloom", "petal"].includes(p.material))
    .map(({ plant }) => [plant.x, plant.y, plant.seed]);
  const counts = new Set();
  for (const style of ["Modern", "Art Deco", "Country"]) {
    const [soil, ...plants] = flowerParts(bed, style);
    assert.equal(soil, bed.parts[0]);
    const stems = plants.filter((p) => p.material === "stalk");
    assert.deepEqual(
      stems.map(({ plant }) => [plant.x, plant.y, plant.seed]),
      centres,
    );
    assert.equal(
      plants.filter((p) => p.material === "pollen").length,
      stems.length,
    );
    assert.ok(
      plants
        .filter((p) => p.material === "pollen")
        .every((p) => p.faces.length === 6 * 9 * 9),
    );
    assert.ok(
      plants.some((p) =>
        p.faces.some((v, i) => i % 3 === 2 && v > soil.top + 400),
      ),
    );
    counts.add(
      plants
        .filter((p) => ["bloom", "petal"].includes(p.material))
        .reduce((n, p) => n + p.faces.length, 0),
    );
    const [a, , c] = soil.footprint;
    for (const { plant, faces } of plants) {
      assert.equal(plant.z, soil.top);
      assert.ok(faces.length > 0 && faces.length % 9 === 0);
      for (let i = 0; i < faces.length; i += 3) {
        assert.ok(faces[i] >= a.x && faces[i] <= c.x);
        assert.ok(faces[i + 1] >= a.y && faces[i + 1] <= c.y);
        assert.ok(faces[i + 2] >= soil.top && faces[i + 2] <= bed.top);
      }
    }
    for (const batch of batches({ solids: [bed] }, style)) {
      if (batch.material !== "soil")
        assert.equal(batch.plants.length, (batch.positions.length / 3) * 4);
    }
  }
  assert.equal(counts.size, 3);
  for (const cup of [false, true]) {
    const flower = borderFlower(cup);
    checkGeometry(flower);
    flower.dispose();
  }
});

test("tufts grow on compiled lawn pieces, leaving paving and flower beds clear", () => {
  const tuft = grassTuft();
  checkGeometry(tuft);
  assert.ok(tuft.attributes.position.count > 15);
  const footprint = [
    { x: 6000, y: 4000 },
    { x: 9000, y: 4000 },
    { x: 6000, y: 7000 },
  ];
  const lawn = { id: "plot:Garden:1", material: "lawn", top: 0, footprint };
  const model = {
    ground: -250,
    solids: [
      lawn,
      {
        fitting: "FLOWERS",
        footprint: [
          { x: 6500, y: 4000 },
          { x: 7000, y: 4500 },
          { x: 6500, y: 5000 },
          { x: 6000, y: 4500 },
        ],
      },
      {
        ...lawn,
        id: "path:Garden:2",
        material: "terrace",
        footprint: footprint.map((p) => ({ ...p, x: p.x + 4000 })),
      },
    ],
  };
  let n = 0,
    seed = 9182;
  seedLawn(
    model,
    () => (seed = Math.imul(seed, 48271) >>> 0) / 4294967296,
    (x, y, z, w, d, h) => {
      assert.ok(x >= 6 && y >= 4 && x + y <= 13.00001);
      assert.ok(Math.abs(x - 6.5) + Math.abs(y - 4.5) > 0.5);
      assert.ok(z > 0.25 && z < 0.25 + h && w > 0 && d > 0);
      n++;
    },
  );
  assert.ok(n > 20);
  tuft.dispose();
});

test("autumn leaves replay consistently and disappear under full snow", () => {
  const leaf = autumnLeaf();
  checkGeometry(leaf);
  assert.ok(leaf.attributes.position.count > 30);
  leaf.dispose();
  const crowns = {
    trees: [{ x: 1, y: 1, z: 0, type: "DECIDUOUS", r: 1, h: 6, base: 1 }],
  };
  const covers = {
    minX: 0,
    minY: 0,
    sizeX: 1,
    sizeY: 1,
    width: 1,
    height: 1,
    data: [0],
  };
  const preview = weather(crowns, undefined, covers);
  const [leaves] = preview.children;
  const at = (seconds, snow = 0) =>
    preview.update({ seconds, season: { snow } }, false);
  at(10);
  assert.equal(leaves.visible, false);
  at(18);
  assert.ok(leaves.visible && leaves.count > 0);
  const positions = () =>
    leaves.instanceMatrix.array.slice(0, leaves.count * 16);
  const flight = positions();
  at(25);
  assert.notDeepEqual(positions(), flight);
  at(18);
  assert.deepEqual(positions(), flight);
  at(25, 1);
  assert.equal(leaves.visible, false);
  leaves.dispose();
  leaves.material.dispose();
  leaves.geometry.dispose();
});

test("connected roads meet at the corner and the adjoining ravine keeps clear of both carriageways", async () => {
  const { streetCorner } = await import("./engine/neighbourhood/street.js");
  const points = [
    [0, 0],
    [30000, 0],
    [30000, 35000],
    [0, 35000],
  ];
  for (const ring of [points, points.toReversed()]) {
    const { plan } = resolveSource(
      JSON.stringify({
        version: "1.0",
        "plot:Yard": {
          points: ring,
          beyond: "road",
          "fence:1": { edge: 3, beyond: "cliff" },
        },
      }),
    );
    const { edges } = plan.plot;
    const bend = streetCorner(edges[0], edges[1]);
    checkGeometry(bend.geometry);
    assert.equal(streetCorner(edges[1], edges[2]), undefined);
    const edge = edges[2],
      ring3 = ravines(plan.plot)[0];
    const dot = (p) =>
      ((p.x - edge.start.x) * (edge.end.x - edge.start.x) +
        (p.y - edge.start.y) * (edge.end.y - edge.start.y)) /
      edge.length;
    assert.ok(ring3.every((p) => dot(p) >= 0 && dot(p) <= edge.length));
    bend.geometry.dispose();
    bend.material.dispose();
  }
});

test("woodland follows the crowns past ten metres with a soft fringe and unchanged walk boundary", () => {
  const points = [
    [0, 0],
    [32000, 0],
    [32000, 28000],
    [0, 28000],
  ];
  for (const order of [points, points.toReversed()]) {
    const plan = garden(order, "forest");
    const raw = buildScene(plan),
      site = sitePlan(plan, raw),
      model = siteFeatures(raw, site);
    const { trees, edge } = plotTrees(site, model)[0];
    const id = "beyond:Garden:" + edge.index;
    const strip = model.solids.find((s) => s.id === id);
    assert.deepEqual(
      strip.footprint,
      raw.solids.find((s) => s.id === id).footprint,
    );
    assert.deepEqual(strip.parts, []);
    const depth = (x, y) =>
      (edge.start.x / 1000 - x) * edge.inward.x +
      (edge.start.y / 1000 - y) * edge.inward.y;
    assert.ok(trees.some((t) => depth(t.x, t.y) > 10));
    assert.ok(
      trees.every((t) => t.z <= raw.ground / 1000 && depth(t.x, t.y) >= t.r),
    );
    const mesh = terrain(edge, model.ground, plan.plot, trees);
    checkGeometry(mesh.geometry);
    const { position, color } = mesh.geometry.attributes;
    assert.equal(color.itemSize, 4);
    let shade = 0,
      clear = 0,
      fringe = 0;
    for (let i = 0; i < position.count; i++) {
      const d = depth(position.getX(i), position.getY(i));
      if (d > 27.999) {
        assert.ok(color.getW(i) < 0.001);
        fringe++;
      }
      if (d < 10 && color.getW(i) < 0.01) clear++;
      if (d > 10 && color.getW(i) > 0.5) shade++;
    }
    assert.ok(shade && clear && fringe);
    const summer = color.array.slice();
    mesh.season({ turn: 0, snow: 1 });
    assert.notDeepEqual(color.array, summer);
    mesh.season({ turn: 0, snow: 0 });
    assert.deepEqual(color.array, summer);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test("shrub leaves and blossoms follow the PlanDL species and fit the authored canopy", () => {
  const { plan } = resolveSource(
    readFileSync("houses/sky-terrace.plandl.json", "utf8"),
  );
  const raw = buildScene(plan);
  const bushes = siteFeatures(raw, sitePlan(plan, raw)).solids.filter(
    (s) => s.fitting === "BUSH",
  );
  assert.deepEqual(bushes.map((s) => s.plantType).sort(), [
    "EVERGREEN",
    "FLOWERING",
  ]);
  for (const s of [...bushes, { ...bushes[0], plantType: "DECIDUOUS" }]) {
    const geometry = batches({ solids: [s] }, "Modern");
    assert.equal(
      geometry.some((b) => b.material === "blossom"),
      s.plantType === "FLOWERING",
    );
    assert.equal(
      geometry.some((b) => b.material === "evergreen"),
      s.plantType === "EVERGREEN",
    );
    assert.ok(geometry.some((b) => b.material === "bark"));
    const average = (k) =>
      s.footprint.reduce((sum, p) => sum + p[k], 0) / s.footprint.length;
    const x = average("x"),
      y = average("y"),
      radius = Math.hypot(s.footprint[0].x - x, s.footprint[0].y - y);
    for (const { positions, plants, material } of geometry) {
      if (!["bark", "evergreen"].includes(material))
        assert.equal(plants.length, (positions.length / 3) * 4);
      for (let i = 0; i < positions.length; i += 3) {
        const z = positions[i + 2] * 1000;
        assert.ok(z >= s.bottom && z <= s.top);
        assert.ok(
          Math.hypot(positions[i] * 1000 - x, positions[i + 1] * 1000 - y) <=
            radius,
        );
      }
    }
  }
  const border = borderShrub();
  checkGeometry(border);
  border.dispose();
});

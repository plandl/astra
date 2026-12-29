import { doorGroup, doorKey } from "./node_modules/@plandl/3d/dist/doors.js";
import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { resolveSource } from "@plandl/core";
import { area, clipConvex, convexPieces } from "@plandl/core/geometry";
import * as geometry from "@plandl/core/geometry";
import { grove } from "./engine/trees.js";
import { plotTrees } from "./engine/plot-trees.js";
import { surroundings, disposeScenery } from "./engine/surroundings.js";
import { buildScene, WalkWorld } from "./engine/scene.js";
import { fenceParts } from "./engine/garden.js";
import { batches } from "./engine/geometry.js";
import { LOOKS } from "./engine/catalog.js";
import { bathroomModel } from "./engine/bathroom.js";
import { diningModel } from "./engine/dining.js";
import { layoutLights, lightingUniforms } from "./engine/lighting.js";
import { interior, wallPanels } from "./engine/interior.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { Matrix4, Vector3 } from "three";
import { arc, threshold } from "./engine/course.js";
import { loungerParts, recline } from "./engine/lounger.js";
import { designs } from "./engine/styles.js";

const read = (k) => fs.readFileSync("examples/" + k + ".json", "utf8");
const placed = JSON.parse(read("site-three-houses.placed"));
const styles = Object.keys(designs);
function scene(source) {
  const { plan } = resolveSource(source, (h) => placed[h]);
  assert.deepEqual(
    plan.diagnostics.filter((d) => d.severity === "error"),
    [],
  );
  const model = buildScene(plan),
    p = sitePlan(plan, model);
  return [p, siteFeatures(diningModel(bathroomModel(model, p), p), p)];
}
const frame = new Matrix4();
const finite = (data) => {
  for (const n of data)
    if (!Number.isFinite(n)) assert.fail("Non-finite geometry");
};
for (const k of Object.keys(JSON.parse(read("index")))) {
  if (k === "attic-stairs" && !geometry.atticProfile) {
    test.skip(k + " requires the local PlanDL builds (npm run try)", () => {});
    continue;
  }
  test(k + " in every style", () => {
    const [p, m] = scene(read(k + ".plandl"));
    if (p.plot) checkPlanting(p, m);
    for (const l of layoutLights(p, m, frame)) finite(l.point.toArray());
    assert.equal(
      m.trees.length,
      p.furniture.filter((f) => f.type === "TREE").length,
    );
    for (const style of styles) {
      const trim = interior(p, m, frame, style, lightingUniforms([]));
      for (const mesh of trim.children)
        if (mesh.isInstancedMesh) finite(mesh.instanceMatrix.array);
      trim.dispose();
      const groups = batches(m, style);
      assert.ok(groups.length);
      for (const g of groups) {
        assert.ok(LOOKS[g.material], style + " " + g.material);
        assert.equal(g.positions.length % 9, 0);
        assert.equal(g.positions.length, g.normals.length);
        finite(g.positions);
        finite(g.normals);
        finite(g.plants);
        for (const chart of g.charts) finite(chart.uv);
      }
    }
  });
}
test("kitchen finish, room panels and entrance route", () => {
  const [p, m] = scene(fs.readFileSync("house.json", "utf8"));
  assert.ok(m.solids.some((s) => s.regions?.tiles.length));
  for (const style of styles)
    for (const room of ["KITCHEN", "BEDROOM", "BATHROOM", "UTILITY"])
      assert.equal(wallPanels(style, room), false);
  assert.deepEqual(
    styles.map((s) => wallPanels(s, "LIVING")),
    [false, true, true],
  );
  const w = new WalkWorld(m),
    spot = w.entrance(),
    target = threshold(m, spot);
  const end = w.move(spot, target.x - spot.x, target.y - spot.y);
  assert.ok(Math.hypot(end.x - target.x, end.y - target.y) < 100);
  const a = new Vector3(4, 2, 8),
    b = new Vector3(-6, -2, 2),
    path = arc(a, b, new Vector3(), 10);
  assert.ok(path(0).distanceTo(a) < 1e-6 && path(1).distanceTo(b) < 1e-6);
  assert.ok(path(0.5).z > 10);
});
test("openable gates and species in the garden", () => {
  const [p, m] = scene(read("garden-plants.plandl"));
  assert.equal(new Set(m.trees.map((t) => t.type)).size, 5);
  const gate = m.solids.find((s) => s.id.startsWith("gate@"));
  assert.ok(gate.open && gate.grip && gate.hinge);
  const w = new WalkWorld(m),
    e = m.entrances.find((e) => e.id === gate.id);
  w.shut(gate, true);
  assert.equal(w.clear(e.x, e.y, 0), false);
  w.shut(gate, false);
  assert.equal(w.clear(e.x, e.y, 0), true);
});
test("winter garden bulbs touch the tapered trunks and branches in every style", () => {
  const [, model] = scene(read("garden-plants.plandl"));
  const originals = model.festive.filter((s) => s.kind === "garden");
  const trees = model.trees.filter((t) => t.type !== "CONIFER");
  assert.equal(originals.length, trees.length);
  for (const style of styles) {
    for (const [i, tree] of trees.entries()) {
      const group = grove([tree], style);
      const wood = group.getObjectByName("wood");
      const stems = Array.from({ length: wood.count }, (_, index) => {
        const matrix = new Matrix4();
        wood.getMatrixAt(index, matrix);
        const radius = new Vector3().setFromMatrixColumn(matrix, 0).length();
        return { inverse: matrix.invert(), radius };
      });
      const [{ bulbs, storey }] = group.userData.gardenLights;
      assert.equal(storey, originals[i].storey);
      finite(bulbs);
      let onTrunk = 0,
        onBranches = 0;
      const local = new Vector3();
      for (let j = 0; j < bulbs.length; j += 3) {
        const at = new Vector3().fromArray(bulbs, j).multiplyScalar(0.001);
        // In stem space the tapered cylinder runs from -0.5 to 0.5.
        const contact = stems.findIndex(({ inverse, radius }) => {
          local.copy(at).applyMatrix4(inverse);
          const surface = 1 - 0.52 * (local.z + 0.5);
          return (
            Math.abs(local.z) <= 0.5001 &&
            Math.abs(Math.hypot(local.x, local.y) - surface) * radius <= 0.03
          );
        });
        assert.ok(
          contact >= 0,
          tree.type + " unsupported bulb " + at.toArray(),
        );
        if (contact === 0) onTrunk++;
        else onBranches++;
      }
      assert.ok(onTrunk > 5 && onBranches > 10);
    }
  }
});
test("pool deck, coping and hinged lounger cushions", () => {
  const [, m] = scene(read("sauna-pool-garage.plandl"));
  assert.ok(
    m.solids.some((s) => s.material === "deck" && s.sides === "coping"),
  );
  assert.ok(
    m.solids
      .find((s) => s.material === "water")
      .parts.some((p) => p.material === "coping"),
  );
  const lounger = m.solids.find((s) => s.lounger);
  const counts = new Set();
  for (const style of styles) {
    const parts = loungerParts(lounger, style);
    counts.add(parts.length);
    const pad = parts.find((p) => p.hinge),
      { x, y, z, dx, dy } = pad.hinge;
    const g = {
      positions: [x, y, z, x + 0.5 * dx, y + 0.5 * dy, z],
      normals: [0, 0, 1, 0, 0, 1],
    };
    recline(g, 0, pad.hinge);
    assert.equal(g.positions[2], z);
    assert.ok(g.positions[5] > z + 0.2 && g.positions[5] < z + 0.35);
  }
  assert.equal(counts.size, 3);
});

test("road fences and gates are 1.2 m, all other edges 1.8 m", () => {
  for (const key of [
    "sauna-pool-garage",
    "garden-plants",
    "plot-and-garden",
    "carport",
  ]) {
    const [p, m] = scene(read(key + ".plandl"));
    const height = (index) =>
      p.plot.edges.find((e) => e.index === index).beyond === "ROAD"
        ? 1200
        : 1800;
    const corners = new Set();
    for (const s of m.solids.filter((s) => s.id.startsWith("fence:"))) {
      const h = height(p.plot.fence[Number(s.id.split(":")[2])].edge);
      if (s.kind === "post") {
        const point = JSON.stringify(s.footprint);
        assert.ok(!corners.has(point));
        corners.add(point);
        assert.equal(s.top, h + 100);
        continue;
      }
      assert.equal(s.top, h);
      for (const style of styles) {
        const parts = fenceParts(s, style);
        assert.equal(Math.max(...parts.map((p) => p.top)), h);
        if (style === "Modern" && s.material === "railing")
          assert.equal(parts.length, h / 200 + 1);
      }
    }
    for (const gate of p.plot.gates) {
      const leaves = m.solids.filter(
        (s) => doorGroup(s) === "gate@" + gate.location.line,
      );
      assert.equal(leaves.length, gate.width >= 3000 ? 2 : 1);
      const h = height(gate.edge);
      for (const g of leaves) {
        assert.equal(g.top, h);
        assert.equal(g.bottom, 50);
        for (const pieces of [g.parts, g.open])
          assert.equal(Math.max(...pieces.map((p) => p.top)), h);
        const pivot = g.hinge.pivot;
        const reach = Math.max(
          ...g.open[0].footprint.map(
            (p) =>
              (p.x - pivot.x) * gate.inward.x + (p.y - pivot.y) * gate.inward.y,
          ),
        );
        assert.ok(Math.abs(reach - (gate.width / leaves.length - 12)) < 1);
      }
      if (leaves.length === 2) {
        const [left, right] = leaves;
        assert.notEqual(doorKey(left), doorKey(right));
        assert.equal(left.hinge.angle, -right.hinge.angle);
        assert.deepEqual(left.hinge.pivot, gate.start);
        assert.deepEqual(right.hinge.pivot, gate.end);
      }
    }
  }
});

// Check crowns against the actual lawn pieces cut around paths and buildings.
function checkPlanting(plan, model) {
  const sides = plotTrees(plan, model);
  const specs = (edges) =>
    edges.flatMap(({ trees, garden }) => [...trees, ...garden]);
  assert.deepEqual(specs(sides), specs(plotTrees(plan, model)));
  assert.ok(specs(sides).length <= 66);
  const plot = convexPieces(plan.plot.points);
  const lawn = model.solids
    .filter((s) => s.id.startsWith("plot:"))
    .map((s) => s.footprint);
  const occupied = model.solids.flatMap((s) =>
    s.id.startsWith("gate@")
      ? [s.footprint, ...s.open.map((p) => p.footprint)]
      : s.id.startsWith("furniture@")
        ? [s.footprint]
        : [],
  );
  for (const { edge, trees, garden } of sides) {
    if (["ROAD", "FOOTPATH", "FIELD"].includes(edge.beyond))
      assert.equal(trees.length, 0);
    for (const t of [...garden, ...trees]) {
      finite([t.x, t.y, t.z, t.r, t.h]);
      const crown = Array.from({ length: 24 }, (_, i) => ({
        x: 1000 * (t.x + t.r * Math.cos((i * Math.PI) / 12)),
        y: 1000 * (t.y + t.r * Math.sin((i * Math.PI) / 12)),
      }));
      const overlap = (pieces) =>
        pieces.reduce((sum, p) => sum + area(clipConvex(crown, p)), 0);
      assert.ok(overlap(occupied) < 1);
      if (garden.includes(t))
        assert.ok(Math.abs(area(crown) - overlap(lawn)) < 1);
      else assert.ok(overlap(plot) < 1);
    }
  }
}

test("neighbour planting fits the roofs and leaves full gardens alone", () => {
  for (const key of ["sauna-pool-garage", "garden-plants", "garages"]) {
    const [plan, model] = scene(read(key + ".plandl"));
    const sides = plotTrees(plan, model);
    assert.equal(
      sides.some((s) => s.garden.length),
      key === "sauna-pool-garage",
    );
    for (const { edge, lot, trees, at, dx, dy } of sides) {
      if (edge.beyond !== "NEIGHBOUR") continue;
      assert.ok(trees.length > 0);
      if (!lot) continue;
      for (const t of trees) {
        const { x, y } = at(lot.u, (lot.near + lot.far) / 2);
        const along = Math.abs((t.x - x) * dx + (t.y - y) * dy);
        const across = Math.abs((t.y - y) * dx - (t.x - x) * dy);
        assert.ok(
          Math.hypot(
            Math.max(0, along - lot.span / 2),
            Math.max(0, across - (lot.far - lot.near) / 2),
          ) > t.r,
        );
      }
    }
  }
});

test("plot and neighbourhood trees stay visible with and without tree shadows", () => {
  const [plan, model] = scene(
    JSON.stringify({
      version: "1.0",
      "plot:Site": {
        points: [
          [0, 0],
          [16000, 0],
          [16000, 16000],
          [0, 16000],
        ],
        beyond: "neighbour",
      },
    }),
  );
  for (const style of styles) {
    const context = surroundings(plan, style, model);
    const groves = context.children.filter((g) => g.isGroup && g.season);
    assert.ok(groves.some((g) => !g.userData.edge && g.children.length));
    for (const shadows of [true, false, true]) {
      context.setTreeShadows(shadows);
      for (const g of groves) {
        assert.equal(g.visible, true);
        assert.ok(g.children.every((m) => m.castShadow === shadows));
      }
      let houses = 0,
        roofs = 0;
      context.traverseVisible((mesh) => {
        if (mesh.evening) houses++;
        if (mesh.userData.neighbour && mesh.season) roofs++;
      });
      assert.equal(houses, 4, style + " walls, windows and roofs");
      assert.equal(roofs, 4, style + " gallery roofs");
    }
    disposeScenery(context);
  }
});

test("large and concave plots share planting across their boundaries", () => {
  for (const points of [
    [
      [0, 0],
      [160000, 0],
      [160000, 130000],
      [0, 130000],
    ],
    [
      [0, 0],
      [36000, 0],
      [36000, 23000],
      [25000, 23000],
      [25000, 8000],
      [18000, 10000],
      [18000, 22000],
      [0, 22000],
    ],
  ]) {
    const [plan, model] = scene(
      JSON.stringify({
        version: "1.0",
        "plot:Site": {
          points,
          beyond: "neighbour",
          "fence:1": { edge: 1, beyond: "road" },
          "gate:Gate": { edge: 1, offset: 3000 },
        },
      }),
    );
    checkPlanting(plan, model);
    const sides = plotTrees(plan, model);
    assert.ok(sides[1].trees.length && sides.at(-1).trees.length);
  }
});

test("neighbour grass has one visible surface and preserves walk boundaries", () => {
  const [p, m] = scene(read("sauna-pool-garage.plandl"));
  const strips = m.solids.filter(
    (s) => s.id.startsWith("beyond:") && s.material === "lawn",
  );
  assert.ok(strips.length > 0);
  for (const s of strips) {
    const edge = p.plot.edges.find((e) => s.id.endsWith(":" + e.index));
    const depth = (points) =>
      Math.max(
        ...points.map(
          (t) =>
            (edge.start.x - t.x) * edge.inward.x +
            (edge.start.y - t.y) * edge.inward.y,
        ),
      );
    assert.equal(depth(s.footprint), 3000);
    assert.equal(edge.beyond, "NEIGHBOUR");
    assert.equal(depth(s.visualFootprint), 28000);
  }
});

import { tourRoute } from "./engine/route.js";
import { stroll } from "./engine/tour.js";
test("3D Build walks the demo from outside through the hall and every room upstairs and down", () => {
  const [plan, model] = scene(fs.readFileSync("house.json", "utf8"));
  const route = tourRoute(model, plan.rooms);
  assert.deepEqual(route.missing, []);
  assert.equal(route.legs.length, 15);
  assert.equal(route.legs[0].label, "Hall");
  assert.ok(route.start.y < model.entrances[0].y);
  let pose = route.start;
  for (const leg of route.legs) {
    const motion = stroll(leg, pose);
    for (let t = 0; t < motion.duration; t += 0.1)
      finite(Object.values(motion.pose(t)));
    pose = motion.pose(motion.duration);
  }
  assert.equal(pose.z, model.storeys[1].elevation);
});

import { planting } from "./engine/plotless.js";
import { landscape } from "./landscape.js";
import { Group } from "three";
test("plotless homes have repeatable demo planting clear of the building and approaches", () => {
  for (const key of [
    "step-by-step-04-more-rooms",
    "two-storey",
    "three-bedroom-house",
  ]) {
    const [, model] = scene(read(key + ".plandl"));
    const garden = planting(model);
    assert.ok(garden.beds.length > 0);
    const group = landscape({
      model,
      scene: new Group(),
      masks: { snowDepth: { value: 0 } },
    });
    assert.ok(group.userData.near.length > 0);
    for (const t of group.userData.near) {
      assert.ok(!garden.inside(t.x, t.y) && garden.clear(t.x, t.y, t.r));
    }
    for (const [x, y] of garden.beds)
      assert.ok(!garden.inside(x, y) && garden.clear(x, y));
    for (const mesh of group.children) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
});

test("both dishwasher widths carry the cabinet worktop without changing controls", () => {
  const [plan, m] = scene(read("kitchen-furniture.plandl"));
  const washers = plan.furniture.filter((f) => f.type === "DISHWASHER");
  assert.equal(washers.length, 2);
  for (const f of washers) {
    const s = m.solids.find((s) => s.id === "furniture@" + f.location.line);
    const top = s.parts.find((p) => p.material === "stone");
    const [a, b, c] = top.footprint;
    assert.deepEqual(
      [Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(c.x - b.x, c.y - b.y)].sort(
        (a, b) => a - b,
      ),
      [f.width, f.depth].sort((a, b) => a - b),
    );
    assert.equal(top.top - s.bottom, 900);
    assert.equal(top.bottom - s.top, 10);
    assert.ok(s.parts.some((p) => p.material === "metal"));
  }
});

import { exteriorWindows, elevations, reveals } from "./engine/details.js";
import { ornaments } from "./engine/ornaments.js";
test("window trim, porches and dining details follow standalone and placed plans", () => {
  for (const key of [
    "uneven-stair",
    "two-storey",
    "site-three-houses",
    "sauna-pool-garage",
  ]) {
    const [plan, m] = scene(read(key + ".plandl"));
    const windows = exteriorWindows(plan, m),
      facade = elevations(plan, m);
    assert.equal(
      windows.length,
      m.solids.filter((s) => s.kind === "window").length,
    );
    assert.ok(facade.entries.length >= (key === "site-three-houses" ? 3 : 1));
    assert.ok(facade.bands.length);
    assert.ok(m.artwork.length, key);
    assert.ok(
      m.decor.some((d) => d.type === "rug"),
      key,
    );
    const frame = reveals(windows);
    assert.ok(frame.count > 0);
    finite(frame.instanceMatrix.array);
    for (const style of styles) {
      const trim = ornaments(windows, style, facade);
      assert.ok(trim.children.length);
      for (const mesh of trim.children) finite(mesh.instanceMatrix.array);
    }
  }
});

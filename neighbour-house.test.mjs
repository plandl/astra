import test from "node:test";
import assert from "node:assert/strict";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { siteFeatures } from "./engine/site-features.js";
import { sites } from "./gallery-sites.js";
import { catalog } from "./houses.js";
import { frame } from "./engine/plot-trees.js";
import { placeNeighbours, neighbourHouse } from "./engine/neighbour-house.js";
import { surroundings, disposeScenery } from "./engine/surroundings.js";
import { withScenery, edgeAt, scenery } from "./engine/edge-options.js";

const styles = ["Modern", "Art Deco", "Country"];
test("one two-storey house per side, entrances facing the street, with the front path and crowns clear", () => {
  for (const { id } of catalog) {
    const { plan } = resolveSource(JSON.stringify(sites[id]));
    const sides = plan.plot.edges.map(frame);
    placeNeighbours(sides, plan.plot);
    const adjacent = sides.filter((s) => s.lot);
    assert.equal(adjacent.length, 2);
    assert.deepEqual(
      new Set(adjacent.map((s) => s.lot.home.storeys)),
      new Set([2]),
    );
    assert.equal(new Set([id, ...adjacent.map((s) => s.lot.home.id)]).size, 3);
    for (const s of adjacent) {
      const l = s.lot;
      assert.equal(l.face.y, -1);
      assert.ok(l.walk.to > l.walk.from);
      assert.ok(l.u > l.span / 2 && s.l - l.u > l.span / 2);
      assert.ok(l.near > 3 && l.far < 28);
      const [first, ...rest] = styles.map((style) => neighbourHouse(s, style));
      assert.ok(first.geometry.attributes.position.count > 1500);
      for (const mesh of rest) {
        assert.deepEqual(
          mesh.geometry.attributes.position.array,
          first.geometry.attributes.position.array,
        );
        assert.notDeepEqual(
          mesh.geometry.attributes.color.array,
          first.geometry.attributes.color.array,
        );
      }
      for (const mesh of [first, ...rest]) disposeScenery(mesh);
    }
  }
});
test("all neighbour exteriors keep their shadows, night lights and snow during a sun study", () => {
  const { plan } = resolveSource(
    JSON.stringify({
      version: "1.0",
      "plot:Site": {
        points: [
          [0, 0],
          [30000, 0],
          [30000, 20000],
          [0, 20000],
        ],
        beyond: "neighbour",
      },
    }),
  );
  const model = siteFeatures(buildScene(plan), plan);
  for (const style of styles) {
    const context = surroundings(plan, style, model);
    context.setTreeShadows(false);
    const blocks = context.children.filter((child) => child.evening);
    assert.equal(blocks.length, 4);
    for (const b of blocks) {
      assert.ok(b.visible && b.castShadow && b.receiveShadow);
      const colour = b.geometry.attributes.color.array;
      const initial = colour.slice();
      b.evening(1);
      assert.notDeepEqual(colour, initial);
      b.evening(0);
      b.season({ snow: 1 });
      assert.notDeepEqual(colour, initial);
      b.season({ snow: 0 });
      assert.deepEqual(colour, initial);
    }
    disposeScenery(context);
  }
});
test("picker targets the nearest side and preserves explicit fence types and plot defaults", () => {
  assert.equal(scenery.CLIFF, "Mountains");
  const original = sites["sky-terrace"];
  const s = JSON.stringify(original);
  const { plan } = resolveSource(s);
  const { plot } = plan;
  assert.equal(edgeAt(plot, { x: 5, y: 5 }), undefined);
  for (const edge of plot.edges) {
    const { at, l } = frame(edge);
    assert.equal(edgeAt(plot, at(l / 2, 4)), edge);
  }
  const changed = withScenery(
    s,
    new Map([
      [2, "FIELD"],
      [3, "ROAD"],
      [4, "CLIFF"],
    ]),
  );
  const p = resolveSource(changed).plan.plot;
  assert.deepEqual(
    p.edges.map((e) => e.beyond),
    ["ROAD", "FIELD", "ROAD", "CLIFF"],
  );
  assert.deepEqual(
    p.edges.map((e) => e.fence),
    plot.edges.map((e) => e.fence),
  );
  assert.equal(withScenery(s, new Map()), s);
});

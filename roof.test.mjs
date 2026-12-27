import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MeshStandardMaterial } from "three";
import { resolveSource } from "@plandl/core";
import { buildScene } from "./engine/scene.js";
import { batches, meshFor } from "./engine/geometry.js";
import {
  basicFireplaces,
  chimneySections,
  isChimneyBreast,
  isStack,
  stackParts,
} from "./engine/chimney.js";
import { changeRoof } from "./engine/roof-transition.js";
import { VIEW_FLIGHT } from "./engine/interaction.js";
import { movingParts, roofStart, roofEnd } from "./engine/origami.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { houseSource } from "./houses.js";
import { SLAB_THICKNESS, area, clipConvex } from "@plandl/core/geometry";

test("a fitted chimney starts at the mantel without blocking the firebox", () => {
  for (const name of [
    "court-house",
    "library-lodge",
    "timber-hearth",
    "three-wings",
  ]) {
    const house = JSON.parse(readFileSync("houses/" + name + ".plandl.json"));
    for (const plot of [false, true]) {
      const { plan } = resolveSource(houseSource(house, plot));
      const { solids } = buildScene(plan);
      const fire = solids.find((s) => s.fire);
      const breast = solids.filter(
        (s) =>
          /chimney@/.test(s.id) &&
          s.sides === "inner-wall" &&
          s.storey === fire.storey,
      );
      assert.ok(breast.length);
      const basic = basicFireplaces({ solids });
      const posts = basic.solids.filter(
        (s) => isChimneyBreast(s) && s.storey === fire.storey,
      );
      const fitted = basic.solids.find((s) => s.fire);
      assert.equal(fitted.fire, fire.fire);
      assert.equal(fitted.footprint, fire.footprint);
      assert.equal(fitted.id, fire.id);
      assert.ok(posts.length);
      for (const post of posts) {
        assert.equal(
          post.bottom,
          name === "three-wings" ? fire.bottom : fire.top,
        );
        assert.equal(post.material, "wall-top");
        assert.equal(post.sides, "inner-wall");
      }
      for (const style of ["Modern", "Art Deco", "Country"]) {
        const walls = batches({ solids: [...breast, fire] }, style).find(
          (b) => b.material === "inner-wall",
        );
        const zs = walls.positions.filter((_, i) => i % 3 === 2);
        // Three Wings has a freestanding stove, leaving the wall intact.
        assert.equal(
          Math.round(Math.min(...zs) * 1000),
          name === "three-wings" ? fire.bottom : fire.top,
        );
        assert.equal(Math.round(Math.max(...zs) * 1000), breast[0].top);
      }
      assert.equal(breast[0].bottom, fire.bottom);
    }
  }
});

test("a chimney wider than the fireplace keeps both shoulders below the shelf", () => {
  const { plan } = resolveSource(
    readFileSync("examples/fireplaces.plandl.json", "utf8"),
  );
  const { solids } = buildScene(plan);
  const breast = solids.find(
    (s) => /chimney@/.test(s.id) && s.sides === "inner-wall",
  );
  const parts = chimneySections(breast, solids);
  const sides = parts.filter((p) => p.bottom === breast.bottom);
  const basic = basicFireplaces({ solids }).solids.filter(
    (s) => isChimneyBreast(s) && s.bottom === breast.bottom,
  );
  assert.deepEqual(
    basic.map((s) => s.footprint),
    sides.map((s) => s.footprint),
  );
  assert.equal(new Set(basic.map((s) => s.id)).size, 2);
  assert.equal(sides.length, 2);
  const [fire] = solids.filter((s) => s.fire);
  const surround = fire.parts.find(
    (p) => p.material === "stone" && p.top > 100,
  );
  for (const side of sides) {
    assert.equal(area(clipConvex(side.footprint, surround.footprint)), 0);
    assert.equal(area(side.footprint), 100 * 350);
  }
});

test("double-height fireplaces have a continuous shaft up to the roof on and off a plot", () => {
  for (const name of ["library-lodge", "timber-hearth"]) {
    const source = JSON.parse(
      readFileSync("houses/" + name + ".plandl.json", "utf8"),
    );
    for (const plot of [false, true]) {
      const { plan } = resolveSource(houseSource(source, plot));
      const model = buildScene(plan);
      const styled = siteFeatures(model, sitePlan(plan, model));
      const shaft = (s) => /chimney@/.test(s.id) && s.sides === "inner-wall";
      const [lower, upper] = styled.solids.filter(shaft);
      const [basicLower, basicUpper] =
        basicFireplaces(model).solids.filter(shaft);
      assert.equal(basicLower.top, basicUpper.bottom);
      assert.equal(upper.bottom, lower.top);
      assert.deepEqual(upper.footprint, lower.footprint);
      assert.equal(
        upper.top,
        styled.solids.find((s) => s.id.endsWith(":stack")).bottom,
      );
      assert.equal(
        model.solids.filter(shaft)[1].bottom,
        lower.top + SLAB_THICKNESS,
      );
      for (const style of ["Modern", "Art Deco", "Country"]) {
        const sides = batches({ solids: [lower, upper] }, style).filter(
          (g) => g.material === "inner-wall",
        );
        const heights = sides.map((g) =>
          g.positions.filter((_, i) => i % 3 === 2),
        );
        assert.equal(Math.max(...heights[0]), Math.min(...heights[1]));
      }
    }
  }
});

test("Barn Loft chimney profiles change shape without shifting the flue or the roof cut", () => {
  const { plan } = resolveSource(
    readFileSync("houses/barn-loft.plandl.json", "utf8"),
  );
  const solids = buildScene(plan).solids.filter(isStack);
  assert.ok(solids.some((s) => s.id.endsWith(":pot")));
  const profiles = new Set();
  const center = (pts) =>
    ["x", "y"].map((k) =>
      Math.round(pts.reduce((sum, p) => sum + p[k], 0) / pts.length),
    );
  for (const style of ["Modern", "Art Deco", "Country"]) {
    const groups = batches({ solids }, style);
    assert.ok(groups.length);
    assert.ok(
      groups.every(
        (b) =>
          b.stack &&
          b.ceiling &&
          b.phase === "roof" &&
          b.positions.every(Number.isFinite),
      ),
    );
    const profile = [];
    for (const s of solids) {
      const parts = stackParts(s, style);
      let z = s.bottom;
      for (const part of parts) {
        assert.equal(part.bottom, z);
        assert.ok(part.top > z);
        assert.deepEqual(center(part.footprint), center(s.footprint));
        z = part.top;
        profile.push([z, part.footprint]);
      }
      assert.equal(z, s.top);
    }
    profiles.add(JSON.stringify(profile));
  }
  assert.equal(profiles.size, 3);
});

test("3D reverses the exact Paper to house roof folds and restores the cutaway", () => {
  const { plan } = resolveSource(
    readFileSync("houses/barn-loft.plandl.json", "utf8"),
  );
  const model = buildScene(plan);
  const bucket = batches(model, "Modern", true).find(
    (b) => b.ceiling && b.material === "roof-tile",
  );
  const material = new MeshStandardMaterial();
  const ghost = new MeshStandardMaterial();
  const materials = new Map([[bucket.material, material]]);
  const mesh = meshFor(materials, bucket.material, bucket);
  const rest = mesh.geometry;
  const slab = batches(model, "Modern", true).find(
    (b) => b.ceiling && b.material === "roof" && b.storey === bucket.storey,
  );
  const deck = meshFor(materials, slab.material, slab);
  const deckVertices = () => deck.geometry.attributes.position.array;
  const originalDeck = deckVertices().slice();
  const vertices = () => mesh.geometry.attributes.position.array.slice();
  const initial = vertices();
  const frames = [];
  const v = {
    model,
    plan: sitePlan(plan, model),
    doors: [],
    options: { roof: true },
    motion: { matches: false },
    materials,
    buckets: [
      { ...bucket, mesh },
      { ...slab, mesh: deck },
    ],
    render() {},
    drawScene() {
      frames.push(vertices());
    },
  };
  const paper = movingParts(v, []);
  paper.draw(roofStart + (roofEnd - roofStart) / 2);
  const folded = vertices();
  assert.ok(deckVertices().every((x) => x === 0));
  paper.dispose();
  assert.deepEqual(deckVertices(), originalDeck);
  assert.notDeepEqual(folded, initial);
  changeRoof(v, false);
  v.options.roof = false;
  mesh.material = ghost;
  v.roofTransition.draw(0);
  assert.deepEqual(frames.at(-1), initial);
  v.roofTransition.draw(VIEW_FLIGHT / 2);
  assert.ok(deckVertices().every((x) => x === 0));
  assert.deepEqual(frames.at(-1), folded);
  assert.equal(mesh.material, ghost);
  assert.equal(mesh.position.z, 0);
  changeRoof(v, true);
  v.options.roof = true;
  mesh.material = material;
  v.roofTransition.draw(VIEW_FLIGHT);
  assert.deepEqual(frames.at(-1), folded);
  v.roofTransition.draw(2 * VIEW_FLIGHT);
  assert.equal(v.roofTransition, undefined);
  assert.equal(mesh.material, material);
  assert.equal(mesh.geometry, rest);
  assert.deepEqual(deckVertices(), originalDeck);
  assert.deepEqual(frames.at(-1), initial);
  v.motion.matches = true;
  changeRoof(v, false);
  assert.equal(v.roofTransition, undefined);
});

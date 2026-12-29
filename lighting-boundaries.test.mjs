import test from "node:test";
import assert from "node:assert/strict";
import {
  Vector4,
  Vector3,
  ShaderLib,
  MeshStandardMaterial,
  Group,
} from "three";
import { lightingUniforms, styleFixtures } from "./engine/lighting.js";
import { wallShadows, spill } from "./engine/wall-shadow.js";

const lamp = {
  point: new Vector3(2, 2, 2.1),
  bounds: new Vector4(0, 4, 0, 4),
  storey: 0,
  floor: 0,
};
function piece(lo, hi) {
  return {
    kind: "wall",
    storey: 0,
    bottom: 0,
    top: 2600,
    footprint: [
      { x: 3940, y: lo },
      { x: 4060, y: lo },
      { x: 4060, y: hi },
      { x: 3940, y: hi },
    ],
  };
}
function sample(texture, x, y, tile = 0) {
  const { data, width } = texture.image;
  const size = width / 8;
  const pos = (t) => Math.floor(((t + spill) * size) / (4 + spill * 2));
  const i = 2 * (pos(x) + size * tile + pos(y) * width);
  return [data[i], data[i + 1]];
}

test("interior light falls across an open threshold, stopping at the wall and the closed leaf", () => {
  const model = {
    solids: [
      piece(0, 1500),
      piece(2500, 4000),
      { ...piece(1500, 2500), bottom: 2000 },
    ],
  };
  const door = { solid: { ...piece(1500, 2500), kind: "door" }, openness: 1 };
  const texture = wallShadows(
    model,
    [lamp, { ...lamp, storey: 1, floor: 3 }],
    [door],
  );
  assert.equal(sample(texture, 5, 2)[0], 255);
  assert.equal(sample(texture, 5, 1)[0], 0);
  assert.equal(sample(texture, 5, 1, 1)[0], 255);
  // The contact shadow is strongest right by the skirting and fades inward.
  assert.ok(sample(texture, 3.93, 1)[1] > sample(texture, 3.82, 1)[1]);
  assert.equal(sample(texture, 3.5, 1)[1], 0);
  const penumbra = sample(texture, 5, 1.25)[0];
  assert.ok(penumbra > 0 && penumbra < 255);
  const v = texture.version;
  texture.updateDoors();
  assert.equal(texture.version, v);
  door.openness = 0;
  texture.updateDoors();
  assert.equal(sample(texture, 5, 2)[0], 0);
  assert.equal(sample(texture, 5, 2, 1)[0], 255);
  door.openness = 1;
  texture.updateDoors();
  assert.equal(sample(texture, 5, 2)[0], 255);
  door.openness = 0;
  door.solid.parts = [{ material: "pane" }];
  const glazed = wallShadows(model, [lamp], [door]);
  assert.equal(sample(glazed, 5, 2)[0], 255);
  texture.dispose();
  glazed.dispose();
});

test("the wall and floor masks share the standard three.js lighting pass", () => {
  const mat = new MeshStandardMaterial();
  const u = lightingUniforms([["floor", mat]]);
  const source = { ...ShaderLib.standard, uniforms: {} };
  mat.onBeforeCompile(source);
  assert.equal(source.uniforms.wallShadow, u.wallShadow);
  assert.match(source.fragmentShader, /texture2D\(wallShadow,/);
  assert.match(source.fragmentShader, /texture2D\(floorShadow,/);
  assert.match(
    source.fragmentShader,
    /reflectedLight.indirectDiffuse\*=1.-cornerShade/,
  );
  mat.dispose();
});

test("changing finishes remakes bedside and vaulted lights while keeping lamp identity and grip", () => {
  for (const type of ["BEDSIDE", "LIVING"]) {
    const group = new Group(),
      grip = new Group();
    group.add(grip);
    const l = {
      type,
      group,
      radius: 0.21,
      drop: type === "BEDSIDE" ? 0 : 0.74,
      slope: { dx: 0.42, dy: 0 },
      shade: new MeshStandardMaterial(),
      trim: new MeshStandardMaterial(),
    };
    const silhouettes = new Set();
    for (const name of ["Country", "Modern", "Art Deco", "Modern"]) {
      styleFixtures([l], name);
      assert.equal(l.group.children.length, 3);
      assert.equal(l.group.children[0], grip);
      const array = group.children[1].geometry.attributes.position.array;
      assert.ok(array.every(Number.isFinite));
      silhouettes.add(JSON.stringify([...array]));
    }
    assert.equal(silhouettes.size, 3);
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, Matrix4, Raycaster, Vector3 } from "three";
import { resolveSource } from "@plandl/core";
import * as geometry from "@plandl/core/geometry";
import { buildScene } from "./engine/scene.js";
import { batches } from "./engine/geometry.js";
import { inhabited } from "./engine/inhabited/index.js";
import { orientedSource } from "./engine/orientation.js";
import { sitePlan } from "./engine/site-plan.js";
import { vaultedRooms } from "./engine/vaults.js";
import { configurations } from "./houses.js";

const source = readFileSync("examples/attic-stairs.plandl.json", "utf8");
const skip =
  !geometry.atticProfile && "Requires local PlanDL builds (npm run try)";

function projectedArea(positions) {
  let area = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const [x, y, , bx, by, , cx, cy] = positions.slice(i, i + 9);
    area += Math.abs((bx - x) * (cy - y) - (by - y) * (cx - x)) / 2;
  }
  return area;
}

test(
  "the attic and exterior spiral survive every rotation and mirror",
  { skip },
  () => {
    for (const state of configurations) {
      const { plan } = resolveSource(orientedSource(source, state));
      assert.deepEqual(plan.diagnostics, []);
      assert.equal(plan.stairs[0].stair.turn, state.mirror ? "RIGHT" : "LEFT");
      const scene = buildScene(plan);
      const model = vaultedRooms(scene, sitePlan(plan, scene));
      assert.ok(model.vaults.some((v) => v.attic));
      const roof = model.solids.find((s) => s.displaySurfaces);
      const underside = roof.surfaces.find((f) => f.material === "soffit");
      const drawn = batches({ solids: [roof] });
      const ceiling = drawn.find((f) => f.material === "ceiling");
      const eaves = drawn.find((f) => f.material === "soffit");
      const indoor = projectedArea(ceiling.positions);
      const outdoor = projectedArea(eaves.positions);
      const office = plan.rooms.find((r) => r.name === "Office");
      const outline = geometry.spaceOutline(office);
      assert.ok(Math.abs(indoor - geometry.area(outline) / 1e6) < 0.001);
      assert.ok(
        ceiling.positions.every(
          (x, i, xyz) =>
            i % 3 !== 0 ||
            geometry.spaceContains(office, {
              x: Math.round(x * 1000),
              y: Math.round(xyz[i + 1] * 1000),
            }),
        ),
      );
      assert.ok(outdoor > 0);
      assert.ok(
        Math.abs(indoor + outdoor - projectedArea(underside.positions) / 1e6) <
          0.001,
      );
      assert.ok(eaves.charts.every((chart) => chart.uv.every(Number.isFinite)));
      assert.ok(!scene.solids.some((s) => s.displaySurfaces));
      const windows = model.solids.filter(
        (s) => s.kind === "window" && s.surfaces,
      );
      assert.equal(windows.length, 3);
      const rod = model.solids.find((s) => s.curtainTrack);
      const peak = Math.max(...windows.map((w) => w.top));
      assert.ok(rod.top < peak && rod.top > peak - 300);
    }
  },
);

function studio() {
  const { plan } = resolveSource(source);
  const scene = buildScene(plan);
  const life = inhabited(plan, scene);
  life.root.updateMatrixWorld();
  const tap = (x, direction = -1) =>
    life.pick(
      new Raycaster(new Vector3(x, 3, 4.5), new Vector3(0, direction, 0)),
    );
  return { scene, life, tap };
}

for (const name of ["Country", "Art Deco"]) {
  test(
    name + " tiebacks release both panels and keep the heading on the pitch",
    { skip },
    () => {
      const { scene, life, tap } = studio();
      life.style(name);
      const rod = scene.solids.find((s) => s.curtainTrack);
      const parts = [];
      life.root.traverseVisible((m) => {
        if (m.name === "Drapery") parts.push(m);
      });
      assert.equal(parts.length, 6);
      const panels = parts.slice(0, 2);
      const tops = panels.map((m) =>
        m.geometry.attributes.position.array.slice(
          0,
          3 * (m.geometry.parameters.widthSegments + 1),
        ),
      );
      assert.equal(tap(1.85).label, "Draw curtains");
      tap(1.85).click(true);
      for (const [i, m] of panels.entries()) {
        assert.deepEqual(
          m.geometry.attributes.position.array.slice(0, tops[i].length),
          tops[i],
        );
        const bounds = new Box3().setFromObject(m, true);
        assert.ok(Math.abs(bounds.max.z - rod.top / 1000) < 0.05);
        assert.ok(bounds.min.z >= 3 && bounds.min.z < 3.04);
        assert.ok(
          Math.min(Math.abs(bounds.min.x - 3), Math.abs(bounds.max.x - 3)) <
            0.001,
        );
      }
      assert.equal(tap(3.5).label, "Open curtains");
      tap(3.5).click(true);
      assert.equal(tap(3.5).label, "Draw curtains");
      life.dispose();
    },
  );
}

test(
  "vertical blinds rotate together, retain state across styles and leave the opposite windows independent",
  { skip },
  () => {
    const { scene, life, tap } = studio();
    life.style("Modern");
    const rods = scene.solids.filter((s) => s.curtainTrack);
    assert.equal(rods.length, 3);
    assert.equal(batches({ solids: rods }, "Modern").length, 0);
    assert.ok(batches({ solids: rods }, "Art Deco").length);
    const slats = life.root.getObjectByName("Vertical slats");
    const matrices = () =>
      Array.from({ length: slats.count }, (_, i) => {
        const m = new Matrix4();
        slats.getMatrixAt(i, m);
        return m.elements;
      });
    const first = matrices();
    assert.ok(first.every((m) => Math.abs(m[0]) < 0.01));
    assert.ok(first[0][10] < first[Math.floor(first.length / 2)][10]);
    assert.equal(tap(2.5).label, "Close blinds");
    tap(2.5).click(true);
    const closed = matrices();
    for (const [i, m] of closed.entries()) {
      assert.ok(m[0] > 0.98);
      assert.deepEqual(m.slice(10, 15), first[i].slice(10, 15));
    }
    assert.equal(tap(2.5).label, "Open blinds");
    life.style("Country");
    assert.equal(tap(2.5).label, "Open curtains");
    assert.equal(tap(1.45, 1).label, "Draw curtains");
    tap(1.45, 1).click(true);
    life.style("Modern");
    assert.equal(tap(1.45, 1).label, "Open blinds");
    assert.equal(tap(4.5, 1).label, "Close blinds");
    tap(2.5).click(true);
    assert.deepEqual(matrices(), first);
    life.show(0);
    assert.equal(tap(2.5), undefined);
    life.dispose();
  },
);

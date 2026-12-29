import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4 } from "three";
import { resolveSource } from "@plandl/core";
import { area, clipConvex } from "@plandl/core/geometry";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { siteFeatures } from "./engine/site-features.js";
import { roomDoorParts } from "./engine/door-panels.js";
import { interior } from "./engine/interior.js";
import { lightingUniforms } from "./engine/lighting.js";
import { designs } from "./engine/styles.js";
import { sites } from "./gallery-sites.js";
import { houseSource } from "./houses.js";

for (const plot of [false, true]) {
  const { plan } = resolveSource(houseSource(sites["barn-loft"], plot));
  const raw = buildScene(plan),
    site = sitePlan(plan, raw);
  const model = siteFeatures(raw, site);
  const leaves = model.solids.filter((s) => s.open && /(^|\/)door@/.test(s.id));
  test(
    "Room doors have three different profiles inside their compiled swing or track, plot " +
      plot,
    () => {
      assert.ok(leaves.some((s) => s.slide) && leaves.some((s) => s.hinge));
      for (const s of leaves) {
        const shapes = new Set();
        for (const name of Object.keys(designs)) {
          const parts = roomDoorParts(s, name, model.entrances);
          shapes.add(
            JSON.stringify(
              parts.map(({ footprint, top, bottom }) => [
                footprint,
                top,
                bottom,
              ]),
            ),
          );
          for (const p of parts) {
            if (s.parts.includes(p)) continue;
            assert.ok(
              p.top <= s.top && p.bottom >= s.bottom && p.bottom < p.top,
            );
            const size = area(p.footprint);
            assert.ok(
              size > 0 &&
                Math.abs(area(clipConvex(p.footprint, s.footprint)) - size) <
                  0.01,
            );
          }
          for (const p of s.parts.filter((p) =>
            ["pane", "metal"].includes(p.material),
          ))
            assert.ok(parts.includes(p));
        }
        assert.equal(shapes.size, 3);
      }
    },
  );
  test(
    "Modern keeps the front colour outside and uses a single inside finish down to the skirting, plot " +
      plot,
    () => {
      for (const s of leaves.filter((s) => s.hinge)) {
        const out = model.entrances.find((e) => e.id === s.id)?.out;
        const face = roomDoorParts(s, "Modern", model.entrances).filter(
          (p) => p.material !== "metal",
        );
        assert.ok(face.some((p) => p.material === "lacquer"));
        assert.equal(
          face.some((p) => p.material === "door"),
          !!out,
        );
        const frame = model.solids.find((o) => o.id === s.id + ":head");
        assert.ok(frame.parts.some((p) => p.material === "door-lining"));
        assert.equal(
          frame.parts.some((p) => p.material === "frame"),
          !!out,
        );
      }
      const trim = interior(
        site,
        model,
        new Matrix4(),
        "Modern",
        lightingUniforms([]),
      );
      const matrix = new Matrix4();
      const found = new Set();
      for (const mesh of trim.children) {
        if (!mesh.isInstancedMesh) continue;
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          const h = Math.round(matrix.elements[10] * 1000);
          if ([75, 13, 2100].includes(h)) {
            assert.equal(
              "#" + mesh.material.color.getHexString(),
              designs.Modern.colors.lacquer,
            );
            found.add(h);
          }
        }
      }
      assert.equal(found.size, 3);
      trim.dispose();
    },
  );
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSource } from "@plandl/core";
import { catalog, houseSource } from "./houses.js";
import { buildScene } from "./engine/scene.js";
import { sitePlan } from "./engine/site-plan.js";
import { diningModel } from "./engine/dining.js";
import { furnitureParts } from "./engine/furniture.js";

function scene(id, plot) {
  const raw = JSON.parse(readFileSync("houses/" + id + ".plandl.json"));
  const { plan } = resolveSource(houseSource(raw, plot));
  const model = buildScene(plan);
  return { model, plan: sitePlan(plan, model) };
}
const prints = (model, plan) =>
  diningModel(model, plan).artwork.filter((p) => p.bed);
test("Panoramas stay centred and clear the highest headboard on both floors, standalone and placed", () => {
  for (const { id } of catalog)
    for (const plot of [false, true]) {
      const { model, plan } = scene(id, plot);
      const pictures = prints(model, plan);
      assert.equal(new Set(pictures.map((p) => p.bed)).size, pictures.length);
      assert.equal(
        pictures.length,
        plan.furniture.filter((f) => f.type === "BED").length,
        id,
      );
      for (const pic of pictures) {
        const bed = model.solids.find((s) => s.id === pic.bed);
        const [a, b] = bed.footprint;
        const along = a.x === b.x ? "y" : "x";
        assert.equal(pic.storey, bed.storey);
        assert.ok(
          Math.abs(pic[along] * 1000 - (a[along] + b[along]) / 2) < 0.01,
        );
        for (const style of ["Modern", "Country", "Art Deco"]) {
          const top = Math.max(
            ...furnitureParts({ ...bed, fitting: "BED" }, style).map(
              (p) => p.top,
            ),
          );
          assert.ok(
            (pic.z - pic.w / 4) * 1000 - 30 - top >= 100,
            style + " " + id,
          );
        }
      }
    }
});

test("Windows and low ceilings suppress art instead of displacing it", () => {
  const { model, plan } = scene("barn-loft", true);
  const pic = prints(model, plan)[0];
  const bed = model.solids.find((s) => s.id === pic.bed);
  const f = plan.furniture.find(
    (f) => f.prefix + "furniture@" + f.location.line === bed.id,
  );
  const room = plan.rooms.find((r) => r.name === f.room);
  const x = room.bounds.maxX,
    y = pic.y * 1000;
  const window = {
    type: "WINDOW",
    start: { x, y: y - 200 },
    end: { x, y: y + 200 },
    storey: room.storey,
    prefix: room.prefix,
    location: { line: 555 },
  };
  assert.ok(
    !prints(model, { ...plan, openings: [...plan.openings, window] }).some(
      (p) => p.bed === bed.id,
    ),
  );
  assert.ok(
    !prints(model, {
      ...plan,
      rooms: plan.rooms.map((r) =>
        r === room ? { ...r, roomHeight: 2200 } : r,
      ),
    }).some((p) => p.bed === bed.id),
  );
});

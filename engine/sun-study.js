import {
  sheetFrame,
  planToSheet,
} from "../node_modules/@plandl/viewer/dist/drawing-point.js";
import { atStorey, groundIndex } from "./plot-levels.js";
import { sunPatches, buildScene } from "./drawing-scene.js";
import { plotLight } from "./plot-sun.js";

// The viewer replaces the SVG for structural edits, floor changes, Plot,
// grid, labels or rotation. Key the references to the actual sheet so no
// old coordinates or disconnected nodes survive those changes.
const studies = new WeakMap();

function bind(svg, plan) {
  const floors = [];
  const yards = [];
  const sheets = svg.querySelectorAll(".plandl-storey");
  for (const sheet of sheets.length ? sheets : [svg]) {
    const level = sheet.dataset.storey;
    let frame;
    if (plan.plot) {
      const yard = sheet.querySelector(".astra-plot-sun");
      if (!yard) return;
      const { e: x, f: y } = yard.transform.baseVal.getItem(0).matrix;
      frame = { x, y };
      yards.push(yard.querySelectorAll("g[mask] > path"));
    } else {
      frame = sheetFrame(
        sheet.querySelector(".plandl-grid")?.outerHTML ?? "",
        plan.grid,
      );
      if (!frame) return;
    }
    for (const group of sheet.querySelectorAll(".plandl-sunlight")) {
      const house = group.closest(".plandl-plan")?.dataset.plan;
      const child = plan.plans?.find((p) => p.name === house)?.plan;
      const relative =
        level === undefined ? 0 : Number(level) - groundIndex(plan);
      const storey = child
        ? (atStorey(child, relative) ?? atStorey(child, 0))?.name
        : plan.storeys
          ? level
          : undefined;
      floors.push({ group, house, storey, frame });
    }
  }
  if (!floors.length || yards.some((paths) => paths.length !== 3)) return;
  return { floors, yards, model: plan.plot ? buildScene(plan) : undefined };
}

// Match the native renderer's patch order, stroke and coordinate precision.
export function patchShapes(patches, { frame, house, storey }) {
  return patches
    .filter((p) => p.plan === house && p.storey === storey)
    .map(({ polygon }) => {
      const points = polygon
        .map((point) => {
          const { x, y } = planToSheet(point, frame);
          return Number(x.toFixed(2)) + "," + Number(y.toFixed(2));
        })
        .join(" ");
      return `<polygon points="${points}" fill="#f6ad55" fill-opacity="0.5" stroke="#dd6b20" stroke-width="10" stroke-opacity="0.6"/>`;
    })
    .join("");
}

export function updateStudy(drawing, plan, { position, north }) {
  const svg = drawing.querySelector(":scope > svg");
  if (!svg) return false;
  const study = studies.get(svg) ?? bind(svg, plan);
  if (!study) return false;
  studies.set(svg, study);
  const patches = sunPatches(plan, position, north);
  for (const floor of study.floors) {
    const shapes = patchShapes(patches, floor);
    if (shapes !== floor.previous) floor.group.innerHTML = shapes;
    floor.previous = shapes;
  }
  if (study.model) {
    const { warmth, night, shade, shadows } = plotLight(
      study.model,
      patches.plotSun,
    );
    for (const [day, dark, shadow] of study.yards) {
      day.setAttribute("opacity", warmth);
      dark.setAttribute("opacity", night);
      shadow.setAttribute("opacity", shade);
      shadow.setAttribute("d", shadows);
    }
  }
  return true;
}

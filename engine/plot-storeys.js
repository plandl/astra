// The stock viewer exposes a site's levels only in 3D. Use those exact
// choices for the floor picker and the 2D press, without changing the
// resolved plan the model, sun study and collision checks receive.
import { renderSvg as draw } from "@plandl/svg";
import { storeyPlan } from "@plandl/core";
import { connectWalkPress as connect } from "../node_modules/@plandl/viewer/dist/walk-press.js";
import {
  storeyChoices,
  syncStoreyPicker as sync,
} from "../node_modules/@plandl/viewer/dist/storey-picker.js";
export {
  storeyChoices,
  storeyIndex,
} from "../node_modules/@plandl/viewer/dist/storey-picker.js";

export function syncStoreyPicker(select, control, plan, threeD) {
  return sync(select, control, plan, threeD || !!plan.plans?.length);
}

export function walkPlan(plan) {
  if (!plan?.plans?.length) return plan;
  const choices = storeyChoices(plan);
  if (!choices.length) return plan;
  return { ...plan, storeys: choices.map(({ value }) => ({ name: value })) };
}

export function connectWalkPress(drawing, host) {
  return connect(drawing, { ...host, plan: () => walkPlan(host.plan()) });
}

// The SVG renderer draws each placed building's ground storey. Supply a
// single-storey slice for this drawing only, preserving its plot transform.
// Garden features without upper levels remain as context, never as floors.
function atLevel(plan, index) {
  if (index === 0) return plan;
  return {
    ...plan,
    plans: plan.plans.map((p) => {
      const level = p.plan.storeys?.filter((s) => !s.basement)[index];
      return level ? { ...p, plan: storeyPlan(p.plan, level.name) } : p;
    }),
  };
}

function labelText(label) {
  return label
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function renderSvg(plan, options = {}) {
  const levels = plan.plans?.length ? storeyChoices(plan) : [];
  if (!levels.length) return draw(plan, options);
  const selected = levels.find((choice) => choice.value === options.storey);
  const sheets = (selected ? [selected] : levels).map(({ value, label }) => {
    // Keep the grid reference available to the native pointer mapper even
    // when the reader hides the grid and selects a single site level.
    const svg = draw(atLevel(plan, Number(value)), { ...options, grid: true });
    const [, width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    // Reuse the plot drawing at 1:1 in millimetres. A single white paper
    // background and title belong to the outer SVG, not to each panel.
    let body = svg
      .slice(svg.indexOf("<g "), svg.lastIndexOf("</svg>"))
      .replaceAll('id="plandl-', 'id="level-' + value + "-plandl-")
      .replaceAll("url(#plandl-", "url(#level-" + value + "-plandl-");
    if (!options.grid)
      body = body.replace(
        '<g class="plandl-grid"',
        '<g class="plandl-grid" display="none"',
      );
    return { value, label, width: Number(width), height: Number(height), body };
  });
  const w = Math.max(...sheets.map((s) => s.width));
  const font = w / 34;
  const header = font * 2.2;
  const step = w + Math.max(200, (w - 1000) * 0.12 - 1000);
  const width = w + step * (sheets.length - 1);
  const height = Math.max(...sheets.map((s) => s.height)) + header;
  const panels = sheets
    .map(
      ({ value, label, body }, i) =>
        `<g class="plandl-storey" data-storey="${value}" transform="translate(${i * step} ${header})">` +
        `<text x="500" y="${-font * 0.5}" font-family="system-ui,sans-serif" font-size="${font}" font-weight="700" fill="#243449">${labelText(label)}</text>` +
        body +
        "</g>",
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${Math.round((1200 * height) / width)}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title"><title id="title">PlanDL floor plan</title><rect width="100%" height="100%" fill="white"/>${panels}</svg>`;
}

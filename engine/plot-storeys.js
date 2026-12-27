import { renderSvg as draw } from "@plandl/svg";
import { storeyPlan } from "@plandl/core";
import { connectWalkPress as connect } from "../node_modules/@plandl/viewer/dist/walk-press.js";
import {
  storeyChoices as nativeChoices,
  syncStoreyPicker as sync,
} from "../node_modules/@plandl/viewer/dist/storey-picker.js";
import {
  onlyHouse,
  walkHouses,
  walkStoreys as nativeWalkStoreys,
} from "../node_modules/@plandl/viewer/dist/walk-choices.js";
import { atStorey, groundIndex } from "./plot-levels.js";
import { drawn } from "./drawing-scene.js";
import { lightPlot } from "./plot-sun.js";
export { groundIndex, onlyHouse, walkHouses };
export { updateStudy } from "./sun-study.js";

export function storeyChoices(plan) {
  const choices = nativeChoices(plan);
  if (!plan.plans?.length) return choices;
  const ground = groundIndex(plan);
  if (!ground) return choices;
  const levels = [];
  for (let relative = -ground; relative < 0; relative++) {
    const labels = new Set();
    for (const p of plan.plans) {
      const floor = atStorey(p.plan, relative);
      if (floor) labels.add(floor.label ?? floor.name);
    }
    levels.push(labels.size === 1 ? [...labels][0] : "Basement " + -relative);
  }
  if (!choices.length) {
    const house = plan.plans.find((p) => groundIndex(p.plan));
    const level = atStorey(house.plan, 0);
    levels.push(level.label ?? level.name);
  } else levels.push(...choices.map((c) => c.label));
  return levels.map((label, i) => ({ value: String(i), label }));
}

export function storeyIndex(plan, value) {
  if (!value) return undefined;
  const index = storeyChoices(plan).findIndex((c) => c.value === value);
  return index < 0 ? undefined : index;
}

export function walkStoreys(plan, house) {
  if (!plan.plans?.length || !groundIndex(plan))
    return nativeWalkStoreys(plan, house);
  const child = plan.plans.find(
    (p) => p.name === (house ?? onlyHouse(plan)),
  )?.plan;
  if (!child || !(child.storeys?.length > 1)) return [];
  const shift = groundIndex(plan) - groundIndex(child);
  return child.storeys.map((s, i) => ({
    index: i + shift,
    label: s.label ?? s.name,
  }));
}

export function walkPlan(plan) {
  if (!plan?.plans?.length) return plan;
  const choices = storeyChoices(plan);
  if (!choices.length) return plan;
  return {
    ...plan,
    storeys: choices.map(({ value, label }) => ({ name: value, label })),
  };
}

// Open plotted drawings at full size on the ground floor. Only set this
// default on first load, so All storeys stays selected on later redraws.
// Removing Plot restores the complete house sheet. Adding it can preserve
// an explicit upstairs selection in the standalone drawing.
const previous = new WeakMap();
export function syncStoreyPicker(select, control, plan, threeD) {
  const plotted = !!plan.plans?.length;
  const before = previous.get(select);
  const ground = groundIndex(plan);
  const old = select.value;
  const value = sync(select, control, walkPlan(plan), threeD);
  const choices = storeyChoices(plan);
  previous.set(select, { plotted, ground, choices });
  if (threeD || control.hidden) return value;
  if (before?.plotted && !plotted) {
    select.value = "";
    return undefined;
  }
  if (before && before.plotted !== plotted && old) {
    const from = before.choices.findIndex((choice) => choice.value === old);
    const target = choices[from - before.ground + ground];
    if (from >= 0 && target) return (select.value = target.value);
  }
  if (plotted && !value && !before?.plotted)
    return (select.value = choices[ground].value);
  return value;
}

export function connectWalkPress(drawing, host) {
  return connect(drawing, { ...host, plan: () => walkPlan(host.plan()) });
}

// The SVG renderer draws each placed building's ground storey. Supply a
// single-storey slice for this drawing only, preserving its plot transform.
// Garden features without upper levels remain as context, never as floors.
function atLevel(plan, levelIndex) {
  const index = levelIndex - groundIndex(plan);
  if (index === 0) return plan;
  return {
    ...plan,
    plans: plan.plans.map((p) => {
      const level = atStorey(p.plan, index);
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
  drawn(plan);
  const levels = plan.plans?.length ? storeyChoices(plan) : [];
  const sun = options.sunlight?.plotSun;
  if (!levels.length) {
    // The native viewer reserves the grid band even with Grid off. Keep
    // its coordinate reference for subsequent lighting and Walk updates.
    const hiddenGrid =
      !plan.plot && options.sunlight && !options.grid && options.keepGridSpace;
    let svg = draw(plan, hiddenGrid ? { ...options, grid: true } : options);
    if (hiddenGrid)
      svg = svg.replaceAll(
        '<g class="plandl-grid"',
        '<g class="plandl-grid" display="none"',
      );
    return lightPlot(svg, plan, sun, groundIndex(plan));
  }
  const selected = levels.find((choice) => choice.value === options.storey);
  const sheets = (selected ? [selected] : levels).map(({ value, label }) => {
    // Keep the grid reference available to the native pointer mapper even
    // when the reader hides the grid and selects a single site level.
    const svg = lightPlot(
      draw(atLevel(plan, Number(value)), { ...options, grid: true }),
      plan,
      sun,
      Number(value),
    );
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

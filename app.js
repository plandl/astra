import { catalog, houseSource } from "./houses.js";
import { assemble as unfold } from "./engine/unfold.js";
import { showcase } from "./showcase.js";

import { reviewState, reviews } from "./review.js";
import { resolveSource } from "@plandl/core";
import examples from "./examples/index.json";
import placed from "./examples/site-three-houses.placed.json";
import { mountViewer } from "@plandl/viewer";
import { FullscreenToggle } from "./node_modules/@plandl/viewer/dist/fullscreen.js";
import { PlanViewer3D } from "@plandl/3d/viewer";
import { basicFireplaces } from "./engine/chimney.js";
import {
  mainHouse,
  orientedSource,
  presentation,
} from "./engine/orientation.js";
import { Comparison } from "./engine/comparison.js";
import { conditions } from "./engine/conditions.js";
import {
  mobileFrame,
  mobileFraming,
  overviewShot,
  registerSheet,
} from "./engine/framing.js";
import { buildScene, onDrawing } from "./engine/drawing-scene.js";
import { startPlanner, tourPlan } from "./engine/tour-state.js";
import { Studio } from "./engine/renderer.js";
import { changeRoof } from "./engine/roof-transition.js";
import { designs } from "./engine/styles.js";
import { assemble, leaveWalk, sheetLayout } from "./engine/assembly.js";
import { fadeFrame } from "./engine/layer-controls.js";
import house from "./house.json";

const $ = (selector) => document.querySelector(selector);
const root = $("#scene");
const query = new URLSearchParams(location.search);
let original = query.has("original");
const review = query.get("review");
const requested = Object.hasOwn(reviews, review)
  ? reviews[review][0]
  : query.get("example");
const example = Object.hasOwn(examples, requested) ? requested : "";
const custom = query.has("local")
  ? sessionStorage.getItem("plandl-viewer-file")
  : null;
const reviewHouse =
  !custom && !example && Object.hasOwn(reviews, review)
    ? catalog.find((h) => h.id === requested)
    : undefined;
const demo = !!review && !example && !custom && !reviewHouse;
// The shared Build link opens on a front door, not a service wall. A
// visitor's explicit house choice (including Barn Loft) always wins.
const requestedHouse =
  query.get("house") ?? (query.get("demo") === "build" ? "t-house" : null);
const selected =
  reviewHouse ?? catalog.find((h) => h.id === requestedHouse) ?? catalog[2];
const site = require("./houses/" + selected.id + ".plandl.json");
const gardens = __GALLERY_PLOTS__[selected.id];
function gallerySource(state, plot) {
  return orientedSource(
    houseSource(site, plot),
    state,
    plot ? gardens : undefined,
  );
}
let onPlot = query.has("plot")
  ? query.get("plot") !== "0"
  : review === "christmas";
const source =
  custom ??
  (example
    ? JSON.stringify(require("./examples/" + example + ".plandl.json"))
    : demo
      ? JSON.stringify(house)
      : gallerySource({ rotate: 0, mirror: false }, onPlot));
const picker = $("#plans"),
  plot = $("#plot");
for (const h of catalog) {
  const option = new Option(h.name + " · " + Math.round(h.area) + " m²", h.id);
  option.title =
    h.feature + " · " + h.storeys + (h.storeys === 1 ? " floor" : " floors");
  picker.add(option);
}
const key = custom ? "local" : demo ? "fixture" : example || selected.id;
if (custom || example || demo) {
  picker.add(
    new Option(custom ? "Local plan" : demo ? "PlanDL" : example, key),
  );
  plot.parentElement.hidden = true;
}
picker.add(new Option("Open plan file…", "open"));
picker.add(new Option("Paste PlanDL code…", "paste"));
picker.value = key;
picker.title = [picker.selectedOptions[0].text, picker.selectedOptions[0].title]
  .filter(Boolean)
  .join(" · ");
plot.checked = onPlot;
plot.onchange = async () => {
  const include = plot.checked;
  plot.disabled = true;
  plot.setAttribute("aria-busy", "true");
  try {
    await afterPaint();
    previousSheet = undefined;
    await demos.swapPlot(gallerySource(orientation.state, include));
    onPlot = include;
    const url = new URL(location.href);
    if (include) url.searchParams.set("plot", "1");
    else url.searchParams.delete("plot");
    url.searchParams.set("house", selected.id);
    url.searchParams.set("style", style);
    if (demos.current) url.searchParams.set("demo", demos.link);
    else url.searchParams.delete("demo");
    if (handle.state().mode === "3d") url.searchParams.set("view", "outside");
    else url.searchParams.delete("view");
    history.replaceState(history.state, "", url);
  } catch (error) {
    $("#message").textContent = error.message;
    plot.checked = onPlot;
  } finally {
    plot.disabled = false;
    plot.removeAttribute("aria-busy");
  }
};
function navigate(id) {
  const params = new URLSearchParams();
  if (original) params.set("original", "1");
  if (id === "local") params.set("local", "1");
  else {
    params.set("house", id);
    if (plot.checked) params.set("plot", "1");
  }
  params.set("style", style);
  if (handle.state().mode === "3d") params.set("view", "outside");
  if (!original && demos?.current) params.set("demo", demos.link);
  location.search = params.toString();
}
const paste = $("#paste-plan");
const code = $("#plan-code");
const issue = $("#plan-issue");
picker.onchange = () => {
  const choice = picker.value;
  if (choice !== "open" && choice !== "paste") return navigate(choice);
  picker.value = key;
  if (choice === "open") $("#file").click();
  else {
    paste.showModal();
    code.focus();
    code.select();
  }
};

function openLocal(text) {
  const { plan } = resolveSource(text);
  const error = plan.diagnostics.find((d) => d.severity === "error");
  if (error) {
    const at = error.location;
    const where = at?.line
      ? "Line " + at.line + ", column " + at.column + ". "
      : "";
    throw Error(where + error.message);
  }
  sessionStorage.setItem("plandl-viewer-file", text);
  navigate("local");
}
$("#file").onchange = async (e) => {
  try {
    const file = e.target.files[0];
    if (file) openLocal(await file.text());
  } catch (error) {
    $("#message").textContent = error.message;
  } finally {
    e.target.value = "";
  }
};
const form = paste.querySelector("form");
paste.onkeydown = (event) => event.stopPropagation();
$("#cancel-paste").onclick = () => paste.close();
code.oninput = () => {
  code.removeAttribute("aria-invalid");
  issue.textContent = "";
};
code.onkeydown = (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    form.requestSubmit();
  }
};
form.onsubmit = (event) => {
  event.preventDefault();
  try {
    if (!code.value.trim()) throw Error("Paste a PlanDL plan to open it.");
    openLocal(code.value);
  } catch (error) {
    issue.textContent = error.message;
    code.setAttribute("aria-invalid", "true");
    code.focus();
  }
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let style = Object.hasOwn(designs, query.get("style"))
    ? query.get("style")
    : "Modern",
  viewer,
  moving = false,
  previousSheet;

const switches = new Map();
const orientation = presentation({
  sourceFor: (state, house) =>
    custom || example || demo
      ? orientedSource(source, state, null, house)
      : gallerySource(state, onPlot),
  reduced,
  busy: () => moving || plot.disabled,
  start() {
    moving = true;
    previousSheet = undefined;
    $("#message").textContent = "";
    if (demos.current) demos.close(false);
    for (const node of [root, $("header"), $("footer")]) node.inert = true;
  },
  finish() {
    for (const node of [root, $("header"), $("footer")]) node.inert = false;
    moving = false;
    if (comparison?.isWalking)
      comparison.active.canvas.focus({ preventScroll: true });
    else $(".plandl-more summary")?.focus({ preventScroll: true });
    sync();
  },
  fail(error) {
    $("#message").textContent = error.message;
    console.error(error);
  },
});
class Basic extends PlanViewer3D {
  show(model, options, resetCamera) {
    const house = mainHouse(model.resolvedPlan);
    this.sitePrefix = house ? house.name + "/" : undefined;
    super.show(basicFireplaces(model), options, resetCamera);
  }
}
class Demo extends Studio {
  constructor(host, preparing = false) {
    super(host);
    if (!preparing) viewer = this;
    this.gallery = !demo && !custom && !example;
    this.weather.mode = climate.weather;
    this.demoGarden = demo;
    this.switches = switches;
    this.setStyle(style);
  }
}
let comparison, prepared;
class Preview extends Comparison {
  constructor(host) {
    super(host, original ? Basic : Demo, original ? undefined : prepared);
    if (original) prepared?.view.dispose();
    else viewer = this.active;
    prepared = undefined;
    onDrawing(undefined);
    comparison = this;
  }
}
// Prepare only the selected home, after painting its usable floor plan.
// Keep the detached WebGL canvas and its compiled shaders for first use.
onDrawing((plan) => {
  if (comparison || original || moving || demos?.current || document.hidden)
    return;
  try {
    const scene = buildScene(plan);
    if (prepared?.scene === scene) return;
    const layer = prepared?.layer ?? document.createElement("div");
    const view = prepared?.view ?? new Demo(layer, true);
    prepared = { layer, view, scene };
    view.show(scene, { roof: true });
    tourPlan(view);
  } catch (error) {
    prepared?.view.dispose();
    prepared = undefined;
    console.warn("3D preparation failed. Will retry when opened.", error);
  }
});
if (!original) {
  try {
    startPlanner();
  } catch {
    // A failed speculative start can be retried by the tour itself.
  }
}
const handle = mountViewer(root, {
  presentation: orientation,
  source,
  fullscreen: false,
  placed: example === "site-three-houses" ? placed : undefined,
  three: async () => ({ PlanViewer3D: Preview }),
});
// Astra's header, footer, dialogs and scene share the viewport. The stock
// toggle normally enlarges only the drawing inside an article.
const fullscreen = new FullscreenToggle(document.documentElement, () => {
  if (viewer?.isWalking) viewer.canvas.focus({ preventScroll: true });
});
$(".plandl-tools").append(fullscreen.button());
const stage = $(".plandl-stage");
const climate = conditions($(".plandl-sun-panel").astraClock);
// Footer rows change with the tour, the selected layer and the viewport.
// Keep the floating tools clear even when a phone wraps the style choices.
const footer = $("footer");
const toolbar = $(".plandl-view-caption");
const modelBox = $(".plandl-3d");
const frameView = mobileFraming();
const mobile = matchMedia("(max-width: 960px)");
function fitControls() {
  const box = footer.getBoundingClientRect();
  const bar = toolbar.getBoundingClientRect();
  const space = box.width && box.left < 186 ? innerHeight - box.top + 10 : 18;
  root.style.setProperty("--tool-inset", Math.ceil(space) + "px");
  root.style.setProperty("--bar-edge", Math.ceil(bar.bottom) + 10 + "px");
  const view =
    stage.dataset.stageMode === "3d" ? comparison?.active : undefined;
  // Exploded view fits the separated storeys to its own controls.
  const frame =
    view && mobile.matches && !view.exploded
      ? mobileFrame(
          view.canvas.getBoundingClientRect(),
          bar,
          box,
          !modelBox.hasAttribute("data-walking") &&
            document.body.dataset.demo !== "home",
        )
      : undefined;
  frameView(view, frame, !moving && !reduced.matches);
}
const layoutObserver = new ResizeObserver(fitControls);
layoutObserver.observe(footer);
layoutObserver.observe(toolbar);
layoutObserver.observe(root);
layoutObserver.observe(modelBox);
new MutationObserver(fitControls).observe(modelBox, {
  attributeFilter: ["data-walking"],
});
// The viewer locks both inputs when the compiled plot supplies north,
// including 0°. Follow that control so imported plans behave like gallery plots.
const compass = $(".plandl-north");
const bearing = $(".plandl-sun-north-row input[type=range]");
const northNote = document.createElement("span");
northNote.className = "plot-north";
compass.append(northNote);
const northHelp = document.createElement("p");
northHelp.className = "plandl-sun-zone";
bearing.parentElement.after(northHelp);
function syncCompass() {
  const fixed = bearing.disabled;
  const hint = fixed
    ? `This plot fixes north at ${bearing.value}°.` +
      (plot.parentElement.hidden ? "" : " Turn off Plot to adjust north.")
    : "Drag the compass or use the arrow keys to set north.";
  compass.title = bearing.parentElement.title = hint;
  compass.setAttribute("aria-disabled", String(fixed));
  compass.setAttribute(
    "aria-label",
    fixed
      ? "North fixed by plot"
      : "North, degrees clockwise from the top of the drawing",
  );
  compass.tabIndex = fixed ? -1 : 0;
  northNote.hidden = northHelp.hidden = !fixed;
  northNote.textContent = `North ${bearing.value}° · Fixed by plot`;
  northHelp.textContent = hint;
}
new MutationObserver(syncCompass).observe(bearing, {
  attributes: true,
  attributeFilter: ["disabled"],
});
syncCompass();
const swatches = [
  "#3c4649, #bc8050, #ede4d1",
  "#133b36, #d3ad62, #eee0c0",
  "#ad5836, #f2deb8, #406146",
];
function selectStyle(name) {
  for (const b of $(".styles").children)
    b.setAttribute("aria-pressed", String(b.dataset.style === name));
}
function choose(name) {
  style = name;
  selectStyle(name);
  // Assembly temporarily owns the mesh groups. Update finishes now,
  // then rebuild style-dependent shapes after the groups are restored.
  if (viewer?.assembly) {
    viewer.library.style(name);
    viewer.render();
  } else viewer?.setStyle(name);
}
for (const [i, [name, design]] of Object.entries(designs).entries()) {
  const button = document.createElement("button");
  button.dataset.style = name;
  button.innerHTML =
    "<i></i><span>" + name + "<small>" + design.label + "</small></span>";
  button.querySelector("i").style.background =
    "linear-gradient(122deg," +
    swatches[i]
      .split(", ")
      .map((c, j) => c + " " + j * 33.33 + "% " + (j + 1) * 33.34 + "%")
      .join(",") +
    ")";
  button.onclick = async () => {
    if (button.getAttribute("aria-pressed") === "true") return;
    selectStyle(name);
    button.setAttribute("aria-busy", "true");
    try {
      await afterPaint();
      if (button.getAttribute("aria-pressed") === "true") choose(name);
    } finally {
      button.removeAttribute("aria-busy");
    }
  };
  $(".styles").append(button);
}
choose(style);

function shot(look) {
  return viewer.restAt(() => overviewShot(viewer, look));
}
let demos;
function sync() {
  const plan = stage.dataset.stageMode === "2d";
  $(".styles").hidden = plan;
  const sun = $(".plandl-sun-toggle");
  const weather = !plan && !original;
  const label = weather ? "Time & Weather" : "Sun study";
  sun.querySelector("span").textContent = label;
  sun.setAttribute("aria-label", label);
  sun.title = weather
    ? "Set time, date, location and weather"
    : "See sunlight at a chosen date, time and location";
  const back = ["home", "weather", "miniature"].includes(demos?.current);
  $("#build").toggleAttribute("data-back", back);
  $("#build").innerHTML = back
    ? "<span>←</span> Back"
    : plan
      ? "3D Build <span>↗</span>"
      : "<span>↙</span> Floor plan";
  fitControls();
}
function sheet() {
  const drawing = $(".plandl-drawing"),
    copy = drawing.cloneNode(true);
  copy.removeAttribute("style");
  copy.classList.add("sheet-copy");
  copy.setAttribute("aria-hidden", "true");
  return { layout: sheetLayout(stage), copy };
}
function afterPaint() {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
}
async function switchView(look, fold = false, trigger) {
  if (moving) return;
  const backwards = look === "plan",
    state = handle.state();
  if ((state.mode === "2d") === backwards) return;
  viewer?.roofTransition?.dispose();
  const animated = !reduced.matches;
  moving = true;
  trigger?.setAttribute("aria-busy", "true");
  document.body.classList.add("moving");
  $("#message").textContent = "";
  const controls = $(".plandl-controls");
  $("#build").disabled = true;
  $("header").inert = true;
  controls.inert = true;
  let overlay;
  try {
    // Give the pressed state a frame before compiling or drawing the sheet.
    if (trigger && !fold) await afterPaint();
    if (backwards && comparison?.isWalking) {
      const v = comparison.active;
      const showPlan = () => handle.apply({ mode: "2d", sun: state.sun });
      if (!animated) return await showPlan();
      // Placement on a drawing and plot changes can bypass the cached
      // assembly sheet. Always dissolve into the current drawing.
      return await leaveWalk(v, state.walk?.storey, () =>
        fadeFrame(stage, v.canvas, showPlan),
      );
    }
    if (!backwards) previousSheet = sheet();
    const anim =
      animated &&
      previousSheet?.layout.span &&
      (!backwards || previousSheet.storey === state.storey);
    if (!backwards) previousSheet.storey = state.storey;
    if (anim || (animated && !backwards)) {
      overlay = previousSheet.copy.cloneNode(true);
      overlay.style.opacity = backwards ? 0 : 1;
      stage.append(overlay);
    }
    if (!backwards) {
      await handle.apply({
        mode: "3d",
        look,

        sun: state.sun,
      });
      if (!viewer) throw Error("This browser could not start WebGL.");
      if (fold) tourPlan(viewer);
      if (!state.walk) viewer.fly(shot(look), 0);
      viewer.wheelZooms = true;
      await afterPaint();
    }
    // The first visible animation frame takes over from the busy indicator.
    if (fold) trigger?.removeAttribute("aria-busy");
    if (anim && viewer)
      await (fold ? unfold : assemble)(
        viewer,
        registerSheet(previousSheet.layout, viewer.camera),
        overlay,
        backwards,
        demos?.current === "build",
      );
    else if (animated && previousSheet) {
      overlay ??= previousSheet.copy.cloneNode(true);
      stage.append(overlay);
      const frames = [
        { opacity: 1, transform: "scale(1)" },
        { opacity: 0, transform: "scale(1.09)" },
      ];
      await overlay.animate(backwards ? frames.reverse() : frames, {
        duration: 650,
        easing: "ease-in-out",
        fill: "both",
      }).finished;
    }
    if (backwards) {
      await handle.apply({ mode: "2d", sun: state.sun });
      if (animated && !previousSheet)
        await $(".plandl-drawing").animate(
          [
            { opacity: 0, transform: "scale(1.08)" },
            { opacity: 1, transform: "scale(1)" },
          ],
          { duration: 550, easing: "ease-out" },
        ).finished;
    }
  } catch (error) {
    console.error(error);
    $("#message").textContent = error.message;
  } finally {
    overlay?.remove();
    trigger?.removeAttribute("aria-busy");
    $("#build").disabled = false;
    if (viewer && viewer.styleName !== style) viewer.setStyle(style);
    $("header").inert = false;
    controls.inert = false;
    moving = false;
    document.body.classList.remove("moving");
    sync();
  }
}
const compare = $("#original");
function selectRenderer(basic) {
  for (const [i, button] of [...compare.children].entries())
    button.setAttribute("aria-pressed", basic === (i === 0));
}
function syncRenderer() {
  document.body.classList.toggle("basic", original);
  $("#demo-menu").hidden = original;
  selectRenderer(original);
  sync();
}
syncRenderer();
compare.onclick = async (event) => {
  if (moving || !event.target.matches('button[aria-pressed="false"]')) return;
  moving = true;
  selectRenderer(!original);
  compare.setAttribute("aria-busy", "true");
  const locked = [root, $("header"), $("footer")];
  for (const node of locked) node.inert = true;
  try {
    $("#message").textContent = "";
    await afterPaint();
    demos.close(false);
    await comparison?.switchTo(original ? Demo : Basic, !reduced.matches);
    original = !original;
    const url = new URL(location.href);
    if (original) url.searchParams.set("original", "1");
    else url.searchParams.delete("original");
    url.searchParams.set("style", style);
    url.searchParams.delete("demo");
    if (handle.state().mode === "3d") url.searchParams.set("view", "outside");
    else url.searchParams.delete("view");
    history.replaceState(history.state, "", url);
  } catch (error) {
    console.error(error);
    $("#message").textContent = error.message;
  } finally {
    for (const node of locked) node.inert = false;
    moving = false;
    compare.removeAttribute("aria-busy");
    syncRenderer();
    // Unlock the stage before returning keyboard control to a walking viewer.
    const focus = comparison?.isWalking
      ? comparison.active.canvas
      : event.target;
    focus.focus({ preventScroll: true });
  }
};
const reviewShot = reviewState(review);
if (reviewShot) {
  if (review === "glazing" || review === "supper") {
    const clock = $(".plandl-sun-panel").astraClock;
    clock.selected = { dayOfYear: 258, minutes: 1255 };
    clock.set(clock.selected);
  }
  if (review === "christmas" && reviewHouse) {
    // Preview Christmas evening on the real clock without opening the
    // strip over the star or saving a new date for subsequent visits.
    const clock = $(".plandl-sun-panel").astraClock;
    clock.selected = { dayOfYear: 359, minutes: 1020 };
    clock.set(clock.selected);
    if (innerWidth < innerHeight * 0.7) {
      reviewShot.camera.target.x = -1550;
      reviewShot.camera.fov = 58;
    }
  }
  if (reviewHouse && onPlot) {
    const { plan } = resolveSource(source);
    const house = plan.plans.find((p) => p.name === "House");
    const floor = buildScene(plan).solids.find(
      (s) =>
        s.kind === "slab" &&
        s.material === "floor" &&
        s.storey === 0 &&
        s.id.startsWith("House/"),
    );
    for (const p of [reviewShot.camera.position, reviewShot.camera.target]) {
      p.x += house.offset.x;
      p.y += house.offset.y;
      p.z += floor?.top ?? 0;
    }
  }
  handle.apply(reviewShot);
} else if (original && query.get("view") === "outside")
  handle.apply({ mode: "3d", look: "outside" });
wireAstra();
function wireAstra() {
  demos = showcase({
    handle,
    climate,
    resetWeather: () => {
      const astra = viewer ?? prepared?.view;
      if (astra) astra.weather.mode = "clear";
    },
    stage,
    view: () => (original ? undefined : viewer),
    shot,
    switchView,
    afterPaint,
    busy: () => moving,
    sync,
  });
  $("#build").onclick = async () => {
    if (moving) return;
    if ($("#build").hasAttribute("data-back")) return demos.close();
    if (handle.state().mode === "2d") return demos.open("build");
    demos.close(false);
    return switchView("plan", false, $("#build"));
  };
  root.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest(".plandl-mode button");
      if (!b) return;
      if (original && !(comparison?.isWalking && b.matches(".plandl-mode-2d")))
        return;
      if (moving) {
        e.stopPropagation();
        return;
      }
      demos.changeView(b);
      const plan = handle.state().mode === "2d";
      if (!plan && viewer && b.matches(".plandl-mode-3d,.plandl-mode-outside"))
        changeRoof(viewer, b.matches(".plandl-mode-outside"));
      // In 2D the native Walk control arms press-and-drag placement.
      // Only an unplaced 3D walk uses the entrance flight.
      if (
        (plan && b.matches(".plandl-mode-3d,.plandl-mode-outside")) ||
        (!plan && b.matches(".plandl-mode-2d"))
      ) {
        e.stopPropagation();
        switchView(
          !plan ? "plan" : b.matches(".plandl-mode-3d") ? "top" : "outside",
          false,
          b,
        );
      }
    },
    true,
  );
  new MutationObserver(sync).observe(stage, {
    attributes: true,
    attributeFilter: ["data-stage-mode"],
  });
  sync();
  // Plot north schedules one final 2D redraw on the next animation frame.
  // Let it finish before a deep link gives the tour ownership of the scene.
  async function launch() {
    await afterPaint();
    if (moving || demos.current) return;
    if (__GALLERY__ && query.has("check")) {
      import("./gallery-check.js").then(({ check }) =>
        check({
          catalog,
          demos,
          choose,
          view: () => viewer,
          handle,
          afterPaint,
          selected,
          onPlot,
        }),
      );
    } else {
      if (query.get("demo") === "street") switchView("outside");
      else if (query.get("demo")) demos.open(query.get("demo"));
      else if (query.get("view") === "outside") switchView("outside");
    }
  }
  if (
    !original &&
    !review &&
    (__GALLERY__ || query.has("demo") || query.has("view"))
  )
    launch();
}

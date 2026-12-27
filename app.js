import { startTour } from "./engine/tour.js";
import { reviewState, reviews } from "./review.js";
import { resolveSource } from "@plandl/core";
import examples from "./examples/index.json";
import placed from "./examples/site-three-houses.placed.json";
import { mountViewer } from "@plandl/viewer";
import { Studio } from "./engine/renderer.js";
import { designs } from "./engine/styles.js";
import { assemble, sheetLayout } from "./engine/assembly.js";
import house from "./house.json";

const $ = (selector) => document.querySelector(selector);
const root = $("#scene");
const query = new URLSearchParams(location.search);
const original = query.has("original");
const review = query.get("review");
const requested = Object.hasOwn(reviews, review)
  ? reviews[review][0]
  : query.get("example");
const example = Object.hasOwn(examples, requested) ? requested : "";
const custom = query.has("local")
  ? sessionStorage.getItem("plandl-viewer-file")
  : null;
const demo = !example && !custom;
const source =
  custom ??
  JSON.stringify(
    example ? require("./examples/" + example + ".plandl.json") : house,
  );
const picker = $("#plans");
function addOption(parent, id, label) {
  const o = new Option(label, id);
  parent.append(o);
}
addOption(picker, "", "PlanDL");
if (custom) addOption(picker, "local", "Local plan");
addOption(picker, "open", "Open plan file…");
const plotKeys = [
  "garden-plants",
  "plot-and-garden",
  "outdoor-furniture",
  "house-and-studio",
  "site-three-houses",
  "site-roofs",
  "carport",
  "garages",
  "basement-garage",
  "sauna-pool-garage",
  "veranda",
];
for (const [title, keys] of [
  ["Plots and gardens", plotKeys],
  [
    "Houses and details",
    Object.keys(examples).filter(
      (k) => !plotKeys.includes(k) && !k.startsWith("step-by-step"),
    ),
  ],
  [
    "Step by step",
    Object.keys(examples).filter((k) => k.startsWith("step-by-step")),
  ],
]) {
  const group = document.createElement("optgroup");
  group.label = title;
  picker.append(group);
  for (const key of keys)
    addOption(
      group,
      key,
      key
        .replace(/^step-by-step-/, "")
        .replaceAll("-", " ")
        .replace(/^./, (a) => a.toUpperCase()),
    );
}
picker.value = custom ? "local" : example;
picker.title = picker.selectedOptions[0].text;
function navigate(key) {
  const params = new URLSearchParams();
  if (original) params.set("original", "1");
  if (key === "local") params.set("local", "1");
  else if (key) params.set("example", key);
  params.set("style", style);
  if (handle.state().mode === "3d") params.set("view", "outside");
  location.search = params.toString();
}
picker.onchange = () => {
  if (picker.value === "open") {
    picker.value = custom ? "local" : example;
    $("#file").click();
  } else navigate(picker.value);
};
$("#file").onchange = async (e) => {
  try {
    const source = await e.target.files[0].text();
    const { plan } = resolveSource(source);
    const error = plan.diagnostics.find((d) => d.severity === "error");
    if (error) throw Error(error.message);
    sessionStorage.setItem("plandl-viewer-file", source);
    navigate("local");
  } catch (error) {
    $("#message").textContent = error.message;
  } finally {
    e.target.value = "";
  }
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let style = Object.hasOwn(designs, query.get("style"))
    ? query.get("style")
    : "Modern",
  viewer,
  moving = false,
  previousSheet;

const restore = JSON.parse(sessionStorage.getItem("plandl-switch") || "null");
sessionStorage.removeItem("plandl-switch");
const switches = new Map(restore?.lights);
let night = restore?.night ?? false;
let previousLights;
function syncLights() {
  const lamps = viewer.lamps;
  if (previousLights !== lamps) {
    previousLights = lamps;
    const box = $("#fixtures");
    box.replaceChildren();
    for (const [i, level] of viewer.model.storeys.entries()) {
      const h = document.createElement("strong");
      h.textContent = level.label || level.name;
      box.append(h);
      for (const l of lamps.filter((l) => l.storey === i)) {
        const b = (l.button = document.createElement("button"));
        b.className = "lamp";
        b.textContent = l.label;
        b.onclick = () => viewer.toggleLamp(l);
        box.append(b);
      }
    }
  }
  for (const l of lamps) l.button.setAttribute("aria-pressed", l.level >= 0.5);
  const gates = viewer.doors.filter((d) => d.solid.id.startsWith("gate@"));
  $("#gate").hidden = !gates.length;
  $("#gate").onclick = () => {
    const open = gates.some((d) => d.target === 0);
    for (const d of gates) if (Boolean(d.target) !== open) viewer.toggleDoor(d);
  };
  $("#night").setAttribute("aria-pressed", viewer.dusk >= 0.5);
  $("#rooms [data-mode=auto]").setAttribute(
    "aria-pressed",
    switches.size === 0,
  );
}
class Demo extends Studio {
  constructor(host) {
    super(host);
    viewer = this;
    this.demoGarden = demo;
    this.night = night;
    this.switches = switches;
    this.onLights = syncLights;
    this.setStyle(style);
  }
}
const handle = mountViewer(root, {
  source,
  placed: example === "site-three-houses" ? placed : undefined,
  ...(original ? {} : { three: async () => ({ PlanViewer3D: Demo }) }),
});
const stage = $(".plandl-stage");
const swatches = [
  "#3c4649, #bc8050, #ede4d1",
  "#133b36, #d3ad62, #eee0c0",
  "#ad5836, #f2deb8, #406146",
];
function choose(name) {
  style = name;
  viewer?.setStyle(name);
  for (const b of $(".styles").children)
    b.setAttribute("aria-pressed", String(b.dataset.style === name));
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
  button.onclick = () => choose(name);
  $(".styles").append(button);
}
choose(style);

function shot(look) {
  if (!demo) return undefined;
  const k = Math.max(1.13, (1.34 * stage.clientHeight) / stage.clientWidth);
  const top = look === "top";
  return {
    position: {
      x: 4650 + (top ? 7900 : 12600) * k,
      y: 6150 - (top ? 12200 : 20200) * k,
      z: (top ? 20400 : 4500) * k + 4050,
    },
    target: { x: 4650, y: 6150, z: top ? 3400 : 4000 },
    fov: 38,
  };
}
let stopTour;
function sync() {
  const plan = stage.dataset.stageMode === "2d";
  $(".styles").hidden = plan || !!stopTour;
  $("#lighting").hidden = plan;
  if (plan) closeLights();
  $("#build").innerHTML = plan
    ? "3D Build <span>↗</span>"
    : "<span>↙</span> Floor plan";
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
async function switchView(look) {
  if (moving) return;
  const backwards = look === "plan",
    state = handle.state();
  if ((state.mode === "2d") === backwards) return;
  const animated = !reduced.matches;
  if (backwards && viewer?.isWalking) viewer.stopWalk("top");
  moving = true;
  document.body.classList.add("moving");
  $("#message").textContent = "";
  const controls = $(".plandl-controls");
  $("footer").inert = true;
  $("header").inert = true;
  controls.inert = true;
  let overlay;
  try {
    if (!backwards) previousSheet = sheet();
    const anim =
      animated &&
      demo &&
      !state.walk &&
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
        camera: shot(look),
        sun: state.sun,
      });
      if (!viewer) throw Error("This browser could not start WebGL.");
      viewer.wheelZooms = true;
      await afterPaint();
    }
    if (anim && viewer)
      await assemble(viewer, previousSheet.layout, overlay, backwards);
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
    $("footer").inert = false;
    $("header").inert = false;
    controls.inert = false;
    moving = false;
    document.body.classList.remove("moving");
    sync();
  }
}
function closeLights() {
  $("#rooms").hidden = true;
  $("#lights").setAttribute("aria-expanded", "false");
}
const compare = $("#original");
compare.textContent = original ? "⇄ Studio" : "⇄ Standard";
compare.onclick = () => {
  const url = new URL(location.href);
  if (original) url.searchParams.delete("original");
  else url.searchParams.set("original", "1");
  url.searchParams.set("style", style);
  sessionStorage.setItem(
    "plandl-switch",
    JSON.stringify({ view: handle.state(), lights: [...switches], night }),
  );
  location.replace(url);
};
if (restore) handle.apply(restore.view);
else if (reviewState(review)) handle.apply(reviewState(review));
if (original) {
  $("footer").remove();
  $("#replay").remove();
  $("#lighting").remove();
  if (!restore && !review && query.get("view") === "outside")
    handle.apply({ mode: "3d", look: "outside" });
} else {
  $("#lights").onclick = () => {
    $("#rooms").hidden = !$("#rooms").hidden;
    $("#lights").setAttribute("aria-expanded", !$("#rooms").hidden);
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLights();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#lighting")) closeLights();
  });
  $("#night").onclick = async () => {
    night = viewer.dusk < 0.5;
    viewer.night = night;
    if (handle.state().sun) await handle.apply({ sun: undefined });
    viewer.set(viewer.options);
  };
  for (const b of document.querySelectorAll("#rooms [data-mode]")) {
    b.onclick = () => {
      switches.clear();
      if (b.dataset.mode !== "auto")
        for (const l of viewer.lamps)
          switches.set(l.key, b.dataset.mode === "on");
      viewer.set(viewer.options);
    };
  }
  $("#build").onclick = async () => {
    if (moving) return;
    if (handle.state().mode !== "2d") return switchView("plan");
    await switchView("outside");
    if (
      !viewer?.model ||
      handle.state().mode !== "3d" ||
      $("#message").textContent
    )
      return;
    document.body.classList.add("touring");
    stopTour = startTour(viewer, $("#tour"), (message) => {
      stopTour = undefined;
      document.body.classList.remove("touring");
      $("#message").textContent = message;
      sync();
    });
    sync();
  };
  function takeControl(e) {
    if (!stopTour || e.target.closest("#tour")) return;
    if (
      e.type === "keydown" &&
      !/^(Escape|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|[wasdWASD])$/.test(
        e.key,
      )
    )
      return;
    stopTour();
  }
  for (const event of ["pointerdown", "wheel", "keydown", "click"])
    document.addEventListener(event, takeControl, true);
  $("#replay").onclick = async () => {
    if (moving) return;
    if (handle.state().mode === "3d") {
      await handle.apply({ mode: "2d", storey: "" });
      await afterPaint();
    }
    await switchView("outside");
  };
  root.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest(".plandl-mode button");
      if (!b) return;
      const plan = handle.state().mode === "2d";
      // In 2D the native Walk control arms press-and-drag placement.
      // Only an unplaced 3D walk uses the entrance flight.
      if (
        (plan && b.matches(".plandl-mode-3d,.plandl-mode-outside")) ||
        (!plan && b.matches(".plandl-mode-2d"))
      ) {
        e.stopPropagation();
        switchView(
          !plan ? "plan" : b.matches(".plandl-mode-3d") ? "top" : "outside",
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
  if (!restore && !review && query.get("view") === "outside")
    switchView("outside");
}

import { resolveSource } from "@plandl/core";
import { mountViewer } from "@plandl/viewer";
import { Studio } from "./engine/renderer.js";
import { designs } from "./engine/styles.js";
import { assemble, sheetLayout } from "./engine/assembly.js";
import house from "./house.json";

const $ = (selector) => document.querySelector(selector);
const root = $("#scene"),
  original = location.search === "?original";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let style = "Modern",
  viewer,
  moving = false,
  previousSheet;

const switches = new Map();
let night = false;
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
    this.demoGarden = true;
    this.plan = resolveSource(JSON.stringify(house)).plan;
    this.night = night;
    this.switches = switches;
    this.onLights = syncLights;
    this.setStyle(style);
  }
}
const handle = mountViewer(root, {
  source: JSON.stringify(house),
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
function sync() {
  const plan = stage.dataset.stageMode === "2d";
  $("#lighting").hidden = plan;
  if (plan) closeLights();
  $("#build").innerHTML = plan
    ? "Build in 3D <span>↗</span>"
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
  const animated = !reduced.matches && !state.walk;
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
      previousSheet?.layout.span &&
      (!backwards || previousSheet.storey === state.storey);
    if (!backwards) previousSheet.storey = state.storey;
    if (anim) {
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
    if (backwards) await handle.apply({ mode: "2d", sun: state.sun });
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
if (original) {
  $("footer").remove();
  $(".tools").remove();
  handle.apply(JSON.parse(decodeURIComponent(location.hash.slice(1) || "{}")));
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
  $("#original").onclick = () => {
    const state = handle.state();
    if (state.mode === "2d")
      Object.assign(state, {
        mode: "3d",
        look: "outside",
        camera: shot("outside"),
      });
    window.open(
      "/?original#" + encodeURIComponent(JSON.stringify(state)),
      "_blank",
      "noopener",
    );
  };
  $("#build").onclick = () =>
    switchView(handle.state().mode === "2d" ? "outside" : "plan");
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
}

import { resolveSource } from "@plandl/core";
import { buildScene } from "@plandl/3d";
import { PlanViewer3D } from "@plandl/3d/viewer";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { landscape } from "./landscape.js";
import house from "./house.json";

const $ = (s) => document.querySelector(s);
const status = (message) => ($("#status").textContent = message);
const log = (message) => {
  const line = document.createElement("div");
  line.textContent = new Date().toLocaleTimeString() + "  " + message;
  $("#log").prepend(line);
};
const notify = (message) => {
  $("#notice").hidden = !message;
  $("#notice").textContent = message;
};
function compile(code) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("/worker.js");
    const timer = setTimeout(() => finish({ error: "Worker timed out" }), 3500);
    function finish({ error, ops }) {
      clearTimeout(timer);
      worker.terminate();
      error ? reject(Error(error)) : resolve(ops);
    }
    worker.onerror = (e) => finish({ error: e.message || "Worker failed" });
    worker.onmessage = (e) => finish(e.data);
    worker.postMessage(code);
  });
}
function paint([base, ...ops]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = base[1];
  ctx.fillRect(0, 0, 512, 512);
  for (const [name, x, y, a, b, c, d] of ops) {
    if (name === "rect") {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, a, b);
    }
    if (name === "dot") {
      ctx.beginPath();
      ctx.arc(x, y, a, 0, 2 * Math.PI);
      ctx.fillStyle = b;
      ctx.fill();
    }
    if (name === "line") {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(a, b);
      ctx.lineWidth = c;
      ctx.strokeStyle = d;
      ctx.stroke();
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / base[2]);
  map.anisotropy = 8;
  return { map, roughness: base[3] };
}
const viewer = new PlanViewer3D($("#scene"));
viewer.show(
  buildScene(resolveSource(JSON.stringify(house)).plan),
  { roof: true, sun: { azimuth: 145, altitude: 32, north: 0 } },
  true,
);
function home() {
  const k = Math.max(1, (1.29 * $("#scene").clientHeight) / innerWidth);
  viewer.setModelView({
    camera: {
      position: {
        x: 4650 + 12600 * k,
        y: 5400 - 20200 * k,
        z: 4500 + 4300 * k,
      },
      target: { x: 4650, y: 5400, z: 4400 },
      fov: 38,
    },
  });
}
home();
const style = landscape(viewer);
let enhanced = true;
style(true);
$("#compare").onclick = () => {
  enhanced = !enhanced;
  style(enhanced);
  render(current());
  $("#compare").textContent = enhanced ? "Original" : "Skin Lab";
};
$("#home").onclick = home;
const targets = {
  Walls: ["outer-wall"],
  Roof: ["roof-tile", "roof"],
  Frames: ["frame"],
};
const original = new Map();
for (const key of Object.values(targets).flat()) {
  const { map, roughness, color } = viewer.materials.get(key);
  original.set(key, { map, roughness, color: color.clone() });
}
let history = [{}],
  index = 0,
  surface = "Walls",
  busy = false;
const current = () => history[index];
function buttons() {
  $("#undo").disabled = busy || index === 0;
  $("#redo").disabled = busy || index === history.length - 1;
  for (const b of document.querySelectorAll("footer button, input"))
    b.disabled = busy;
  $("#status").classList.toggle("busy", busy);
}
function render(snapshot) {
  for (const [name, keys] of Object.entries(targets)) {
    for (const key of keys) {
      const mat = viewer.materials.get(key),
        skin = snapshot[name] ?? original.get(key);
      mat.map = skin.map;
      mat.bumpMap = enhanced && name !== "Frames" ? skin.map : null;
      mat.bumpScale = 0.012;
      mat.color.set(
        enhanced && skin.color
          ? { Roof: 0x574b49, Frames: 0x303537, Walls: 0xffebcb }[name]
          : (skin.color ?? 0xffffff),
      );
      mat.roughness = skin.roughness;
      mat.needsUpdate = true;
    }
  }
  viewer.render();
}
function preview(snapshot) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(Error("Frame timeout")), 5000);
    function finish(error) {
      clearTimeout(timeout);
      viewer.onRender = undefined;
      window.removeEventListener("error", fail);
      if (error) {
        render(current());
        reject(error);
      } else resolve();
    }
    function fail(e) {
      finish(Error(e.message));
    }
    window.addEventListener("error", fail);
    viewer.onRender = () => finish();
    try {
      render(snapshot);
    } catch (e) {
      finish(e);
    }
  });
}
function move(delta) {
  index += delta;
  render(current());
  buttons();
  notify("");
  status("Version " + index);
  log("Restored version " + index);
}
$("#undo").onclick = () => move(-1);
$("#redo").onclick = () => move(1);
function commit(next) {
  const old = history;
  history = [...history.slice(0, index + 1), next].slice(-16);
  index = history.length - 1;
  const keep = new Set(history.flatMap(Object.values));
  for (const skin of new Set(old.flatMap(Object.values)))
    if (!keep.has(skin)) skin.map.dispose();
}
async function ask(data) {
  const r = await fetch("/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const text = await r.text();
  if (!r.ok) throw Error(text);
  return text;
}
let lastCode = "";
async function run(test = false) {
  if (busy) return;
  const request = test
    ? "Fix the incorrect drawing function name to make a dark teal material with fine gold vertical stripes."
    : $("#prompt").value.trim();
  if (!request) return;
  lastCode = "";
  busy = true;
  buttons();
  notify("");
  log(surface + " · " + request);
  const data = { request, surface, previous: current()[surface]?.code ?? "" };
  try {
    status("Astra is writing JavaScript…");
    let code = test
      ? 'base("#105a57",1,0.55); for(let i=0;i<512;i+=32) stripe(i,0,3,512,"#edc079");'
      : await ask(data);
    for (let attempt = 0; attempt <= 2; attempt++) {
      lastCode = code;
      $("pre").textContent = code;
      let skin;
      try {
        const ops = await compile(code);
        skin = { ...paint(ops), code, request };
        const next = { ...current(), [surface]: skin };
        await preview(next);
        commit(next);
        log("Applied " + surface + " · " + ops.length + " drawing commands");
        status(attempt ? "Repaired & applied" : "Applied · " + surface);
        notify("");
        if (!test) $("#prompt").value = "";
        return;
      } catch (e) {
        skin?.map.dispose();
        log("Rolled back · " + e.message);
        if (attempt === 2) throw e;
        notify("Previous finish kept · " + e.message.slice(0, 100));
        status("Astra repairing · " + (attempt + 1) + "/2");
        code = await ask({
          ...data,
          failed: code.slice(0, 16000),
          error: e.message.slice(0, 500),
        });
      }
    }
  } catch (e) {
    status("Previous finish kept");
    notify(e.message);
    log(e.message);
  } finally {
    busy = false;
    buttons();
  }
}
$("form").onsubmit = (e) => {
  e.preventDefault();
  run();
};
$("#fault").onclick = () => run(true);
$("#inspect").onclick = () => {
  $("pre").textContent = busy
    ? lastCode || "Generating…"
    : (current()[surface]?.code ?? "Original PlanDL material · " + surface);
  $("dialog").showModal();
};
$("#close").onclick = () => $("dialog").close();
const choices = {
  Walls: [
    [
      "Red brick",
      "#ab5035",
      "Weathered red brick in running bond with ivory mortar",
    ],
    [
      "Cedar",
      "#b78a54",
      "Golden cedar cladding with vertical grooves and wood grain",
    ],
    [
      "Azulejos",
      "#2966b0",
      "Portuguese cobalt blue and white floral ceramic tiles",
    ],
  ],
  Roof: [
    ["Slate", "#515966", "Overlapping charcoal slate shingles"],
    ["Copper", "#479481", "Patinated copper standing seam"],
    ["Clay", "#cf744b", "Terracotta barrel tiles"],
  ],
  Frames: [
    ["Forest", "#194635", "Deep forest green enamel"],
    ["Oak", "#bc935a", "Light oak grain"],
    ["Ink", "#262734", "Satin black steel"],
  ],
};
function select(button) {
  $(".active").classList.remove("active");
  button.classList.add("active");
  surface = button.textContent;
  $("#prompt").placeholder =
    "Describe a finish for the " + surface.toLowerCase() + "…";
  $("#ideas").replaceChildren($("#ideas small"));
  for (const [label, color, description] of choices[surface]) {
    const chip = document.createElement("button"),
      dot = document.createElement("i");
    dot.style.background = color;
    chip.append(dot, label);
    chip.onclick = () => {
      $("#prompt").value = description;
      run();
    };
    $("#ideas").append(chip);
  }
  status("Astra 6.3 · Codex CLI");
}
for (const b of $("#targets").children) b.onclick = () => select(b);
render(current());
select($(".active"));
log("House ready · original materials");

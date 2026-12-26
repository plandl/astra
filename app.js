import { mountViewer } from "@plandl/viewer";
import { Studio } from "./engine/renderer.js";
import { surfaces } from "./engine/skins.js";
import { interpret, voice } from "./voice.js";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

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
let viewer;
const baseline = location.search === "?original";
class Demo extends Studio {
  constructor(host) {
    super(host);
    viewer = this;
    this.demoGarden = true;
    this.setSkins(current());
  }
}
function home() {
  const k = Math.max(1.15, (1.32 * innerHeight) / innerWidth);
  return handle.apply({
    mode: "3d",
    look: "outside",
    camera: {
      position: {
        x: 4650 + 12600 * k,
        y: 5400 - 20200 * k,
        z: 4500 + 4300 * k,
      },
      target: { x: 4650, y: 5400, z: 4000 },
      fov: 38,
    },
  });
}
$("#home").onclick = home;
function views(open) {
  document.body.classList.toggle("views", open);
  $("#views").setAttribute("aria-expanded", String(open));
  if (open) tools(false);
}
$("#views").onclick = () => views(!document.body.classList.contains("views"));
function tools(open) {
  if (open) views(false);
  $("#tools").hidden = !open;
  $("#more").setAttribute("aria-expanded", String(open));
}
$("#more").onclick = () => tools($("#tools").hidden);
$("#scene").addEventListener("pointerdown", () => tools(false));
$("#compare").onclick = () => {
  const state = handle.state();
  if (baseline) location.href = "/";
  else
    window.open(
      "/?original#" + encodeURIComponent(JSON.stringify(state)),
      "_blank",
      "noopener",
    );
};
let history = [{}],
  index = 0,
  surface = "Walls",
  busy = false;
const current = () => history[index];
function buttons() {
  $("#undo").disabled = busy || index === 0;
  $("#redo").disabled = busy || index === history.length - 1;
  for (const b of document.querySelectorAll(
    "footer button, footer input, footer select, #ideas button,#fault,#reset,#load",
  ))
    b.disabled = busy;
  $("#status").classList.toggle("busy", busy);
}
function render(snapshot) {
  viewer?.setSkins(snapshot);
}
function preview(snapshot) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(Error("Frame timeout")), 5000);
    function finish(error) {
      clearTimeout(timeout);
      viewer.afterFrame = undefined;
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
    viewer.afterFrame = () => finish();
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
  tools(false);
  if (handle.state().mode === "2d") await home();
  if (!viewer) return notify("Open the 3D view first.");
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
  command($("#prompt").value);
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

for (const name of Object.keys(surfaces))
  $("#surface").add(new Option(name, name));
function select(name) {
  surface = name;
  $("#surface").value = name;
  $("#ideas").replaceChildren();
  for (const [label, color, description] of choices[name] ?? [
    ["Oak", "#af8458", "Natural white oak"],
    ["Linen", "#dfd9c7", "Fine woven linen texture"],
    ["Forest", "#30463c", "Forest green satin paint"],
  ]) {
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
}
$("#surface").onchange = (e) => select(e.target.value);
$("#reset").onclick = () => {
  commit({});
  render({});
  buttons();
  tools(false);
  status("Original finishes restored");
};
// A skin file contains source only. Imported programs take the same isolated
// validation path as new generations, and the whole set commits in one frame.
$("#save").onclick = () => {
  const finishes = Object.fromEntries(
    Object.entries(current()).map(([name, skin]) => [name, skin.code]),
  );
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, finishes }, null, 2)], {
      type: "application/json",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "house.skin.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("#load").onclick = () => $("#file").click();
$("#file").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || busy) return;
  tools(false);
  busy = true;
  buttons();
  notify("");
  const next = {};
  try {
    if (file.size > 300000) throw Error("Skin file too large");
    const { version, finishes } = JSON.parse(await file.text());
    if (
      version !== 1 ||
      !finishes ||
      typeof finishes !== "object" ||
      Array.isArray(finishes)
    )
      throw Error("Invalid skin format");
    for (const [name, code] of Object.entries(finishes)) {
      if (!Object.hasOwn(surfaces, name) || typeof code !== "string")
        throw Error("Unknown surface or invalid code");
      next[name] = { ...paint(await compile(code)), code };
    }
    if (handle.state().mode === "2d") await home();
    await preview(next);
    commit(next);
    status("Skin loaded");
  } catch (e) {
    for (const skin of Object.values(next)) skin.map.dispose();
    notify(e.message);
  } finally {
    busy = false;
    buttons();
  }
};
const handle = mountViewer($("#scene"), {
  source: JSON.stringify(house),
  ...(baseline ? {} : { three: async () => ({ PlanViewer3D: Demo }) }),
});
const clock = (minutes) =>
  handle.apply({
    mode: "3d",
    sun: { latitude: 40, longitude: 0, dayOfYear: 263, minutes, north: 0 },
  });
function command(text) {
  if (busy) return;
  notify("");
  tools(false);
  $("#prompt").value = text;
  const result = interpret(text, surface);
  if (result.surface) {
    select(result.surface);
    run();
    return;
  }
  if (
    ["sunset", "night", "noon", "plan", "top", "walk"].includes(result.action)
  )
    views(true);
  const actions = {
    home,
    undo: () => $("#undo").click(),
    redo: () => $("#redo").click(),
    outside: () => handle.apply({ mode: "3d", look: "outside" }),
    top: () => handle.apply({ mode: "3d", look: "top" }),
    plan: () => handle.apply({ mode: "2d" }),
    walk: async () => {
      if (handle.state().mode === "2d") await home();
      viewer?.startWalk();
    },
    sunset: () => clock(1060),
    night: () => clock(1320),
    noon: () => clock(720),
    resetSun: () => handle.apply({ mode: "3d" }),
  };
  $("#prompt").value = "";
  status(text);
  actions[result.action]();
}
select("Walls");
if (baseline) {
  views(true);
  $("#compare").textContent = "Open Skin Lab";
  $("footer").style.display = "none";
  $("#more").parentNode.replaceChildren($("#compare"));
  $(".brand").textContent = "PlanDL · Original";
  handle.apply(
    JSON.parse(decodeURIComponent(location.hash.slice(1) || "%7B%7D")),
  );
} else {
  voice($("#mic"), status, command, (message) => {
    status("Tap to speak");
    notify(message);
  });
  home()
    .then(() => {
      if (viewer) viewer.wheelZooms = true;
      status("Tap to speak");
      log("Studio ready");
    })
    .catch((e) => notify(e.message));
}

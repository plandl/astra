import { Vector3 } from "three";
import { Exploded } from "./exploded.js";

// Copy synchronously while WebGL's drawing buffer is still valid. Keep
// rendering during the change so the incoming view can paint behind it.
export async function fadeFrame(stage, canvas, change) {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext("2d").drawImage(canvas, 0, 0);
  copy.className = "layer-dissolve";
  copy.setAttribute("aria-hidden", "true");
  stage.append(copy);
  try {
    if (change) await change();
    await copy.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 460,
      easing: "ease-in-out",
    }).finished;
  } finally {
    copy.remove();
  }
}

const number = (index) => String(index + 1).padStart(2, "0");

export function layerControls(stage, launch, finish) {
  const button = document.querySelector("#explode");
  const label = button.querySelector("span");
  const panel = document.querySelector("#layer-tools");
  const choice = panel.querySelector("select");
  const back = panel.querySelector("button");
  const range = panel.querySelector("input");
  const output = panel.querySelector("output");
  const annotations = document.createElement("div");
  annotations.className = "exploded-notes";
  stage.append(annotations);
  let active;
  button.onclick = () => (active ? active.toggle(true) : launch());
  choice.onchange = () =>
    active.inspect(choice.value === "" ? null : Number(choice.value));
  back.onclick = () => {
    active.inspect(null);
    choice.focus({ preventScroll: true });
  };
  range.oninput = () => active.scrub(Number(range.value) / 100);
  const tools = document.querySelector("#layer-actions");
  function placeTools() {
    const full = stage.classList.contains("plandl-stage-full");
    if (active && full) stage.append(tools);
    else if (tools.parentElement === stage)
      document.querySelector("#build").before(tools);
  }
  new MutationObserver(placeTools).observe(stage, {
    attributeFilter: ["class"],
  });
  stage.addEventListener(
    "click",
    (e) => {
      if (active && e.target.closest(".plandl-fit")) {
        e.stopPropagation();
        active.fit();
      }
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !active ||
        e.key !== "Escape" ||
        e.defaultPrevented ||
        stage.classList.contains("plandl-stage-full") ||
        document.querySelector(
          "details[open], [role=menu]:not([hidden]), #rooms:not([hidden])",
        )
      )
        return;
      if (active.focus != null) active.inspect(null);
      else active.toggle(true);
    },
    true,
  );
  const ui = {
    open(layers, diagram) {
      active = diagram;
      document.body.classList.add("exploded");
      panel.hidden = false;
      placeTools();
      choice.replaceChildren(new Option("All layers", ""));
      for (const layer of layers) {
        const { index, title, subtitle } = layer;
        const name = subtitle ? subtitle + " · " + title : title;
        choice.add(new Option(number(index) + "  " + name, index));
        const b = document.createElement("button");
        b.className = "layer-note " + (index % 2 ? "right" : "left");
        b.title = "Inspect " + name;
        b.setAttribute("aria-label", b.title);
        const n = document.createElement("b");
        n.textContent = number(index);
        const text = document.createElement("span");
        text.textContent = title;
        if (subtitle) {
          const sub = document.createElement("small");
          sub.textContent = subtitle;
          text.append(sub);
        }
        b.append(n, text);
        b.onclick = () => {
          active.inspect(index);
          choice.focus({ preventScroll: true });
        };
        annotations.append(b);
      }
    },
    state(focus, closing) {
      choice.value = focus ?? "";
      back.hidden = focus == null;
      range.parentElement.hidden = focus != null;
      label.textContent = closing ? "Closing…" : "Back";
      button.disabled = closing;
      button.title = "Reassemble and return to the previous view (Esc)";
    },
    padding(canvas) {
      if (stage.classList.contains("plandl-stage-full"))
        return { top: 56, bottom: 100 };
      const top = document
        .querySelector(".plandl-view-bar")
        .getBoundingClientRect().bottom;
      const bottom = document
        .querySelector("footer")
        .getBoundingClientRect().top;
      return { top: top + 10, bottom: canvas.clientHeight - bottom + 10 };
    },
    update(v, diagram) {
      const { camera, canvas } = v;
      const { amount, focus, layout, lifts } = diagram;
      const percent = Math.round(amount * 100);
      range.value = percent;
      range.setAttribute("aria-valuetext", percent + "%");
      output.value = percent + "%";
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      const axis = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      annotations.classList.toggle("night", v.dusk > 0.5);
      annotations.classList.toggle("focused", focus != null);
      annotations.style.opacity = Math.min(1, Math.max(0, (amount - 0.55) * 4));
      // Project a leader from each side of the model. Keep the labels upright
      // and drop them if orbiting overhead collapses their vertical clearance.
      const last = [-Infinity, -Infinity];
      for (let i = layout.layers.length - 1; i >= 0; i--) {
        const { box } = layout.layers[i];
        const b = annotations.children[i];
        const point = box.getCenter(new Vector3());
        point.z += lifts[i];
        const size = box.getSize(new Vector3());
        const half =
          (Math.abs(axis.x) * size.x + Math.abs(axis.y) * size.y) / 2;
        point
          .addScaledVector(axis, (i % 2 ? 1 : -1) * half * 0.92)
          .project(camera);
        const x = ((1 + point.x) * width) / 2;
        const y = ((1 - point.y) * height) / 2;
        const room = i % 2 ? width - x : x;
        b.hidden =
          focus != null ||
          diagram.animation?.stagger === false ||
          amount <= 0.55 ||
          y < 36 ||
          y > height - 40 ||
          room < 54 ||
          room > width ||
          y - last[i % 2] < 50 ||
          Math.abs(point.z) > 1;
        if (b.hidden) continue;
        last[i % 2] = y;
        const compact = room < 205;
        b.classList.toggle("compact", compact);
        const line = Math.min(
          Math.max(15, room - (compact ? 53 : 168)),
          width * 0.09,
          125,
        );
        b.style.setProperty("--line", line + "px");
        b.style.top = y + "px";
        b.style[i % 2 ? "left" : "right"] = width - room + line + "px";
      }
    },
    dissolve(canvas) {
      void fadeFrame(stage, canvas);
    },
    close() {
      active = null;
      finish();
      placeTools();
      annotations.replaceChildren();
      document.body.classList.remove("exploded");
      panel.hidden = true;
      button.disabled = false;
      label.textContent = "Explode";
      button.title = "Separate the layers";
    },
  };
  return (viewer) => new Exploded(viewer, ui);
}

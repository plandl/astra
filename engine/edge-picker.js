import { accessReason, scenery } from "./edge-options.js";

// Keep the drawing and the 3D viewer on the same set of actions. The native
// popover takes care of light dismissal, Escape, and the fullscreen top layer.
export function edgePicker(root, plan, canEdit, changes, change) {
  const panel = document.createElement("section");
  panel.id = "edge-picker";
  panel.popover = "auto";
  panel.setAttribute("aria-label", "Outside the fence");
  panel.innerHTML =
    '<div><strong>Outside the fence</strong><button type="button" aria-label="Close">×</button></div><div class="edge-options"></div><p></p><button class="reset" type="button">Reset this side</button>';
  document.body.append(panel);
  panel.querySelector("button").onclick = () => panel.hidePopover();
  const options = panel.querySelector(".edge-options");
  const reset = panel.querySelector(".reset");
  const note = panel.querySelector("p");
  const icons = {
    NEIGHBOUR: "M2 10 12 2l10 8 M5 8v13h14V8 M10 21v-8h4v8",
    FOREST: "M9 2 3 10h3l-4 7h14l-4-7h3Z M9 17v5 M16 5l5 8h-2l3 5h-4 M17 19v3",
    FIELD: "M2 14Q10 7 22 15 M3 20q6-6 13-8 M12 21q4-5 9-6 M13 8a3 3 0 1 1 6 0",
    CLIFF: "M1 20 10 4l6 10 3-5 4 11Z M6 11l4 2 3-3",
    BEACH: "M5 13a7 7 0 0 1 14 0 M12 2v1 M3 6l1 1 M21 6l-1 1 M2 15q2.5-2 5 0t5 0t5 0t5 0 M2 20q2.5-2 5 0t5 0t5 0t5 0",
    ROAD: "M8 3 2 21 M16 3l6 18 M12 4v3m0 4v3m0 4v3",
    FOOTPATH:
      "M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M5 12l3-4 5 1 3 4h4 M12 9l-2 6 4 2 1 5 M10 15l-2 4-5 2",
  };
  function open(index, event) {
    const p = plan();
    const edge = p?.plot?.edges.find((e) => e.index === index);
    if (!edge || !canEdit()) return;
    const choose = (type) => {
      panel.hidePopover();
      if (type !== edge.beyond) change(index, type);
    };
    options.replaceChildren();
    note.textContent = "";
    for (const [type, label] of Object.entries(scenery)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.value = type;
      button.innerHTML =
        '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
        icons[type] +
        '"/></svg>' +
        label;
      button.setAttribute("aria-pressed", String(type === edge.beyond));
      const reason = accessReason(p, edge, type);
      if (reason) {
        button.disabled = true;
        note.textContent = reason;
      }
      button.onclick = () => choose(type);
      options.append(button);
    }
    reset.hidden = !changes.has(index);
    reset.onclick = () => choose(null);
    panel.showPopover();
    const { width, height } = panel.getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - width - 8, event.clientX + 8));
    const y = Math.max(
      8,
      Math.min(innerHeight - height - 8, event.clientY + 8),
    );
    panel.style.left = x + "px";
    panel.style.top = y + "px";
    options
      .querySelector('button[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }
  // Chrome light-dismisses an auto popover on click, after pointerup.
  // Wait for that click before showing it, including for touch taps.
  let pending;
  function queue(index, event) {
    pending = { index, event };
  }
  root.addEventListener(
    "click",
    () => {
      if (pending) open(pending.index, pending.event);
      pending = null;
    },
    true,
  );
  let press;
  root.addEventListener(
    "pointerdown",
    (event) => {
      pending = null;
      const band = event.target.closest(".plandl-beyond[data-edge]");
      press =
        band && event.button === 0 && event.isPrimary
          ? { band, x: event.clientX, y: event.clientY }
          : null;
    },
    true,
  );
  root.addEventListener(
    "pointerup",
    (event) => {
      const start = press;
      press = null;
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4
      )
        queue(Number(start.band.dataset.edge), event);
    },
    true,
  );
  root.addEventListener("keydown", (event) => {
    const band = event.target.closest(".plandl-beyond[data-edge]");
    if (band && ["Enter", " "].includes(event.key)) {
      event.preventDefault();
      const rect = band.getBoundingClientRect();
      open(Number(band.dataset.edge), {
        clientX: rect.x + rect.width / 2,
        clientY: rect.y + rect.height / 2,
      });
    }
  });
  window.addEventListener("resize", () => panel.hidePopover());
  return queue;
}

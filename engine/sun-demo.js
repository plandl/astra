// Closing the native panel would stop its clock and disable solar lighting.
// Fold just its presentation on phones, keeping the same sliders and clock.
export const compactSun =
  "(max-width: 700px), (max-width: 960px) and (max-height: 500px), (max-width: 960px) and (pointer: coarse)";

export function demoSunControls({ element }) {
  const panel = element.querySelector(".plandl-sun-panel");
  const toggle = element.querySelector(".plandl-sun-toggle");
  const wasClosed = panel.hidden;
  const compact = matchMedia(compactSun);
  const events = new AbortController();
  const { signal } = events;
  if (wasClosed) toggle.click();

  function fold(collapsed) {
    element.toggleAttribute("data-sun-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed && !panel.hidden));
  }
  fold(compact.matches);
  compact.addEventListener("change", () => fold(compact.matches), { signal });
  toggle.addEventListener(
    "click",
    (event) => {
      if (!compact.matches || panel.hidden) return;
      event.stopImmediatePropagation();
      fold(!element.hasAttribute("data-sun-collapsed"));
    },
    { signal, capture: true },
  );
  return () => {
    events.abort();
    fold(false);
    if (wasClosed && !panel.hidden) toggle.click();
  };
}

// Let the native Sun strip own playback, seeking, the place and north.
// Use the stage's Sun state, since the time slider rounds to five minutes
// but playback advances the Sun continuously.
export function sunDemo(viewer, handle, finish, axis, update, cleanup, clock) {
  const find = (name) => handle.element.querySelector(".plandl-sun-" + name);
  const panel = find("panel"),
    toggle = find("toggle"),
    play = find("play");
  const date = find("date"),
    time = find("time");
  const oldAxis = date.hidden ? "time" : "date";
  const saved = [date.value, time.value];
  const events = new AbortController();
  const { signal } = events;
  function pause() {
    if (play.getAttribute("aria-pressed") === "true") play.click();
  }
  function stop() {
    if (signal.aborted) return;
    events.abort();
    delete panel.astraDay;
    pause();
    viewer.sunDemo = undefined;
    cleanup();
    if (viewer.closed) return restoreControls();
    find(oldAxis + "-pick").click();
    for (const [i, slider] of [date, time].entries()) {
      if (slider.value === saved[i]) continue;
      slider.value = saved[i];
      slider.dispatchEvent(new Event("input"));
    }
    restoreControls();
    viewer.set(viewer.options);
  }
  const restoreControls = demoSunControls(handle);
  if (clock) panel.astraDay = clock;
  // Picking the other axis first clears a previously paused run, so replay
  // starts at the beginning even when this axis was already selected.
  find((axis === "time" ? "date" : "time") + "-pick").click();
  find(axis + "-pick").click();
  viewer.sunDemo = (options) => {
    if (options.sun) update(handle.state().sun, options.season);
  };
  toggle.addEventListener(
    "click",
    () => {
      if (panel.hidden) {
        stop();
        finish();
      }
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) pause();
    },
    { signal },
  );
  viewer.motion.addEventListener(
    "change",
    () => {
      if (viewer.motion.matches) pause();
    },
    { signal },
  );
  if (viewer.motion.matches) viewer.set(viewer.options);
  else play.click();
  return stop;
}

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
  const wasClosed = panel.hidden;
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
    delete panel.astraLoop;
    pause();
    viewer.sunDemo = undefined;
    cleanup();
    if (viewer.closed) return;
    find(oldAxis + "-pick").click();
    for (const [i, slider] of [date, time].entries()) {
      if (slider.value === saved[i]) continue;
      slider.value = saved[i];
      slider.dispatchEvent(new Event("input"));
    }
    if (wasClosed && !panel.hidden) toggle.click();
    viewer.set(viewer.options);
  }
  if (wasClosed) toggle.click();
  if (clock) panel.astraDay = clock;
  panel.astraLoop = axis;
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

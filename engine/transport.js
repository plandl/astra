// Use the viewer's own render loop. A paused assembly only needs a frame
// when a control changes, and seeking always evaluates the same world pose.
export function transport(viewer, draw, backwards, frame) {
  const outside = viewer.options.roof;
  const end = outside ? 1 : 0.76;
  const duration = backwards ? 3300 : 8800;
  const panel = document.querySelector("#assembly");
  const host = panel.parentElement;
  // A native fullscreen stage only displays its own descendants.
  document.querySelector(".plandl-stage-full")?.append(panel);
  const toggle = panel.querySelector(".play");
  const seek = panel.querySelector("input");
  const label = panel.querySelector("output");
  const number = panel.querySelector(".index");
  const steps = [
    [0, "Blueprint"],
    [0.079, "Fold walls"],
    [0.287, "Furnish rooms"],
    [0.443, "Stack floors"],
    [0.687, "Set roof"],
    [0.852, "Grow garden"],
  ];
  if (!outside) steps.splice(4);
  const events = new AbortController();
  const { signal } = events;
  let last,
    done = false,
    paused = false;
  let t = frame ?? (backwards ? end : 0);
  function pause(value) {
    paused = value;
    last = undefined;
    toggle.setAttribute("aria-label", paused ? "Play" : "Pause");
    toggle.textContent = paused ? "Play" : "Pause";
    viewer.render();
  }
  function skip() {
    done = true;
    viewer.render();
  }
  panel.hidden = false;
  pause(frame !== undefined);
  toggle.focus({ preventScroll: true });
  toggle.addEventListener("click", () => pause(!paused), { signal });
  seek.addEventListener(
    "input",
    () => {
      t = (seek.valueAsNumber / 1000) * end;
      pause(true);
    },
    { signal },
  );
  panel.querySelector(".skip").addEventListener("click", skip, { signal });
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") skip();
      else if (event.code === "Space" && !event.target.closest("button")) {
        event.preventDefault();
        pause(!paused);
      }
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      last = undefined;
      if (!document.hidden) viewer.render();
    },
    { signal },
  );
  viewer.motion.addEventListener("change", skip, { signal });
  return new Promise((resolve, reject) => {
    viewer.assembly = () => {
      const now = performance.now();
      if (!paused && last !== undefined)
        t += ((backwards ? -1 : 1) * Math.min(now - last, 100)) / duration;
      last = now;
      if (viewer.motion.matches || (!paused && (backwards ? t <= 0 : t >= end)))
        done = true;
      if (done) t = backwards ? 0 : end;
      const index = steps.findLastIndex(([start]) => t >= start);
      const name = steps[index][1];
      if (label.textContent !== name) {
        label.textContent = name;
        number.textContent = "0" + (index + 1);
      }
      seek.value = Math.round((t / end) * 1000);
      seek.setAttribute(
        "aria-valuetext",
        name + " " + Math.round((t / end) * 100) + "%",
      );
      seek.style.setProperty("--progress", (t / end) * 100 + "%");
      try {
        draw(t);
      } catch (error) {
        done = true;
        reject(error);
      }
    };
    viewer.afterFrame = () => {
      if (done) resolve();
      else if (!paused && !document.hidden) viewer.render();
    };
  }).finally(() => {
    events.abort();
    panel.hidden = true;
    if (panel.parentElement !== host) host.append(panel);
  });
}

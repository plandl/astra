// Give the drawing and rising walls 750 ms more. Ease back to the original
// speed as the storeys join, before the roof folds and the flyover starts.
function buildTime(ms) {
  const x = Math.min(1, ms / 2200);
  return ms - 750 * x * (1.5 - 0.5 * x * x);
}

// Play the fold on the viewer's render loop. Both Paper to house and
// 3D Build run through to the end without taking keyboard focus.
export function transport(viewer, draw, backwards, quickBuild = false) {
  const end = viewer.options.roof ? 1 : 0.76;
  const duration = backwards ? 3300 : quickBuild ? 2650 : 8800;
  const events = new AbortController();
  const { signal } = events;
  let last,
    frame,
    elapsed = 0,
    done = false;
  let t = backwards ? end : 0;
  function skip() {
    done = true;
    viewer.render();
  }
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") skip();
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
      if (frame !== undefined) t = frame * end;
      else if (last !== undefined) {
        elapsed += Math.min(now - last, 100);
        const time = quickBuild && !backwards ? buildTime(elapsed) : elapsed;
        t = backwards ? end - time / duration : time / duration;
      }
      last = now;
      if (viewer.motion.matches || (backwards ? t <= 0 : t >= end)) done = true;
      if (done) t = backwards ? 0 : end;
      try {
        draw(t);
      } catch (error) {
        done = true;
        reject(error);
      }
    };
    // The gallery samples fixed stages directly, without hidden UI controls.
    if (typeof __GALLERY__ !== "undefined" && __GALLERY__) {
      viewer.assembly.seek = (progress) => {
        frame = progress;
        viewer.render();
      };
    }
    viewer.afterFrame = () => {
      if (done) resolve();
      else if (frame === undefined && !document.hidden) viewer.render();
    };
    viewer.render();
  }).finally(() => events.abort());
}

import { exteriorTrack } from "./cinematic.js";

// The calendar supplies the angle for Four seasons. Weather has no clock,
// so use a slower orbit with a gently changing elevation for each forecast.
// Dragging or zooming hands the camera back without stopping the weather.
export function exteriorDemo(viewer) {
  const pose = exteriorTrack(viewer.model);
  let frame,
    last,
    angle = -0.7,
    lift = 0,
    target = 0,
    manual = false;
  function stop() {
    manual = true;
    cancelAnimationFrame(frame);
    viewer.controls.removeEventListener("start", stop);
  }
  viewer.controls.addEventListener("start", stop);
  function draw() {
    if (!manual) viewer.fly(pose(angle, viewer.camera.aspect, lift), 0);
  }
  function orbit(now) {
    frame = undefined;
    if (manual || viewer.closed || viewer.motion.matches) return;
    const dt = Math.max(0, Math.min(0.12, (now - (last ?? now)) / 1000));
    last = now;
    angle += dt * 0.105;
    lift += (target - lift) * (1 - Math.exp(-dt * 1.65));
    draw();
    frame = requestAnimationFrame(orbit);
  }
  let date;
  return {
    season(day) {
      if (date === day) return;
      date = day;
      angle = viewer.motion.matches
        ? -0.68
        : -1.04 + 2 * Math.PI * ((day - 1) / 365);
      draw();
    },
    weather(mode) {
      target = { clear: 0.13, fog: -0.04, rain: 0.025, storm: 0.18 }[mode];
      if (manual || frame !== undefined) return;
      lift = target;
      draw();
      if (!viewer.motion.matches) frame = requestAnimationFrame(orbit);
    },
    stop,
  };
}

import { exteriorTrack } from "./cinematic.js";
import { seasonAt } from "@plandl/3d";

// Snow is a shortcut to Storm in midwinter. Keep the shared calendar in
// sync without changing the user's location or opening another controls row.
export function previewSnow(weather, panel) {
  const date = panel.querySelector(".plandl-sun-date");
  const south = Number(panel.querySelector(".plandl-sun-coordinate").value) < 0;
  const before = date.value;
  const day = south ? "197" : "15";
  // Use a snowy PlanDL winter even with the calendar closed or a tropical
  // location selected. Moving the date hands the season back to the user.
  const winter = seasonAt(Number(day), south ? -51 : 51);
  weather.previewSeason = () => (date.value === day ? winter : undefined);
  function setDay(value) {
    date.value = value;
    date.dispatchEvent(new Event("input"));
  }
  setDay(day);
  return () => {
    weather.previewSeason = undefined;
    if (date.value === day) setDay(before);
  };
}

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

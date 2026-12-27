import { departure } from "./departure.js";
import { sunPosition } from "@plandl/3d";
import { ease } from "./assembly.js";

// Compress the middle of the day and linger at sunrise and twilight.
const stops = [
  [0, 346],
  [7, 425],
  [14, 780],
  [21, 1120],
  [28, 1210],
  [34, 1310],
  [40, 1440],
];
const commute = [
  [0, 346],
  [4, 425],
  [5, 445],
  [17, 462],
  [22, 780],
  [25, 1120],
  [28, 1210],
  [34, 1310],
  [40, 1440],
];
export function minutesAt(t, driving = false) {
  const clock = driving ? commute : stops;

  for (let i = 1; i < clock.length; i++) {
    const [a, from] = clock[i - 1],
      [b, to] = clock[i];
    if (t <= b) return from + ((to - from) * (t - a)) / (b - a);
  }
  return 1440;
}
export function sunAt(minutes, north = 0) {
  return {
    ...sunPosition({
      latitude: 44,
      longitude: 0,
      utcOffset: 1,
      dayOfYear: 240,
      minutes,
    }),
    north,
  };
}
const hours = {
  BEDROOM: [
    [355, 383],
    [1320, 1365],
  ],
  BEDSIDE: [
    [348, 370],
    [1350, 1420],
  ],
  BATHROOM: [
    [361, 395],
    [1300, 1345],
  ],
  CIRCULATION: [
    [362, 453],
    [1185, 1370],
  ],
  KITCHEN: [
    [381, 441],
    [1169, 1270],
  ],
  LIVING: [
    [388, 436],
    [1182, 1325],
  ],
  DINING: [
    [396, 436],
    [1212, 1300],
  ],
  GARAGE: [[439, 453]],
  OFFICE: [[1150, 1210]],
  SAUNA: [[1250, 1300]],
};
export function roomLight(lamp, minutes) {
  for (const [start, end] of hours[lamp.type] ?? [])
    if (minutes >= start && minutes <= end)
      return (
        ease(minutes, start, start + 3) * (1 - ease(minutes, end - 3, end))
      );
  return 0;
}
export function startDay(viewer, panel) {
  const play = panel.querySelector(".play"),
    slider = panel.querySelector("input"),
    time = panel.querySelector("output");
  let frame,
    last,
    elapsed = 0;
  const home = {
    ...viewer.cameraPose(),
    target: viewer.controls.target.clone(),
  };
  const drive = (viewer.departure = viewer.gallery ? departure(viewer) : null);
  panel.querySelector(".depart").hidden = !drive;
  panel.querySelector(".noon").dataset.time = drive ? 22 : 14;
  function show(t) {
    elapsed = Math.min(40, t);
    const minutes = (viewer.dayMinutes = minutesAt(elapsed, !!drive));
    const wasDriving = drive?.onRoad;
    time.value = [Math.floor(minutes / 60) % 24, Math.floor(minutes % 60)]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    slider.value = elapsed;
    slider.setAttribute("aria-valuetext", time.value);
    viewer.showcase = { sun: sunAt(minutes, viewer.plan.plot?.north) };
    viewer.set(viewer.options);
    if (drive && drive.onRoad !== !!wasDriving)
      viewer.fly(drive.onRoad ? drive.camera : home, 0);
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = last = undefined;
    play.textContent = elapsed === 40 ? "Replay" : "Play";
  }
  function tick(now) {
    if (!document.hidden)
      show(elapsed + Math.min(0.15, (now - (last ?? now)) / 1000));
    last = now;
    if (elapsed >= 40 || viewer.closed || viewer.motion.matches) pause();
    else frame = requestAnimationFrame(tick);
  }
  play.onclick = () => {
    if (frame) return pause();
    if (elapsed === 40) show(0);
    play.textContent = "Pause";
    frame = requestAnimationFrame(tick);
  };
  for (const b of panel.querySelectorAll("[data-time]"))
    b.onclick = () => {
      pause();
      show(+b.dataset.time);
    };
  slider.oninput = () => {
    pause();
    show(slider.valueAsNumber);
  };
  show(0);
  if (!viewer.motion.matches) play.onclick();
  return () => {
    pause();
    if (viewer.departure?.onRoad) viewer.fly(home, 0);
    viewer.departure?.dispose();
    viewer.showcase = viewer.dayMinutes = undefined;
  };
}

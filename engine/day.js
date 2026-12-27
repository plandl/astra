import { departure } from "./departure.js";
import { sunDemo } from "./sun-demo.js";
import { dayClock } from "./day-clock.js";
import { exteriorTrack } from "./cinematic.js";
import { ease } from "./assembly.js";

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
// The car animation uses 07:25–07:42. Slide this window past a late
// sunrise, leaving the clock and the evening parking time unchanged.
export function departureTime(minutes, leave = 445) {
  if (minutes < leave) return Math.min(minutes, 444);
  if (minutes >= leave + 17) return minutes;
  return 445 + (minutes - leave);
}

function morningDrive(viewer) {
  const drive = departure(viewer);
  if (!drive) return;
  const home = {
    ...viewer.cameraPose(),
    target: viewer.controls.target.clone(),
  };
  return {
    leave: 445,
    get onRoad() {
      return drive.onRoad;
    },
    show(minutes) {
      const wasDriving = !!drive.onRoad;
      drive.show(departureTime(minutes, this.leave));
      if (drive.onRoad !== wasDriving)
        viewer.fly(drive.onRoad ? drive.camera : home, 850);
    },
    dispose() {
      if (drive.onRoad) viewer.fly(home, 0);
      drive.dispose();
    },
  };
}

export function startDay(viewer, handle, finish) {
  let clock;
  // Keep the windows large enough to read the household light sequence.
  const pose = exteriorTrack(viewer.model);
  viewer.fly(viewer.restAt(() => pose(0.45, viewer.camera.aspect, -0.06)), 0);
  if (viewer.gallery) viewer.departure = morningDrive(viewer);
  return sunDemo(
    viewer,
    handle,
    finish,
    "time",
    ({ minutes }) => {
      viewer.dayMinutes = minutes;
    },
    () => {
      viewer.departure?.dispose();
      viewer.dayMinutes = undefined;
    },
    (settings, paused, continuing) => {
      if (!paused || !clock)
        clock = dayClock(settings, !!viewer.departure, continuing);
      if (viewer.departure) viewer.departure.leave = clock.leave;
      return clock;
    },
  );
}

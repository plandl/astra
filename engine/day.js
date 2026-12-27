import { departure } from "./departure.js";
import { sunDemo } from "./sun-demo.js";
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
// The native clock covers 90 minutes per second. Stretch just the car
// sequence across the morning so the manoeuvre remains visible. Lights,
// shadows and the dashboard all follow the actual solar time.
export function departureTime(minutes) {
  if (minutes < 345 || minutes >= 600) return minutes;
  return 445 + (minutes - 345) / 15;
}

function morningDrive(viewer) {
  const drive = departure(viewer);
  if (!drive) return;
  const home = {
    ...viewer.cameraPose(),
    target: viewer.controls.target.clone(),
  };
  return {
    get onRoad() {
      return drive.onRoad;
    },
    show(minutes) {
      const wasDriving = !!drive.onRoad;
      drive.show(departureTime(minutes));
      if (drive.onRoad !== wasDriving)
        viewer.fly(drive.onRoad ? drive.camera : home, 0);
    },
    dispose() {
      if (drive.onRoad) viewer.fly(home, 0);
      drive.dispose();
    },
  };
}

export function startDay(viewer, handle, finish) {
  return sunDemo(
    viewer,
    handle,
    finish,
    "time",
    ({ minutes }) => {
      viewer.dayMinutes = minutes;
      if (viewer.gallery) viewer.departure ??= morningDrive(viewer);
    },
    () => {
      viewer.departure?.dispose();
      viewer.dayMinutes = undefined;
    },
  );
}

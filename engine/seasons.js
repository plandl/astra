import { sunDemo } from "./sun-demo.js";
import { exteriorDemo } from "./exterior-demo.js";

// Autumn particles start around day 260 and settle before winter. Use
// the same half-year shift as PlanDL in the southern hemisphere.
export function seasonFrame({ dayOfYear, latitude }, season) {
  const day = latitude < 0 ? ((dayOfYear - 1 + 182.5) % 365) + 1 : dayOfYear;
  return { season, seconds: day / 15.6 };
}

export function startSeasons(viewer, handle, finish) {
  const camera = exteriorDemo(viewer);
  return sunDemo(
    viewer,
    handle,
    finish,
    "date",
    (sun, season) => {
      viewer.showcase = seasonFrame(sun, season);
      camera.season(sun.dayOfYear);
    },
    () => {
      camera.stop();
      viewer.showcase = undefined;
    },
  );
}

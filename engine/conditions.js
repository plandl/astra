import { viewerStorage } from "../node_modules/@plandl/viewer/dist/storage.js";

const key = "plandl-astra-conditions";
export const forecasts = ["clear", "fog", "rain", "storm"];

// Only explicit choices reach storage. A demo can advance the live clock
// every frame or preview snow in January without overwriting the next visit.
export function conditions(clock, storage = viewerStorage) {
  const defaults = { ...clock.read(), weather: "clear" };
  let choice = defaults;
  try {
    const saved = JSON.parse(storage().getItem(key));
    if (
      Number.isInteger(saved?.dayOfYear) &&
      saved.dayOfYear >= 1 &&
      saved.dayOfYear <= 365 &&
      Number.isFinite(saved.minutes) &&
      saved.minutes >= 0 &&
      saved.minutes < 1440 &&
      forecasts.includes(saved.weather)
    )
      choice = saved;
  } catch {
    // Private browsing may disallow storage.
  }
  if (choice !== defaults) {
    clock.selected = choice;
    clock.set(choice);
  }
  return {
    get weather() {
      return choice.weather;
    },
    preview(value) {
      choice = value;
      clock.selected = value;
      clock.set(value);
    },
    save(patch) {
      choice = { ...choice, ...patch };
      clock.selected = choice;
      try {
        storage().setItem(key, JSON.stringify(choice));
      } catch {
        // The current page still remembers the choice.
      }
    },
    reset() {
      choice = defaults;
      clock.selected = undefined;
      clock.set(defaults);
      try {
        storage().removeItem(key);
      } catch {
        // The current page can always be reset.
      }
    },
  };
}

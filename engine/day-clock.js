import { daylight } from "@plandl/3d";

// Use the selected place's standard time. The timeline is unwrapped past
// midnight, while the Sun panel receives ordinary dates and clock minutes.
export function dayClock(settings, withCar, continuing = false) {
  const day = settings.dayOfYear;
  const tomorrow = (day % 365) + 1;
  const today = daylight(settings);
  const next = daylight({ ...settings, dayOfYear: tomorrow });
  // At polar latitudes use ordinary hours for pacing. The Sun still follows
  // the actual sky, even on a day with no horizon crossing.
  const rise = today?.sunrise || 360;
  const set = today?.sunset && today.sunset < 1440 ? today.sunset : 1080;
  const dawn = 1440 + (next?.sunrise || 360);
  const leave = Math.min(1380, Math.max(445, Math.ceil(rise + 26)));
  // The previous lap has already played the sunrise of this day.
  let minute = continuing ? settings.minutes : Math.max(0, rise - 28);
  const shots = [];
  let duration = 0;
  function until(end, seconds) {
    if (end <= minute) return;
    shots.push({ start: duration, from: minute, end, seconds });
    duration += seconds;
    minute = end;
  }
  until(rise + 16, 4);
  if (withCar) {
    until(leave, Math.min(2.5, (leave - minute) / 35));
    until(leave + 17, 10);
  }
  until(set - 45, 8);
  until(set + 50, 5);
  until(dawn - 38, 7);
  until(dawn + 10, 4);
  return {
    duration,
    leave,
    elapsed: 0,
    sample(seconds) {
      this.elapsed = Math.max(0, Math.min(duration, seconds));
      const shot =
        shots.find((s) => this.elapsed < s.start + s.seconds) ?? shots.at(-1);
      const value =
        shot.from +
        ((shot.end - shot.from) * (this.elapsed - shot.start)) / shot.seconds;
      return {
        dayOfYear: value >= 1440 ? tomorrow : day,
        minutes: value % 1440,
      };
    },
  };
}

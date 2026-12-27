import { CITIES, seasonAt, sunPosition } from "@plandl/3d";

// London is the Sun panel's temperate default. Slow the calendar during the
// brief blossom, leaf fall and first snow, then finish at winter twilight.
const place = CITIES.find((city) => city.name === "London");
const calendar = [
  // seconds, day of year, minutes (standard time)
  [0, 92, 570],
  [4, 116, 610],
  [7.5, 156, 655],
  [15, 241, 755],
  [18, 286, 795],
  [21, 315, 820],
  [22.5, 332, 830],
  [27, 347, 875],
  [30, 360, 995],
];
export const duration = calendar.at(-1)[0];

export function seasonFrame(seconds, north = 0) {
  const time = Math.max(0, Math.min(duration, seconds));
  const i = calendar.findIndex(([end], i) => i > 0 && end >= time);
  const [start, from, morning] = calendar[i - 1];
  const [end, to, afternoon] = calendar[i];
  const t = (time - start) / (end - start);
  const day = from + (to - from) * t;
  const minutes = morning + (afternoon - morning) * t;
  // A fractional day passed to sunPosition would also advance the clock.
  // Interpolate adjacent dates at the same hour to keep shadows continuous.
  const at = (dayOfYear) => sunPosition({ ...place, dayOfYear, minutes });
  const first = at(Math.floor(day));
  const next = at(Math.ceil(day));
  const blend = (key) => first[key] + (next[key] - first[key]) * (day % 1);
  return {
    seconds: time,
    day,
    minutes,
    season: seasonAt(day, place.latitude),
    sun: { north, azimuth: blend("azimuth"), altitude: blend("altitude") },
  };
}

const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const clock = (n) => String(n).padStart(2, "0");

export function startSeasons(viewer, panel, autoplay, north, finish) {
  const page = panel.ownerDocument;
  const win = page.defaultView;
  const play = panel.querySelector(".play");
  const slider = panel.querySelector("input");
  const chapters = panel.querySelectorAll("[data-time]");
  const placeLabel = panel.querySelector(".date");
  const counter = panel.querySelector(".elapsed");
  const motion = viewer.motion;
  let frame,
    start,
    elapsed = 0;

  function show(seconds) {
    const preview = seasonFrame(seconds, viewer.plan?.plot?.north ?? north);
    elapsed = preview.seconds;
    viewer.showcase = preview;
    viewer.set(viewer.options);
    const { day, minutes, season } = preview;
    const stamp = date.format(Date.UTC(2026, 0, Math.round(day)));
    const time =
      clock(Math.floor(minutes / 60)) + ":" + clock(Math.floor(minutes % 60));
    const label = stamp + " · " + time;
    if (placeLabel.textContent !== label) {
      placeLabel.textContent = label;
      slider.setAttribute("aria-valuetext", season.name + ", " + label);
      for (const b of chapters)
        b.setAttribute("aria-pressed", b.textContent === season.name);
    }
    const progress = "0:" + clock(Math.floor(elapsed)) + " / 0:30";
    if (counter.textContent !== progress) counter.textContent = progress;
    slider.value = elapsed;
  }
  function pause() {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    play.textContent = elapsed === duration ? "Replay" : "Play";
  }
  function advance(now) {
    start ??= now - elapsed * 1000;
    show((now - start) / 1000);
    if (elapsed >= duration) pause();
    else frame = win.requestAnimationFrame(advance);
  }
  function run() {
    if (motion.matches) return;
    if (elapsed >= duration) show(0);
    play.textContent = "Pause";
    start = undefined;
    frame = win.requestAnimationFrame(advance);
  }
  function seek(seconds) {
    show(seconds);
    pause();
  }
  function motionChanged() {
    play.hidden = motion.matches;
    seek(elapsed);
  }
  function visibilityChanged() {
    if (page.hidden) pause();
  }
  function stop(restoreSun = true) {
    pause();
    page.removeEventListener("visibilitychange", visibilityChanged);
    motion.removeEventListener("change", motionChanged);
    panel.hidden = true;
    viewer.showcase = undefined;
    if (!viewer.closed) viewer.set(viewer.options);
    finish(restoreSun);
  }
  page.addEventListener("visibilitychange", visibilityChanged);
  motion.addEventListener("change", motionChanged);
  panel.hidden = false;
  panel.querySelector(".close").onclick = () => stop();
  play.onclick = () => (frame === undefined ? run() : pause());
  slider.oninput = () => seek(slider.valueAsNumber);
  for (const b of chapters) b.onclick = () => seek(Number(b.dataset.time));
  motionChanged();
  if (autoplay) {
    run();
    (motion.matches ? chapters[0] : play).focus();
  }
  return stop;
}

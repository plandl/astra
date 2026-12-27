import { planApproach } from "./engine/tour-state.js";
import { startTour } from "./engine/tour.js";
import { startSeasons } from "./engine/seasons.js";
import { startDay } from "./engine/day.js";
import { exteriorDemo } from "./engine/exterior-demo.js";
import { fadeFrame, layerControls } from "./engine/layer-controls.js";
import { Box3, Vector3 } from "three";

const $ = (s) => document.querySelector(s);
const actions = {
  unfold: ["Paper to house", "Fold walls and raise the roof"],
  tour: ["Guided tour", "Fly in and visit every room"],
  exploded: ["Exploded view", "Separate and inspect layers"],
  miniature: ["Scale model", "Orbit a tabletop miniature"],
  seasons: ["Four seasons", "From blossom to first snow"],
  day: ["Day to night", "Follow the sun and room lights"],
  weather: ["Weather", ["Fog", "Rain", "Storm"]],
  home: ["At home", ["Cat", "Coffee", "TV"]],
};
const details = { cat: "Sleeping cat", coffee: "Coffee", tv: "Television" };
const forecasts = ["fog", "rain", "storm"];
const closeupNames = ["Sleeping cat", "Coffee", "Television", "Curtain"];
export function closeups(viewer) {
  const items = viewer.life?.root.children ?? [];
  return closeupNames.flatMap((name) => {
    const m = items.find((item) => item.name === name);
    if (!m) return [];
    const target = new Box3().setFromObject(m).getCenter(new Vector3());
    const a = m.userData.facing ?? m.rotation.z;
    const offset = new Vector3(0.33, -1, 0.62).applyAxisAngle(
      new Vector3(0, 0, 1),
      a,
    );
    if (name === "Curtain" || name === "Television") {
      const room = viewer.plan.rooms.find((r) => {
        const { minX, maxX, minY, maxY } = r.bounds;
        return (
          target.x * 1000 > minX - 200 &&
          target.x * 1000 < maxX + 200 &&
          target.y * 1000 > minY - 200 &&
          target.y * 1000 < maxY + 200
        );
      });
      if (room) {
        const { minX, maxX, minY, maxY } = room.bounds;
        offset
          .set(
            (minX + maxX) / 2000 - target.x,
            (minY + maxY) / 2000 - target.y,
            0.12,
          )
          .clampLength(0.5, 2);
      }
    } else if (name === "Coffee") offset.multiplyScalar(0.66);
    return [{ name, target, position: target.clone().add(offset), fov: 49 }];
  });
}

// Only one presentation owns the camera and time at once. The normal
// viewer retains its plan, manual light overrides and architectural style.
export function showcase({
  handle,
  stage,
  view,
  shot,
  switchView,
  afterPaint,
  busy,
  sync,
}) {
  const menu = $("#demo-menu"),
    grid = $("#demos"),
    panel = $("#player");
  let current,
    link,
    orbit,
    stop,
    launching = false;
  // Capture the previous view before a demo changes the camera, including
  // the selected floor or walker. Never restore it on a forced mode change.
  let beforeLayers;
  const separate = layerControls(
    stage,
    () => open("exploded"),
    () => {
      if (current !== "exploded") return;
      clear();
      const prior = beforeLayers;
      beforeLayers = undefined;
      if (prior?.demo) void open(prior.demo);
      else if (prior) void dissolve(() => handle.apply(prior));
    },
  );
  // Use the same weather setting for the Sun strip and the Weather demo.
  // Date and latitude in the viewer already drive the seasonal renderer.
  const weather = document.createElement("select");
  weather.className = "astra-weather";
  weather.setAttribute("aria-label", "Weather");
  weather.title = "Outdoor weather";
  for (const label of ["Clear", "Fog", "Rain", "Storm"])
    weather.add(new Option(label, label.toLowerCase()));
  $(".plandl-sun-panel").append(weather);
  let selectedWeather = "clear";
  weather.onchange = async () => {
    const v = view();
    if (!v?.model || busy()) return;
    selectedWeather = weather.value;
    if (current === "weather") {
      if (weather.value === "clear") close(false);
      else {
        link = weather.value;
        v.weather.mode = link;
        orbit.weather(link);
        v.set(v.options);
      }
      return;
    }
    if (["exploded", "miniature"].includes(current)) close(false);
    // An exposed floor has no roof to keep precipitation out.
    if (selectedWeather !== "clear" && !v.isWalking && !v.options.roof)
      await handle.apply({ mode: "3d", look: "outside", storey: "" });
    v.weather.mode = selectedWeather;
    v.set(v.options);
  };
  function clear() {
    current = stop = link = orbit = undefined;
    delete document.body.dataset.demo;
    document.body.classList.remove("touring");
    panel.hidden = true;
    sync();
  }
  function close(reset = true) {
    if (!current) return;
    const v = view(),
      end = stop,
      mode = current;
    clear();
    end?.();
    if (!v || v.closed || !v.model) return;
    v.miniature = false;
    weather.value = v.weather.mode = selectedWeather;
    v.stopSpin();
    if (!v.assembly) v.set(v.options);
    if (reset && ["home", "miniature", "weather", "seasons"].includes(mode))
      v.fly(shot("outside"), 0);
  }
  function showChoices(title, choices, initial) {
    panel.hidden = false;
    panel.querySelector("strong").textContent = title;
    const buttons = panel.querySelector("div");
    buttons.replaceChildren();
    for (const [label, action] of choices) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = () => {
        for (const n of buttons.children)
          n.setAttribute("aria-pressed", n === b);
        action();
      };
      buttons.append(b);
    }
    buttons.children[initial]?.click();
  }
  function tour(v, resume) {
    document.body.classList.add("touring");
    stop = startTour(
      v,
      $("#tour"),
      (message) => {
        clear();
        $("#message").textContent = message;
      },
      resume,
    );
  }
  async function dissolve(change) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
    const v = view();
    if (v?.model && !v.assembly && v.canvas.getClientRects().length) {
      v.drawScene();
      return fadeFrame(stage, v.canvas, async () => {
        await change();
        await afterPaint();
      });
    }
    const options = { duration: 210, easing: "ease-in-out", fill: "both" };
    const out = stage.animate([{ opacity: 1 }, { opacity: 0 }], options);
    try {
      await out.finished;
      await change();
    } finally {
      out.cancel();
      stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    }
  }
  async function swapPlot(source) {
    const playing = stop;
    const approach = playing?.checkpoint?.().approaching
      ? await planApproach(source)
      : undefined;
    await dissolve(async () => {
      const mode = current,
        priorLink = link;
      const resume = stop?.checkpoint?.();
      if (resume && approach && playing === stop && resume.approaching)
        resume.approach = approach;
      const v = view();
      const chosen = panel.querySelector(
        "button[aria-pressed=true]",
      )?.textContent;
      if (mode) close(false);
      if (mode && v?.isWalking) v.stopWalk("top");
      handle.setSource(source);
      if (resume) {
        current = mode;
        link = priorLink;
        document.body.dataset.demo = mode;
        v.fly(shot("outside"), 0);
        tour(v, resume);
      } else if (mode) {
        await open(priorLink ?? mode);
        if (chosen && !panel.hidden) {
          const buttons = panel.querySelectorAll("div button");
          [...buttons].find((b) => b.textContent === chosen)?.click();
        }
      } else if (handle.state().mode === "3d" && !handle.state().walk) {
        if (v) v.fly(shot(handle.state().look), 0);
        else await handle.apply({ look: handle.state().look });
      }
      sync();
    });
  }
  async function open(request) {
    const mode = forecasts.includes(request)
      ? "weather"
      : Object.hasOwn(details, request)
        ? "home"
        : request;
    if (
      busy() ||
      launching ||
      (!Object.hasOwn(actions, mode) && mode !== "build")
    )
      return;
    launching = true;
    menu.open = false;
    $("#message").textContent = "";
    const trigger =
      mode === "build" ? $("#build") : menu.querySelector("summary");
    trigger.setAttribute("aria-busy", "true");
    try {
      await afterPaint();
      const switching = !!current;
      if (mode === "exploded" && current !== mode) {
        const state = handle.state();
        beforeLayers = current
          ? { demo: link ?? current }
          : {
              mode: state.mode,
              look: state.look,
              storey: state.storey ?? "",
              camera: state.camera,
              walk: state.walk,
            };
      }
      const enter = async () => {
        close(false);
        view()?.roofTransition?.dispose();
        current = mode;
        link = request;
        document.body.dataset.demo = mode;
        if (view()?.isWalking) view().stopWalk("top");
        if (mode === "unfold" || mode === "build") {
          if (handle.state().mode === "3d") {
            await handle.apply({ mode: "2d", storey: "" });
            await afterPaint();
          }
          return;
        } else if (
          handle.state().mode !== "3d" ||
          handle.state().look !== "outside" ||
          handle.state().storey
        ) {
          await handle.apply({ mode: "3d", look: "outside", storey: "" });
        }
        const v = view();
        if (!v?.model) throw Error("Could not start the 3D viewer.");
        v.stopSpin();
        v.cancelFlight();
        v.wheelZooms = true;
        v.fly(shot("outside"), 0);
        const refresh = () => v.set(v.options);
        if (mode === "tour") tour(v);
        if (mode === "exploded") {
          const layers = separate(v);
          stop = () => layers.close();
        }
        if (mode === "day") {
          stop = startDay(v, handle, clear);
        }
        if (mode === "seasons") {
          stop = startSeasons(v, handle, clear);
        }
        if (mode === "miniature") {
          v.miniature = true;
          refresh();
          v.fly(v.restAt("home"), 0);
          showChoices(
            "Scale model",
            [
              ["Orbit", () => v.spin()],
              ["Still", () => v.stopSpin()],
            ],
            v.motion.matches ? 1 : 0,
          );
        }
        if (mode === "weather") {
          orbit = exteriorDemo(v);
          stop = orbit.stop;
          link = request === "weather" ? "rain" : request;
          weather.value = v.weather.mode = link;
          orbit.weather(link);
          refresh();
        }
        if (mode === "home") {
          const items = closeups(v);
          const item =
            request === "home"
              ? items[0]
              : items.find((p) => p.name === details[request]);
          if (!item)
            throw Error(
              request === "home"
                ? "This plan has no furnished living area."
                : details[request] + " is unavailable in this plan.",
            );
          v.fly(item, 0);
        }
      };
      if (switching) await dissolve(enter);
      else await enter();
      // The construction sequence already animates the sheet. Begin it
      // once the change to the new starting view has finished.
      if (mode === "unfold" || mode === "build") {
        await switchView("outside", true, trigger);
        if (mode === "unfold" || !view()?.model || $("#message").textContent)
          return clear();
        const v = view();
        v.stopSpin();
        v.cancelFlight();
        v.wheelZooms = true;
        tour(v);
      }
    } catch (error) {
      close();
      console.error(error);
      $("#message").textContent = error.message;
    } finally {
      trigger.removeAttribute("aria-busy");
      launching = false;
      sync();
    }
  }
  for (const [id, [title, subtitle]] of Object.entries(actions)) {
    if (Array.isArray(subtitle)) {
      const group = document.createElement("div");
      group.className = "demo-links";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", title);
      const heading = document.createElement("strong");
      heading.textContent = title;
      group.append(heading);
      for (const name of subtitle) {
        const b = document.createElement("button");
        b.textContent = name;
        b.dataset.demo = name.toLowerCase();
        b.onclick = () => open(b.dataset.demo);
        group.append(b);
      }
      grid.append(group);
      continue;
    }
    const b = document.createElement("button");
    b.dataset.demo = id;
    b.innerHTML =
      "<strong>" + title + "</strong><small>" + subtitle + "</small>";
    b.onclick = () => open(id);
    grid.append(b);
  }
  for (const b of document.querySelectorAll("#player .close"))
    b.onclick = () => close();
  function takeControl(e) {
    // Pointer drags, arrow keys and Escape belong to the north control.
    if (e.target.closest?.("#paste-plan,.plandl-north")) return;
    if (!menu.contains(e.target) && e.type === "pointerdown") menu.open = false;
    if (e.type === "keydown" && e.key === "Escape") {
      if (menu.open) menu.open = false;
      else if (!busy() && current !== "exploded") close();
      return;
    }
    if (
      !["tour", "build"].includes(current) ||
      !stop ||
      e.target.closest(
        "#tour,.styles,#demo-menu,.brand,.plandl-sun-panel,.plandl-sun-toggle",
      )
    )
      return;
    if (
      e.type === "keydown" &&
      !/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|[wasdWASD])$/.test(e.key)
    )
      return;
    close(false);
  }
  for (const event of ["pointerdown", "wheel", "keydown"])
    document.addEventListener(event, takeControl, true);
  return {
    open,
    close,
    swapPlot,
    get current() {
      return current;
    },
    get link() {
      return link ?? current;
    },
  };
}

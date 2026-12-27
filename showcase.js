import { startTour } from "./engine/tour.js";
import { startSeasons, seasonFrame } from "./engine/seasons.js";
import { startDay } from "./engine/day.js";
import { streetCamera } from "./engine/neighbourhood/street.js";
import { layerControls } from "./engine/layer-controls.js";
import { Box3, Vector3 } from "three";

const $ = (s) => document.querySelector(s);
const actions = {
  unfold: ["Paper to house", "Fold walls and raise the roof"],
  tour: ["Guided tour", "Fly in and visit every room"],
  exploded: ["Exploded view", "Separate and inspect layers"],
  miniature: ["Scale model", "Orbit a tabletop miniature"],
  seasons: ["Four seasons", "From blossom to first snow"],
  day: ["Day to night", "Follow the sun and room lights"],
  weather: ["Weather", "Mist, rain and thunderstorms"],
  street: ["On the street", "Watch the neighbourhood"],
  home: ["At home", "Discover the little details"],
};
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
    stop,
    launching = false;
  const separate = layerControls(
    stage,
    () => open("exploded"),
    () => {
      if (current === "exploded") clear();
    },
  );
  function clear() {
    current = stop = undefined;
    delete document.body.dataset.demo;
    document.body.classList.remove("touring");
    for (const p of [panel, $("#day"), $("#seasons")]) p.hidden = true;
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
    v.weather.mode = "clear";
    v.stopSpin();
    if (!v.assembly) v.set(v.options);
    if (reset && ["street", "home", "miniature"].includes(mode))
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
  function tour(v) {
    document.body.classList.add("touring");
    stop = startTour(v, $("#tour"), (message) => {
      clear();
      $("#message").textContent = message;
    });
  }
  async function open(mode) {
    if (
      busy() ||
      launching ||
      (!Object.hasOwn(actions, mode) && mode !== "build")
    )
      return;
    launching = true;
    menu.open = false;
    $("#message").textContent = "";
    try {
      close(false);
      current = mode;
      document.body.dataset.demo = mode;
      if (view()?.isWalking) view().stopWalk("top");
      if (mode === "unfold" || mode === "build") {
        if (handle.state().mode === "3d") {
          await handle.apply({ mode: "2d", storey: "" });
          await afterPaint();
        }
        await switchView("outside", true);
        if (mode === "unfold" || !view()?.model || $("#message").textContent)
          return clear();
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
      if (mode === "tour" || mode === "build") tour(v);
      if (mode === "exploded") {
        const layers = separate(v);
        stop = () => layers.close();
      }
      if (mode === "day") {
        $("#day").hidden = false;
        stop = startDay(v, $("#day"));
      }
      if (mode === "seasons") {
        stop = startSeasons(v, $("#seasons"), true, 0, clear);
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
        showChoices(
          "Weather",
          ["clear", "fog", "rain", "storm"].map((name) => [
            name[0].toUpperCase() + name.slice(1),
            () => {
              v.weather.mode = name;
              refresh();
            },
          ]),
          2,
        );
      }
      if (mode === "street") {
        const street = v.neighbourhood?.street;
        if (!street) throw Error("This plan has no public frontage.");
        const places = [
          ["Street", "street"],
          ["Pavement", "pavement"],
        ];
        if (street.perch) places.push(["Birds", "fence"]);
        showChoices(
          "Neighbourhood",
          places.map(([label, place]) => [
            label,
            () => v.setModelView({ camera: streetCamera(street, place) }),
          ]),
          0,
        );
      }
      if (mode === "home") {
        const items = closeups(v);
        if (!items.length)
          throw Error("This plan has no furnished living area.");
        showChoices(
          "At home",
          items.map((p) => [p.name, () => v.fly(p, 0)]),
          0,
        );
      }
    } catch (error) {
      close();
      console.error(error);
      $("#message").textContent = error.message;
    } finally {
      launching = false;
      sync();
    }
  }
  for (const [id, [title, subtitle]] of Object.entries(actions)) {
    const b = document.createElement("button");
    b.dataset.demo = id;
    b.innerHTML =
      "<strong>" + title + "</strong><small>" + subtitle + "</small>";
    b.onclick = () => open(id);
    grid.append(b);
  }
  for (const b of document.querySelectorAll("#player .close,#day .close"))
    b.onclick = () => close();
  $("#season").onchange = (e) => {
    if (current === "seasons") close(false);
    const v = view();
    v.previewSeason =
      e.target.value === "" ? null : seasonFrame(+e.target.value).season;
    v.set(v.options);
  };
  function takeControl(e) {
    if (!menu.contains(e.target) && e.type === "pointerdown") menu.open = false;
    if (e.type === "keydown" && e.key === "Escape") {
      if (menu.open) menu.open = false;
      else if (!busy() && current !== "exploded") close();
      return;
    }
    if (
      !["tour", "build"].includes(current) ||
      !stop ||
      e.target.closest("#tour,.styles,#demo-menu,.brand")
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
    get current() {
      return current;
    },
  };
}

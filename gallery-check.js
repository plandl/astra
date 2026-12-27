// Development-only, opt-in browser smoke test. Each layout gets a fresh page
// to catch startup and disposal issues. Reuse the real controls and WebGL loop.
import { designs } from "./engine/styles.js";
import { compactSun } from "./engine/sun-demo.js";
const $ = (s) => document.querySelector(s);
const tours = new URLSearchParams(location.search).get("check") === "tours";
const key = tours ? "astra-plot-tours" : "astra-gallery-check";
const modes = [
  "tour",
  "home",
  "outside",
  "seasons",
  "weather",
  "day",
  "miniature",
  "exploded",
  "unfold",
];
export async function check({
  catalog,
  demos,
  choose,
  view,
  handle,
  afterPaint,
  selected,
  onPlot,
}) {
  const report = document.createElement("output");
  report.style.cssText =
    "position:fixed;bottom:2px;left:5px;background:white;color:black;z-index:99;max-width:95%;white-space:pre-wrap";
  document.body.append(report);
  const index = tours
    ? catalog.indexOf(selected)
    : catalog.indexOf(selected) * 2 + Number(onPlot);
  const cases = tours ? ["tour"] : modes;
  const total = tours ? catalog.length : catalog.length * 2;
  const batch = cases.length * Object.keys(designs).length;
  const results = JSON.parse(sessionStorage.getItem(key) || "{}");
  if (!index) {
    results.errors = [];
    results.visited = 0;
  }
  const errors = (results.errors ??= []);
  let mode = "setup",
    style = "Modern",
    count = results.visited ?? 0;
  const label = () =>
    selected.name + (onPlot ? " plot" : " solo") + " / " + mode + " / " + style;
  function display() {
    report.textContent =
      count +
      " / " +
      total * batch +
      " · " +
      label() +
      " · " +
      errors.length +
      " failures\n" +
      errors.slice(-2).join("\n");
  }
  function fail(message) {
    const error = label() + " – " + message;
    if (!errors.includes(error)) errors.push(error);
    display();
  }
  window.addEventListener("error", (e) => fail(e.message));
  window.addEventListener("unhandledrejection", (e) => fail(String(e.reason)));
  const nextFrame = () => new Promise(requestAnimationFrame);
  async function until(fn, ms = 30000) {
    const start = performance.now();
    while (!fn()) {
      if (performance.now() - start > ms) throw Error("timeout");
      await nextFrame();
    }
  }
  display();
  try {
    await handle.apply({ mode: "3d", look: "outside" });
    const v = view();
    v.renderer.setPixelRatio(0.55);
    v.setShading("off");
    v.renderer.debug.onShaderError = () => fail("Shader compilation");
    const gl = v.renderer.getContext();
    for (mode of cases) {
      display();
      let opening;
      try {
        opening =
          mode === "outside"
            ? handle.apply({ mode: "3d", look: "outside", storey: "" })
            : demos.open(
                mode === "weather" ? "storm" : mode === "home" ? "cat" : mode,
              );
        if (mode === "unfold") {
          await until(() => v.assembly || $("#message").textContent);
          if ($("footer input[aria-label='Construction stage']"))
            fail("unexpected construction controls");
        } else await opening;
        if ($("#message").textContent) throw Error($("#message").textContent);
        if (mode === "tour") {
          await until(() => !$("#tour select").disabled || $("#tour").hidden);
          if ($("#tour").hidden)
            throw Error(
              $("#message").textContent || "tour stopped during load",
            );
          $("#tour .pause").click();
          const list = $("#tour select");
          if (
            list.options.length - 1 !==
            v.plan.rooms.filter((r) => r.type === "ROOM").length
          )
            fail("missing room");
          list.selectedIndex = 1;
          list.onchange();
          const saved = v.camera.position.clone();
          v.canvas.dispatchEvent(
            new WheelEvent("wheel", { bubbles: true, deltaY: 1 }),
          );
          if (
            !$("#tour[data-interrupted]") ||
            $("#tour .pause").textContent.trim() !== "Continue" ||
            $("#tour .stop").textContent.trim() !== "Exit"
          )
            fail("tour lost its interruption controls");
          v.camera.position.x += 0.4;
          $("#tour .pause").click();
          await until(() => !$("#tour[data-interrupted]"));
          if (list.selectedIndex !== 1 || !v.camera.position.equals(saved))
            fail("tour did not rejoin the saved room");
          $("#tour .pause").click();
        }
        if (mode === "exploded") v.exploded.scrub(1);
        if (["day", "seasons", "weather"].includes(mode)) {
          const visible = !matchMedia(compactSun).matches;
          const panel = $(".plandl-sun-panel");
          const expanded =
            $(".plandl-sun-toggle").getAttribute("aria-expanded");
          if (
            panel.hidden ||
            !!panel.getClientRects().length !== visible ||
            expanded !== String(visible)
          )
            fail("incorrect Time & Weather presentation");
        }
        if (mode === "seasons" || mode === "day") {
          const year = mode === "seasons";
          const slider = $(year ? ".plandl-sun-date" : ".plandl-sun-time");
          if ($(".plandl-sun-panel").hidden || slider.hidden)
            fail("missing native Sun controls");
          function seek(value) {
            slider.value = value;
            slider.dispatchEvent(new Event("input"));
          }
          if (!year && onPlot) {
            seek((v.departure?.leave ?? 445) + 8);
            await afterPaint();
            if (!v.departure?.onRoad) fail("missing departure");
          }
          seek(year ? 350 : 1260);
          if (year ? !v.showcase?.season : v.dayMinutes !== 1260)
            fail("Sun slider did not update the demo");
        }
        if (mode === "weather") {
          if (v.weather.mode !== "storm") fail("missing storm");
          await demos.open("snow");
          if (demos.link !== "snow" || !v.weather.blizzard)
            fail("Snow did not start a winter storm");
          $(".plandl-mode-walk").click();
          await afterPaint();
          if (!v.isWalking || demos.link !== "snow" || !v.weather.blizzard)
            fail("Walk cancelled the snow preview");
          await until(() => !v.walking?.arriving);
          if (!v.isWalking || !v.weather.blizzard)
            fail("the entrance flight lost the winter storm");
          $(".plandl-mode-walk").click();
          if (v.isWalking || demos.link !== "snow" || !v.weather.blizzard)
            fail("leaving Walk cancelled the snow preview");
        }
        if (mode === "home" && demos.link !== "cat") fail("no cat close-up");
        if (["weather", "home", "miniature"].includes(mode)) {
          if (!$("#build[data-back]")?.getClientRects().length)
            fail("missing Back button");
        }
        for (style of Object.keys(designs)) {
          choose(style);
          if (mode === "unfold")
            v.assembly.seek(
              [0.205, 0.526, 0.887][Object.keys(designs).indexOf(style)],
            );
          v.render();
          await nextFrame();
          if (!v.camera.matrixWorld.elements.every(Number.isFinite))
            fail("invalid camera");
          if (v.closed || gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
            fail("WebGL error");
          if (!v.renderer.info.render.calls) fail("empty frame");
          if (mode === "outside" && !v.neighbourhood?.visible)
            fail("missing street life");
          if (
            (mode !== "outside" && demos.current !== mode) ||
            $("#message").textContent
          )
            fail($("#message").textContent || "demo closed");
          count++;
          display();
        }
      } catch (error) {
        fail(error.message);
      } finally {
        if (mode === "unfold" && v.assembly) {
          v.assembly.seek(1);
          await opening;
        }
        demos.close();
      }
    }
  } catch (error) {
    fail(error.message);
  }
  results.visited = count;
  sessionStorage.setItem(key, JSON.stringify(results));
  if (index + 1 < total) {
    const url = new URL(location.href);
    url.searchParams.set(
      "house",
      catalog[tours ? index + 1 : Math.floor((index + 1) / 2)].id,
    );
    url.searchParams.set("plot", tours ? "1" : String((index + 1) % 2));
    location.replace(url);
  } else {
    mode = "Complete";
    display();
    report.textContent += "\n" + errors.join("\n");
  }
}

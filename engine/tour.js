import { entranceShot, flyover, stroll } from "./cinematic.js";
import { tourRooms } from "./compositions.js";
import { moveItinerary } from "./tour-state.js";
export { stroll };

export function startTour(viewer, ui, finish, resume) {
  const { model, controls, camera } = viewer;
  let worker;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const label = ui.querySelector("output"),
    scene = ui.querySelector("small"),
    jump = ui.querySelector("select"),
    pause = ui.querySelector(".pause"),
    next = ui.querySelector(".next");
  // Subrooms often have only a camel-case source ID. Show a readable
  // chapter name while keeping the compiler labels intact in the worker.
  const chapterName = (name) =>
    name.replace(/^House · /, "").replace(/([a-z])([A-Z0-9])/g, "$1 $2");
  let route, frame, last, walk;
  let elapsed = 0,
    index = -1,
    paused = false,
    closed = false;
  let holding = false,
    startPose,
    startLens;

  viewer.stopSpin();
  viewer.cancelFlight();
  controls.enabled = false;
  const opening = flyover(model, camera, controls.target.clone());
  let shot = opening;

  function stop(message = "") {
    if (closed) return;
    closed = true;
    viewer.touring = false;
    if (walk && viewer.walking === walk && !viewer.closed)
      viewer.aimDoors(true, false);
    cancelAnimationFrame(frame);
    worker?.terminate();
    reduced.removeEventListener("change", motion);
    if (!viewer.isWalking && !viewer.closed) {
      controls.enabled = true;
      controls.update();
    }
    ui.hidden = true;
    finish(message);
  }
  function title(chapter, name) {
    scene.textContent = chapter;
    label.textContent = name;
    ui.style.setProperty("--progress", 0);
  }
  function lens(fov) {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  function draw() {
    const progress = Math.min(shot.duration, Math.max(0, elapsed));
    ui.style.setProperty("--progress", progress / shot.duration);
    const t = holding ? shot.duration : progress;
    const pose = shot.pose(t);
    if (walk) {
      walk.walker = pose;
      lens(shot.field(t));
      viewer.place();
    } else {
      camera.position.copy(pose.position);
      camera.lookAt(pose.target);
      controls.target.copy(pose.target);
      lens(pose.fov);
      viewer.render();
    }
  }
  function land() {
    viewer.touring = true;
    viewer.walkTo(viewer.walkWorld(model), route.start, route.start.house);
    walk = viewer.walking;
  }
  function room(i, cut = false) {
    const item = route.legs[i];
    if (!item) {
      stop(
        route.missing.length
          ? "Could not reach " + route.missing.join(", ")
          : "",
      );
      return;
    }
    const entering = !walk && route.outside;
    const fov = camera.fov;
    if (!walk) land();
    index = i;
    const count = i + 1 + " / " + route.legs.length;
    title(
      item.floor ? item.floor + " · " + count : "Room " + count,
      chapterName(item.label),
    );
    jump.value = String(i);
    next.textContent = i === route.legs.length - 1 ? "Finish" : "Next room";
    startPose = walk.walker;
    startLens = fov;
    shot = stroll(item, startPose, startLens);
    // Leave time for the front door to swing open. A chapter selection
    // cuts to a resting shot, including when paused or in reduced motion.
    cut ||= !!item.cut;
    holding = cut;
    elapsed = entering ? -0.8 : 0;
    if (cut) elapsed = shot.duration - (reduced.matches ? 0 : 2.15);
    draw();
  }
  function advance() {
    if (shot === opening && route.outside) {
      title("Exterior", route.start.house || "Entrance");
      next.textContent = "First room";
      shot = entranceShot(
        model,
        opening.pose(opening.duration),
        viewer.eye(route.start),
        route.start,
      );
      elapsed = paused ? shot.duration : 0;
      draw();
    } else room(index + 1);
  }
  function valid() {
    return (
      !viewer.closed &&
      viewer.model === model &&
      (!walk || viewer.walking === walk)
    );
  }
  function tick(now) {
    if (closed) return;
    if (!valid()) return stop();
    const dt = Math.min(0.1, (now - (last ?? now)) / 1000);
    last = now;
    if (!paused && !document.hidden && !reduced.matches) {
      elapsed += dt;
      if (elapsed < shot.duration) draw();
      else if (route) {
        draw();
        advance();
      } else if (elapsed - dt < shot.duration) {
        draw();
        title("Exterior", "Planning walk…");
      }
    }
    if (!closed) frame = requestAnimationFrame(tick);
  }
  function motion() {
    pause.disabled = reduced.matches;
    paused = false;
    pause.textContent = "Pause";
    if (reduced.matches && route) room(Math.max(0, index), true);
  }

  ui.hidden = false;
  title("Exterior", reduced.matches ? "Planning walk…" : "Flyover");
  jump.replaceChildren(new Option("Choose a room", "", true, true));
  jump.options[0].disabled = true;
  jump.disabled = next.disabled = true;
  next.textContent = "Entrance";
  motion();
  reduced.addEventListener("change", motion);
  pause.onclick = () => {
    paused = !paused;
    pause.textContent = paused ? "Resume" : "Pause";
  };
  jump.onchange = () => room(Number(jump.value), true);
  next.onclick = () => {
    if (shot === opening && route.outside && !reduced.matches) advance();
    else room(index + 1, true);
  };
  ui.querySelector(".stop").onclick = () => stop();
  function ready(data) {
    worker?.terminate();
    if (closed || !valid()) return stop();
    route = data;
    if (!route.legs.length)
      return stop("No walkable rooms found for this plan.");
    for (const [i, leg] of route.legs.entries())
      jump.add(new Option(i + 1 + " · " + chapterName(leg.label), String(i)));
    jump.disabled = next.disabled = false;
    if (!route.outside) next.textContent = "First room";
    if (resume && !resume.opening) {
      if (resume.index < 0) advance();
      else {
        room(resume.index, resume.holding);
        if (!resume.approach) {
          startPose = resume.startPose;
          startLens = resume.startLens;
          shot = stroll(route.legs[index], startPose, startLens);
        }
        // During a tour all doors are open. Avoid replaying their swing
        // when the current camera is already in a doorway.
        viewer.aimDoors(true, true);
      }
      elapsed = resume.progress * shot.duration;
      draw();
    } else if (reduced.matches) room(0, true);
    resume = null;
  }
  stop.checkpoint = () => ({
    model,
    route,
    index,
    paused,
    holding,
    startPose,
    startLens,
    opening: shot === opening,
    approaching:
      shot !== opening &&
      (index < 0 || (index === 0 && !holding && viewer.isOutdoors)),
    progress: Math.min(1, Math.max(0, elapsed / shot.duration)),
  });
  if (resume) {
    paused = resume.paused;
    pause.textContent = paused ? "Resume" : "Pause";
    if (resume.opening) {
      elapsed = resume.progress * opening.duration;
      draw();
    }
  }
  const restored =
    resume &&
    !resume.opening &&
    (resume.approach ?? moveItinerary(resume.route, resume.model, model));
  if (restored) ready(restored);
  else {
    worker = new Worker("./route-worker.js");
    worker.onmessage = ({ data }) => ready(data);
    worker.onerror = () => stop("Unable to plan the walk.");
    worker.postMessage({
      model: { ...model, solids: model.solids.map(({ parts, ...s }) => s) },
      rooms: tourRooms(viewer.plan),
    });
  }
  frame = requestAnimationFrame(tick);
  return stop;
}

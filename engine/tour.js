import { entranceShot, flyover, stroll } from "./cinematic.js";
import { activeTourPlan, moveItinerary, moveWalker } from "./tour-state.js";
export { stroll };

export function startTour(
  viewer,
  ui,
  finish,
  resume,
  dissolve,
  quickBuild = false,
  indicate,
) {
  const { model, controls, camera } = viewer;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const label = ui.querySelector("output"),
    scene = ui.querySelector("small"),
    jump = ui.querySelector("select"),
    pause = ui.querySelector(".pause"),
    next = ui.querySelector(".next"),
    exit = ui.querySelector(".stop");
  // Subrooms often have only a camel-case source ID. Show a readable
  // chapter name while keeping the compiler labels intact in the worker.
  const chapterName = (name) =>
    name.replace(/^House · /, "").replace(/([a-z])([A-Z0-9])/g, "$1 $2");
  let route, frame, last, walk, planned;
  let elapsed = 0,
    index = -1,
    paused = false,
    interrupted = false,
    closed = false;
  let holding = false,
    startPose,
    startLens;

  viewer.stopSpin();
  viewer.cancelFlight();
  controls.enabled = false;
  const opening = flyover(model, camera, controls.target.clone(), quickBuild);
  let shot = opening;

  function action(button, text) {
    (button.querySelector("span") ?? button).textContent = text;
    button.title = text;
  }

  function stop(message = "") {
    if (closed) return;
    closed = true;
    planned?.();
    viewer.touring = false;
    if (walk && viewer.walking === walk && !viewer.closed)
      viewer.aimDoors(true, false);
    cancelAnimationFrame(frame);
    reduced.removeEventListener("change", motion);
    if (!viewer.isWalking && !viewer.closed) {
      controls.enabled = true;
      controls.update();
    }
    if (walk && !viewer.closed && ui.contains(document.activeElement))
      viewer.canvas.focus({ preventScroll: true });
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
  function roomShot(leg) {
    // A narrow phone screen can otherwise frame just a door panel at
    // the entrance. Widen the vertical lens while retaining the same path.
    const portrait = Math.max(0, 1 - camera.aspect);
    const fov = (leg.fov ?? 70) + portrait * (leg.passage ? 38 : 22);
    return stroll({ ...leg, fov: Math.min(96, fov) }, startPose, startLens);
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
    action(next, i === route.legs.length - 1 ? "Finish" : "Next room");
    startPose = walk.walker;
    startLens = fov;
    shot = roomShot(item);
    // Leave time for the front door to swing open. A chapter selection
    // cuts to a resting shot, including when paused or in reduced motion.
    cut ||= !!item.cut;
    holding = cut;
    elapsed = entering ? (quickBuild ? 0 : -0.38) : 0;
    if (cut) elapsed = shot.duration - (reduced.matches ? 0 : 2.15);
    draw();
  }
  function advance() {
    if (shot === opening && route.outside) {
      title("Exterior", route.start.house || "Entrance");
      action(next, "First room");
      shot = entranceShot(
        model,
        opening.pose(opening.duration),
        viewer.eye(route.start),
        route.start,
        quickBuild,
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
    if (!interrupted && !paused && !document.hidden && !reduced.matches) {
      // Carry the dolly through the outdoor part of the checked approach.
      // Ease back to walking pace before the threshold, without skipping
      // collision samples, or accelerating a room stop or a turn.
      const runIn =
        quickBuild &&
        walk &&
        route.outside &&
        index === 0 &&
        !holding &&
        !route.legs[0].cut;
      const fastSeconds = runIn
        ? Math.min(2.5, (route.approachLength - 1900) / 1650)
        : 0;
      const ramp = fastSeconds > 0 ? Math.max(0, 1 - elapsed / fastSeconds) : 0;
      elapsed += dt * (1 + 1.8 * ramp * ramp * (3 - 2 * ramp));
      if (elapsed < shot.duration) draw();
      else if (route) {
        draw();
        advance();
      } else if (elapsed - dt < shot.duration) {
        draw();
        title("Exterior", "Entrance");
        planned ??= indicate("Planning room tour…");
      }
    }
    if (!closed) frame = requestAnimationFrame(tick);
  }
  function buttons() {
    ui.toggleAttribute("data-interrupted", interrupted);
    ui.toggleAttribute("data-paused", paused);
    pause.disabled = reduced.matches && !interrupted;
    action(pause, interrupted || paused ? "Continue" : "Pause");
    action(exit, interrupted || paused ? "Exit" : "Stop");
  }
  // Manual navigation owns the camera until Continue. The current shot,
  // its clock and the room list stay intact, including during the flyover.
  function interrupt() {
    if (closed || interrupted) return;
    interrupted = true;
    if (!walk) controls.enabled = true;
    buttons();
  }
  function rejoin() {
    if (closed || !valid()) return;
    viewer.stopSpin();
    viewer.cancelFlight();
    controls.enabled = false;
    if (walk) {
      // A click-to-walk target or held key must not keep steering the
      // camera once the saved route is playing again.
      cancelAnimationFrame(walk.loop);
      walk.loop = 0;
      walk.keys.clear();
      walk.target = walk.nudge = walk.drag = undefined;
      viewer.aimDoors(true, true);
      viewer.canvas.focus({ preventScroll: true });
    }
    interrupted = paused = false;
    last = undefined;
    buttons();
    draw();
  }
  function motion() {
    paused = false;
    buttons();
    if (!interrupted && reduced.matches) {
      if (route) room(Math.max(0, index), true);
      else planned ??= indicate("Planning room tour…");
    }
  }

  ui.hidden = false;
  title("Exterior", reduced.matches ? "Entrance" : "Flyover");
  jump.replaceChildren(new Option("Choose a room", "", true, true));
  jump.options[0].disabled = true;
  jump.disabled = next.disabled = true;
  action(next, "Entrance");
  motion();
  reduced.addEventListener("change", motion);
  pause.onclick = () => {
    if (interrupted) return dissolve(rejoin);
    paused = !paused;
    buttons();
  };
  jump.onchange = () => room(Number(jump.value), true);
  next.onclick = () => {
    if (shot === opening && route.outside && !reduced.matches) advance();
    else room(index + 1, true);
  };
  exit.onclick = () => stop();
  function ready(data) {
    planned?.();
    if (closed || !valid()) return stop();
    route = data;
    if (!route.legs.length)
      return stop("No featured rooms for this tour. Use Walk to explore.");
    for (const [i, leg] of route.legs.entries())
      jump.add(new Option(i + 1 + " · " + chapterName(leg.label), String(i)));
    jump.disabled = next.disabled = false;
    if (!route.outside) action(next, "First room");
    if (resume && !resume.opening) {
      if (resume.index < 0) advance();
      else {
        room(resume.index, resume.holding);
        if (!resume.approach) {
          startPose = resume.startPose;
          startLens = resume.startLens;
          shot = roomShot(route.legs[index]);
        }
        // During a tour all doors are open. Avoid replaying their swing
        // when the current camera is already in a doorway.
        viewer.aimDoors(true, true);
      }
      elapsed = resume.progress * shot.duration;
      draw();
    } else if (reduced.matches && !interrupted) room(0, true);
    if (resume?.interrupted && !resume.opening) {
      if (walk && resume.walker) {
        const moved = moveWalker(
          resume.walker,
          resume.model,
          model,
          viewer.walkingThrough,
        );
        if (moved) {
          walk.walker = moved.walker;
          viewer.place();
        }
      }
      interrupt();
    }
    resume = null;
  }
  stop.interrupt = interrupt;
  stop.checkpoint = () => ({
    model,
    route,
    index,
    paused,
    interrupted,
    walker: interrupted && walk ? { ...walk.walker } : undefined,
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
    buttons();
    if (resume.opening) {
      elapsed = resume.progress * opening.duration;
      draw();
      if (resume.interrupted) interrupt();
    }
  }
  const restored =
    resume &&
    !resume.opening &&
    (resume.approach ?? moveItinerary(resume.route, resume.model, model));
  if (restored) ready(restored);
  else
    activeTourPlan(
      viewer,
      () => !closed && valid(),
      () => {
        planned ??= indicate("Planning room tour…");
      },
    ).then(ready, () => stop("Unable to plan the walk."));
  frame = requestAnimationFrame(tick);
  return stop;
}

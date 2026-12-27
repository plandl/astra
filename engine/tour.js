import { Vector3 } from "three";

const ease = (t) => t * t * (3 - 2 * t);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

// Follow the checked route at walking pace. Look ahead into turns and
// smooth the eye height across a few stair treads without moving the feet.
export function stroll({ points, look }, initial) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    lengths.push(lengths[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const length = lengths.at(-1);
  function sample(d) {
    if (d <= 0) return points[0];
    if (d >= length) return points.at(-1);
    const i = lengths.findIndex((l) => l >= d),
      a = points[i - 1],
      b = points[i],
      f = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    return {
      x: a.x + f * (b.x - a.x),
      y: a.y + f * (b.y - a.y),
      z: a.z + f * (b.z - a.z),
    };
  }
  const start = length ? bearing(points[0], sample(520)) : look;
  const turn = wrap(start - initial.heading);
  const turnTime = Math.abs(turn) * 0.53;
  const travel = length / 1650 + 0.6;
  const end = length ? bearing(sample(length - 300), points.at(-1)) : start;
  const settle = 0.75 + Math.abs(wrap(look - end)) * 0.45;
  const duration = turnTime + travel + settle + 1.15;
  function pose(time) {
    const t = Math.min(1, Math.max(0, (time - turnTime) / travel));
    const ramp = Math.min(0.25, 0.45 / travel);
    const d =
      (length *
        (t < ramp
          ? (t * t) / (2 * ramp)
          : t > 1 - ramp
            ? 1 - ramp - (1 - t) ** 2 / (2 * ramp)
            : t - ramp / 2)) /
      (1 - ramp);
    const p = sample(d),
      near = sample(d - 300),
      far = sample(d + Math.min(520, 300 + (length - d) * 0.25));
    const pause = ease(
      Math.min(1, Math.max(0, (time - turnTime - travel) / settle)),
    );
    let heading = length ? bearing(near, far) : start;
    if (time < turnTime)
      heading = initial.heading + turn * ease(time / turnTime);
    else heading += wrap(look - heading) * pause;
    const grade = (far.z - near.z) / 900;
    const pitch = -0.095 - 0.1 * pause + grade * 0.48;
    return {
      ...p,
      z: (near.z + 2 * p.z + far.z) / 4,
      heading,
      pitch:
        initial.pitch +
        (pitch - initial.pitch) * ease(Math.min(1, time / 0.65)),
    };
  }
  return { duration, pose };
}

export function startTour(viewer, ui, finish) {
  const model = viewer.model;
  const worker = new Worker("./route-worker.js");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let route,
    frame,
    last,
    elapsed = 0,
    index = 0,
    walk,
    leg,
    paused = false,
    closed = false;
  const controls = viewer.controls,
    cam = viewer.camera;
  const centre = controls.target.clone();
  const offset = cam.position.clone().sub(centre);
  const label = ui.querySelector("output"),
    pause = ui.querySelector(".pause"),
    next = ui.querySelector(".next");
  function stop(message = "") {
    if (closed) return;
    closed = true;
    viewer.touring = false;
    if (walk && viewer.walking === walk && !walk.arriving)
      viewer.aimDoors(true, false);
    cancelAnimationFrame(frame);
    worker.terminate();
    if (!viewer.isWalking && !viewer.closed) {
      controls.enabled = true;
      controls.update();
    }
    ui.hidden = true;
    finish(message);
  }
  function showRoom() {
    const item = route.legs[index];
    if (!item) {
      stop(
        route.missing.length
          ? "Could not reach " + route.missing.join(", ")
          : "",
      );
      return;
    }
    label.textContent =
      index + 1 + " / " + route.legs.length + " · " + item.label;
    if (item.cut && !reduced && !paused) {
      viewer.canvas.animate([{ opacity: 0.15 }, { opacity: 1 }], {
        duration: 420,
        easing: "ease-out",
      });
    }
    leg = stroll(item, walk.walker);
    elapsed = 0;
    next.disabled = false;
    if (reduced || paused) {
      walk.walker = leg.pose(leg.duration);
      elapsed = leg.duration - 1;
      viewer.place();
    }
  }
  function tick(now) {
    if (closed) return;
    if (
      viewer.closed ||
      viewer.model !== model ||
      (walk && viewer.walking !== walk)
    ) {
      stop();
      return;
    }
    const dt = Math.min(0.1, (now - (last ?? now)) / 1000);
    last = now;
    if (!paused && !document.hidden) {
      elapsed += dt;
      if (!walk) {
        const t = reduced ? 1 : Math.min(1, elapsed / 5.5);
        if (!reduced) {
          const a = ease(t) * 1.52;
          cam.position.copy(offset).applyAxisAngle(new Vector3(0, 0, 1), a);
          cam.position.z += Math.sin(t * Math.PI) * offset.length() * 0.21;
          cam.position.add(centre);
          cam.lookAt(centre);
          viewer.render();
        }
        if (t === 1 && route) {
          if (!route.legs.length) {
            stop("No walkable rooms found for this plan.");
            return;
          }
          label.textContent = "Entrance";
          viewer.touring = true;
          viewer.walkTo(
            viewer.walkWorld(model),
            route.start,
            route.start.house,
          );
          walk = viewer.walking;
          pause.disabled = true;
        }
      } else if (!walk.arriving) {
        if (!leg) {
          showRoom();
          pause.disabled = reduced;
        }
        if (leg && !reduced) {
          const pose = leg.pose(elapsed);
          const delta = wrap(pose.heading - walk.walker.heading);
          pose.heading =
            walk.walker.heading +
            Math.sign(delta) * Math.min(Math.abs(delta), dt * 1.8);
          walk.walker = pose;
          viewer.place();
          if (elapsed >= leg.duration) {
            index++;
            showRoom();
          }
        }
      }
    }
    if (!closed) frame = requestAnimationFrame(tick);
  }
  ui.hidden = false;
  label.textContent = "Outside flyover";
  pause.disabled = reduced;
  pause.textContent = "Pause";
  next.disabled = true;
  pause.onclick = () => {
    paused = !paused;
    pause.textContent = paused ? "Resume" : "Pause";
  };
  next.onclick = () => {
    walk.walker = leg.pose(leg.duration);
    viewer.place();
    index++;
    showRoom();
  };
  ui.querySelector(".stop").onclick = () => stop();
  worker.onmessage = (e) => {
    route = e.data;
    worker.terminate();
  };
  worker.onerror = () => stop("Unable to plan the walk.");
  worker.postMessage({
    model: { ...model, solids: model.solids.map(({ parts, ...s }) => s) },
    rooms: viewer.plan.rooms,
  });
  viewer.stopSpin();
  viewer.cancelFlight();
  controls.enabled = false;
  frame = requestAnimationFrame(tick);
  return stop;
}

import { Vector3 } from "three";

const zAxis = new Vector3(0, 0, 1);
const rad = Math.PI / 180;
const sign = (state) => (state?.mirror ? -1 : 1);
const wrap = (x) => ((x % 360) + 360) % 360;

// A left/right reflection acts on the current view, not the original X
// axis. M R(t) = R(-t) M. Keep the same convention as PlanDL's view state.
export function nextOrientation({ rotate, mirror }, command) {
  return command === "rotate"
    ? { rotate: wrap(rotate + 90), mirror }
    : { rotate: wrap(-rotate), mirror: !mirror };
}
export function sheetBearing(state, north) {
  return wrap(state.rotate + sign(state) * north);
}
export function worldBearing(state, bearing) {
  return wrap(sign(state) * (bearing - state.rotate));
}
// The orbit is in plan coordinates, before the lens reflection.
export function yawOf(state) {
  return state ? sign(state) * state.rotate * rad : 0;
}
export function turnShot(shot, state) {
  if (state?.rotate)
    shot.position
      .sub(shot.target)
      .applyAxisAngle(zAxis, yawOf(state))
      .add(shot.target);
  return shot;
}
export function worldOffset(point, state) {
  const a = yawOf(state),
    x = point.x * sign(state),
    y = point.y;
  return {
    x: x * Math.cos(a) - y * Math.sin(a),
    y: x * Math.sin(a) + y * Math.cos(a),
  };
}

async function progress(duration, paint) {
  if (!duration) {
    paint(1);
    return;
  }
  const start = performance.now();
  paint(0);
  let t = 0;
  while (t < 1) {
    const now = await new Promise(requestAnimationFrame);
    t = Math.max(0, Math.min(1, (now - start) / duration));
    paint(t * t * (3 - 2 * t));
  }
}

// Treat each heading as part of the paper rather than the building. Floor
// order, text and dimensions stay readable, including on a reflected sheet.
// Both the pointer mapper and sun layers still use the actual storey CTM.
export function paperSize({ width, height, step, count, header }, rotate) {
  const w = width - step * (count - 1),
    h = height - header;
  const [across, down] = rotate % 180 ? [h, w] : [w, h];
  const stride = across + (step - w);
  return {
    width: across + stride * (count - 1),
    height: header + down,
    stride,
    across,
    down,
  };
}
// Ask the SVG renderer to fit room names and areas against the floor,
// furniture and doors in their displayed orientation. Its anchor goes back
// into plan space for the drawing. Horizontal reflection preserves widths.
export function roomLayout(request, placeLabel, state) {
  if (!state.rotate) return placeLabel(request);
  const yaw = yawOf(state);
  const c = Math.round(Math.cos(yaw)),
    s = Math.round(Math.sin(yaw));
  const point = ({ x, y }) => ({ x: x * c + y * s, y: y * c - x * s });
  function bounds({ minX, minY, maxX, maxY }) {
    const a = point({ x: minX, y: minY }),
      b = point({ x: maxX, y: maxY });
    return {
      minX: Math.min(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxX: Math.max(a.x, b.x),
      maxY: Math.max(a.y, b.y),
    };
  }
  const polygon = (shape) => shape.map(point);
  const label = placeLabel({
    ...request,
    centre: point(request.centre),
    members: request.members.map((m) => ({ ...m, bounds: bounds(m.bounds) })),
    shapes: request.shapes.map(polygon),
    walls: request.walls.map(polygon),
    obstacles: request.obstacles.map((o) => ({
      ...o,
      box: bounds(o.box),
      shape: polygon(o.shape),
    })),
  });
  const { x, y } = label.at;
  return { ...label, at: { x: x * c - y * s, y: y * c + x * s } };
}

function labels(group, state) {
  const lines = [];
  for (const text of group.querySelectorAll("text")) {
    const x = Number(text.getAttribute("x")),
      y = Number(text.getAttribute("y")),
      size = Number(text.getAttribute("font-size"));
    const dim = text.closest(".plandl-dimensions");
    const prior = lines.at(-1);
    if (
      !dim &&
      prior &&
      !prior.dim &&
      prior.x === x &&
      y > prior.y &&
      y - prior.y < 2 * prior.size &&
      prior.text.parentNode === text.parentNode
    ) {
      prior.items.push(text);
      prior.y = y;
    } else lines.push({ text, items: [text], x, y, size, dim });
  }
  for (const { text, items, x, y, size, dim } of lines) {
    // A room's anchor is the middle baseline of the name. Its area is a
    // separate line below it. Other labels rotate around their centres.
    const name = text.getAttribute("font-weight") === "600";
    const lastName =
      name && items.at(-1).getAttribute("font-weight") === "400"
        ? items.at(-2)
        : items.at(-1);
    const cy = name
      ? (Number(text.getAttribute("y")) + Number(lastName.getAttribute("y"))) /
        2
      : y - size * 0.34;
    const axis = dim?.dataset.axis;
    const sideways = !!(state.rotate % 180);
    // A placed building's caption sits along its outer wall. Keep that
    // baseline parallel to the wall just as for its dimension lines.
    const caption =
      text.parentNode === group && text.getAttribute("font-weight") === "700";
    const vertical = axis ? (axis === "Y") !== sideways : caption && sideways;
    for (const line of items) {
      const original = line.transform.baseVal.consolidate()?.matrix;
      const point = original
        ? new DOMPoint(x, cy).matrixTransform(original)
        : { x, y: cy };
      line.setAttribute(
        "transform",
        `translate(${point.x} ${point.y}) scale(${sign(state)} 1) rotate(${-state.rotate - (vertical ? 90 : 0)}) translate(${-x} ${-cy})`,
      );
    }
  }
}

export function orientDrawing(svg, state) {
  if (!svg) return;
  let groups = [...svg.querySelectorAll(":scope > g.plandl-storey")];
  if (!groups.length) {
    const group = document.createElementNS(svg.namespaceURI, "g");
    group.setAttribute("class", "plandl-storey");
    for (const node of [...svg.children])
      if (!node.matches("title,defs,rect[width='100%']")) group.append(node);
    svg.append(group);
    groups = [group];
  }
  const { width, height } = svg.viewBox.baseVal;
  const offset = (group) => group?.transform.baseVal.getItem(0).matrix;
  const first = groups[0];
  const step = groups.length > 1 ? offset(groups[1]).e : width;
  const title = first.hasAttribute("data-storey")
    ? first.querySelector(":scope > text")
    : null;
  const lift = title ? offset(first).f : 0;
  const header = lift || Number(title?.getAttribute("font-size") ?? 0) * 2;
  const count = groups.length;
  const paper = { width, height, step, count, header };
  const {
    width: w,
    height: h,
    across,
    down,
    stride,
  } = paperSize(paper, state.rotate);
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("height", String(Math.round((1200 * h) / w)));
  for (const [i, group] of groups.entries()) {
    const label = title && group.querySelector(":scope > text");
    if (label) {
      label.setAttribute("transform", `translate(${stride * i} ${lift})`);
      svg.append(label);
    }
    const cx = (width - step * (count - 1)) / 2,
      cy = (height + header) / 2 - lift;
    group.dataset.center = cx + "," + cy;
    group.setAttribute(
      "transform",
      `translate(${stride * i + across / 2} ${header + down / 2}) rotate(${state.rotate}) scale(${sign(state)} 1) translate(${-cx} ${-cy})`,
    );
    if (state.rotate || state.mirror) labels(group, state);
  }
}

function panels(drawing) {
  return [...drawing.querySelectorAll("svg > .plandl-storey")].map((group) => {
    const [x, y] = group.dataset.center.split(",").map(Number);
    const m = group.getScreenCTM();
    return {
      group,
      point: new DOMPoint(x, y).matrixTransform(m),
      scale: Math.hypot(m.a, m.b),
    };
  });
}

// Interpolate in screen space so portrait plots turn around their own
// centres as they refit, without spinning the toolbar or swapping floors.
async function turnPaper(stage, command, render, duration) {
  const from = panels(stage.drawing);
  render();
  if (!duration) return;
  const to = panels(stage.drawing);
  if (!to.length || to.length !== from.length) return;
  const svg = to[0].group.ownerSVGElement,
    inverse = svg.getScreenCTM().inverse();
  for (const [i, item] of to.entries()) {
    item.final = item.group.getAttribute("transform");
    item.before = from[i].point.matrixTransform(inverse);
    item.after = item.point.matrixTransform(inverse);
  }
  const texts = svg.querySelectorAll("text");
  const overflow = svg.style.overflow;
  svg.style.overflow = "visible";
  for (const text of texts)
    text.animate(
      [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.66 }, { opacity: 1 }],
      { duration },
    );
  await progress(duration, (t) => {
    const turn = command === "rotate";
    const angle = turn ? -90 * (1 - t) : 0;
    const flip = turn ? 1 : -Math.cos(Math.PI * t);
    for (const [i, { group, before, after, scale, final }] of to.entries()) {
      const x = before.x + (after.x - before.x) * t,
        y = before.y + (after.y - before.y) * t;
      const zoom =
        ((from[i].scale / scale) * (1 - t) + t) *
        (1 - (turn ? 0.18 : 0.06) * Math.sin(Math.PI * t));
      group.setAttribute(
        "transform",
        t === 1
          ? final
          : `translate(${x} ${y}) rotate(${angle}) scale(${zoom * flip} ${zoom}) translate(${-after.x} ${-after.y}) ${final}`,
      );
    }
  });
  svg.style.overflow = overflow;
}

// Only the WebGL viewport is reflected. Convert its pointer and walking
// inputs at the boundary, before OrbitControls, picking and walk gestures.
export function mirrorKey(key) {
  return (
    {
      ArrowLeft: "ArrowRight",
      ArrowRight: "ArrowLeft",
      a: "d",
      d: "a",
      A: "D",
      D: "A",
    }[key] ?? key
  );
}
function mirrorControls(box, state) {
  function reflect(e) {
    if (!state.mirror || e.target.tagName !== "CANVAS") return;
    if (e.type.startsWith("key")) {
      const key = mirrorKey(e.key);
      if (e.key !== key)
        Object.defineProperty(e, "key", { value: key, configurable: true });
      return;
    }
    const { left, right } = e.target.getBoundingClientRect();
    const x = left + right - e.clientX;
    Object.defineProperties(e, {
      clientX: { value: x, configurable: true },
      pageX: { value: x + (e.pageX - e.clientX), configurable: true },
    });
  }
  for (const type of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "wheel",
    "keydown",
    "keyup",
  ])
    box.addEventListener(type, reflect, true);
}

async function quarterTurn(view, angle, duration) {
  const walking = view.walking;
  view.stopSpin();
  view.cancelFlight();
  if (walking) {
    const start = walking.walker.heading;
    walking.target = walking.nudge = walking.drag = undefined;
    if (walking.arriving || walking.switching) {
      // Take over an entrance flight without leaving the camera in the air.
      walking.walker.heading = start + angle;
      await new Promise((resolve) =>
        view.fly({ ...view.eye(walking.walker), fov: 70 }, duration, resolve),
      );
      walking.arriving = walking.switching = false;
      view.set(view.options);
      view.place();
      return;
    }
    await progress(duration, (t) => {
      walking.walker.heading = start + t * angle;
      view.place();
    });
    return;
  }
  const { controls, camera } = view;
  const start = camera.position.clone().sub(controls.target);
  // Refit only a previously fitted view. A manually zoomed or panned
  // camera keeps its radius and target even on a long, narrow plot.
  const end =
    view.atRest && view.rest ? view.restAt(view.rest.view) : undefined;
  const scale = end ? end.position.distanceTo(end.target) / start.length() : 1;
  const enabled = controls.enabled;
  controls.enabled = false;
  try {
    await progress(duration, (t) => {
      camera.position
        .copy(start)
        .applyAxisAngle(zAxis, t * angle)
        .multiplyScalar(1 + (scale - 1) * t)
        .add(controls.target);
      camera.lookAt(controls.target);
      view.render();
    });
    controls.update();
  } finally {
    controls.enabled = enabled;
  }
}

export function presentation({ busy, start, finish, fail, reduced }) {
  let host;
  return {
    get state() {
      return host?.orientation;
    },
    connect(viewer) {
      host = viewer;
      const { stage, orientation } = viewer;
      stage.presentation = this;
      mirrorControls(stage.box, orientation);
    },
    roomLabel: (request, placeLabel) =>
      roomLayout(request, placeLabel, host.orientation),
    draw() {
      const { stage, controls, orientation } = host;
      orientDrawing(stage.drawing.querySelector(":scope > svg"), orientation);
      controls.mirror.setAttribute("aria-pressed", String(orientation.mirror));
      controls.mirror.title = "Reflect the entire view left to right";
      controls.rotate.title = "Turn the entire view 90° clockwise";
      stage.box.style.transform = orientation.mirror ? "scaleX(-1)" : "";
    },
    bearing(north) {
      const { stage, orientation } = host;
      return stage.threeD && stage.viewer
        ? sign(orientation) * stage.viewer.northOnScreen(north)
        : sheetBearing(orientation, north);
    },
    northAt(bearing) {
      const { stage, orientation } = host;
      return stage.threeD && stage.viewer
        ? sign(orientation) * bearing - stage.viewer.northOnScreen(0)
        : worldBearing(orientation, bearing);
    },
    async change(command) {
      const { stage, orientation, controls, render } = host;
      if (busy()) return;
      const action = controls[command];
      const menu = action.closest("details");
      if (menu) menu.open = false;
      action.setAttribute("aria-busy", "true");
      const before = { ...orientation };
      const next = nextOrientation(before, command);
      const duration = reduced.matches ? 0 : command === "rotate" ? 640 : 520;
      try {
        start();
        Object.assign(orientation, next);
        controls.mirror.setAttribute("aria-pressed", String(next.mirror));
        const view = stage.viewer?.active;
        view?.walking?.keys.clear();
        if (!stage.threeD || !view)
          await turnPaper(stage, command, render, duration);
        else if (command === "rotate")
          await quarterTurn(view, (sign(before) * Math.PI) / 2, duration);
        else {
          const start = before.mirror ? 180 : 0;
          stage.box.style.transform = next.mirror ? "scaleX(-1)" : "";
          if (duration)
            await stage.box.animate(
              [start, start + 180].map((a) => ({
                transform: `perspective(2400px) rotateY(${a}deg)`,
              })),
              { duration, easing: "ease-in-out" },
            ).finished;
        }
        stage.turnCompass();
      } catch (error) {
        Object.assign(orientation, before);
        render();
        fail(error);
      } finally {
        action.removeAttribute("aria-busy");
        finish();
      }
    },
  };
}

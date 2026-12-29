import { Group } from "three";
import { orientPlan } from "@plandl/core";
import { fadeFrame } from "./layer-controls.js";
import { plotIndex, placedPlot } from "../houses.js";

const wrap = (x) => ((x % 360) + 360) % 360;
const frame = () => new Promise(requestAnimationFrame);

// PlanDL mirrors first. Reflecting the current building therefore reverses
// the previous turn, including when a user alternates the two commands.
export function nextOrientation({ rotate, mirror }, command) {
  return command === "rotate"
    ? { rotate: wrap(rotate + 90), mirror }
    : { rotate: wrap(-rotate), mirror: !mirror };
}
export function mainHouse(plan) {
  return (
    plan?.plans?.find((p) => p.name === "House") ??
    plan?.plans?.find((p) => p.plan.rooms.some((room) => room.type === "ROOM"))
  );
}

// Each orientation starts with the original source, so a complete cycle
// returns to the exact same plan. Plots keep the original house definition.
export function orientedSource(source, state, plots, house) {
  if (!plots && !state.rotate && !state.mirror) return source;
  const doc = JSON.parse(source);
  const key = Object.keys(doc).find((k) => k.startsWith("plot:"));
  if (key) {
    if (!house && !plots) throw Error("This plot has no house to turn.");
    doc[key] = plots?.[plotIndex(state)] ?? placedPlot(doc[key], house, state);
    return JSON.stringify(doc);
  }
  const turned = orientPlan(source, state.rotate / 90, state.mirror);
  if (!turned) throw Error("PlanDL could not turn this house.");
  return turned;
}

const centre = ({ minX, maxX, minY, maxY }) => ({
  x: (minX + maxX) / 2,
  y: (minY + maxY) / 2,
});
export function pivot(scene) {
  const house = mainHouse(scene.resolvedPlan);
  if (house) return centre(house.bounds);
  const { min, max } = scene.bounds;
  return { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 };
}

// A person in the building moves with its floor, including the current stair
// tread. Someone standing in the garden keeps the same spot and bearing.
export function turnWalker(walker, from, to, command) {
  const x = walker.x - from.x,
    y = walker.y - from.y;
  return command === "rotate"
    ? {
        ...walker,
        x: to.x + y,
        y: to.y - x,
        heading: walker.heading - Math.PI / 2,
      }
    : {
        ...walker,
        x: to.x - x,
        y: to.y + y,
        heading: Math.PI - walker.heading,
      };
}

async function progress(duration, paint) {
  const start = performance.now();
  paint(0);
  let t = 0;
  while (t < 1) {
    t = Math.min(1, Math.max(0, ((await frame()) - start) / duration));
    paint(t * t * (3 - 2 * t));
  }
}

// Measure each storey separately. A site panel contains a translated group
// per building. Rotate only the main house, leaving the pavilion and sheet
// in place. For a standalone sheet leave the storey title outside the turn.
function panels(stage) {
  const svg = stage.drawing.querySelector(":scope > svg");
  if (!svg) return [];
  const house = mainHouse(stage.plan);
  const result = [];
  if (house) {
    const at = centre(house.bounds);
    const origin = stage.frameOf(svg);
    for (const group of svg.querySelectorAll(".plandl-plan")) {
      if (group.dataset.plan !== house.name) continue;
      const bounds = origin ? null : group.getBBox();
      const centre = origin
        ? {
            x: origin.x + at.x - house.offset.x,
            y: origin.y - at.y + house.offset.y,
          }
        : { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      result.push({ group, centre });
    }
  } else {
    const levels = [...svg.querySelectorAll(":scope > .plandl-storey")];
    const { width, height } = svg.viewBox.baseVal;
    const step =
      levels.length > 1
        ? levels[1].transform.baseVal.getItem(0).matrix.e
        : width;
    const x = (width - step * Math.max(0, levels.length - 1)) / 2;
    for (const level of levels.length ? levels : [svg]) {
      const title = level === svg ? null : level.querySelector(":scope > text");
      const header = Number(title?.getAttribute("font-size") ?? 0) * 2;
      result.push({ level, title, centre: { x, y: (height + header) / 2 } });
    }
  }
  return result.map(({ group, level, title, centre }) => {
    const m = (group ?? level).getScreenCTM();
    return {
      group,
      level,
      title,
      centre,
      point: new DOMPoint(centre.x, centre.y).matrixTransform(m),
      scale: Math.hypot(m.a, m.b),
    };
  });
}

async function turnPaper(stage, command, swap, duration) {
  const from = panels(stage);
  swap();
  const to = panels(stage);
  if (!to.length || from.length !== to.length) return;
  const svg = stage.drawing.querySelector(":scope > svg");
  const overflow = svg.style.overflow;
  svg.style.overflow = "visible";
  for (const [i, p] of to.entries()) {
    if (p.level) {
      p.group = document.createElementNS(svg.namespaceURI, "g");
      for (const node of [...p.level.children])
        if (node !== p.title && !node.matches("title,defs,rect[width='100%']"))
          p.group.append(node);
      p.level.append(p.group);
    }
    p.final = p.group.getAttribute("transform") ?? "";
    p.before = from[i].point.matrixTransform(p.group.getScreenCTM().inverse());
    for (const line of p.group.querySelectorAll("text"))
      line.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 0, offset: 0.63 },
          { opacity: 1 },
        ],
        { duration },
      );
  }
  try {
    await progress(duration, (t) => {
      const turn = command === "rotate";
      for (const [i, { group, before, centre, scale, final }] of to.entries()) {
        const x = before.x + (centre.x - before.x) * t,
          y = before.y + (centre.y - before.y) * t;
        const zoom =
          ((from[i].scale / scale) * (1 - t) + t) *
          (1 - (turn ? 0.18 : 0.05) * Math.sin(Math.PI * t));
        const flip = turn ? 1 : -Math.cos(Math.PI * t);
        group.setAttribute(
          "transform",
          final +
            ` translate(${x} ${y}) rotate(${turn ? -90 * (1 - t) : 0}) scale(${flip * zoom} ${zoom}) translate(${-centre.x} ${-centre.y})`,
        );
      }
    });
  } finally {
    for (const { level, group, final } of to) {
      if (level) group.replaceWith(...group.childNodes);
      else group.setAttribute("transform", final);
    }
    svg.style.overflow = overflow;
  }
}

// Temporary parents keep all local door hinges and fixture matrices intact.
// Paving, garden, trees, neighbours and sky never enter this group.
export function houseMotion(view, scene) {
  const house = mainHouse(scene.resolvedPlan);
  const { x, y } = pivot(scene);
  const root = new Group(),
    contents = new Group(),
    moved = new Map();
  root.position.set(x / 1000, y / 1000, 0);
  contents.position.copy(root.position).negate();
  root.add(contents);
  view.scene.add(root);
  const belongs = (solid) => !house || solid.id.startsWith(house.name + "/");
  function add(node, parent = view.scene) {
    if (node?.parent !== parent) return;
    moved.set(node, node.parent);
    contents.add(node);
  }
  for (const b of view.buckets) {
    if (b.site || b.phase === "backdrop") continue;
    if (house && b.pieces?.length && !belongs(b.pieces[0].solid)) continue;
    add(b.mesh);
  }
  for (const d of view.doors)
    if (belongs(d.solid)) {
      add(d.leaf);
      add(d.raised);
    }
  for (const f of view.fires)
    if (belongs(f.solid)) {
      add(f.flames);
      add(f.light);
    }
  for (const l of view.lamps) {
    add(l.group);
    add(l.light);
  }
  for (const r of view.reflections) add(r.mesh);
  for (const item of [
    view.trim,
    view.dining,
    view.life?.root,
    view.detail,
    view.ornaments,
    view.beams,
    ...(view.porches ?? []),
  ])
    add(item);
  for (const s of view.spills ?? []) add(s.mesh);
  for (const { group, string } of view.festive?.shown ?? []) {
    if (string.kind === "door" || string.kind === "eaves")
      add(group, view.festive.group);
  }
  return {
    pose(command, t) {
      const turn = command === "rotate";
      root.rotation.z = turn ? (-Math.PI / 2) * t : 0;
      const scale = 1 - (turn ? 0.18 : 0.05) * Math.sin(Math.PI * t);
      root.scale.set(turn ? scale : scale * Math.cos(Math.PI * t), scale, 1);
    },
    restore() {
      for (const [node, parent] of moved) parent.add(node);
      root.removeFromParent();
      moved.clear();
    },
  };
}

async function turnModel(stage, command, swap, duration) {
  const comparison = stage.viewer,
    view = comparison.active;
  const old = comparison.scene;
  view.stopSpin();
  view.cancelFlight();
  view.roofTransition?.dispose();
  const enabled = view.controls.enabled;
  view.controls.enabled = false;
  const motion = duration && !view.walking ? houseMotion(view, old) : null;
  try {
    if (motion)
      await progress(duration, (t) => {
        motion.pose(command, t);
        view.render();
      });
    const update = () => {
      motion?.restore();
      comparison.turning = command;
      try {
        swap();
      } finally {
        comparison.turning = undefined;
      }
      // A standalone file's origin moves as its X and Y spans trade places.
      if (!old.resolvedPlan.plot && !view.walking) {
        const a = pivot(old),
          b = pivot(comparison.scene);
        const dx = (b.x - a.x) / 1000,
          dy = (b.y - a.y) / 1000;
        for (const point of [view.camera.position, view.controls.target]) {
          point.x += dx;
          point.y += dy;
        }
        view.controls.update();
      }
      view.render();
    };
    if (duration) {
      view.render();
      await frame();
      await fadeFrame(stage.box.parentElement, view.canvas, async () => {
        update();
        await frame();
      });
    } else update();
  } finally {
    motion?.restore();
    view.controls.enabled = enabled;
    view.render();
  }
}

export function presentation({
  busy,
  start,
  finish,
  fail,
  reduced,
  sourceFor,
}) {
  let host, initialHouse;
  return {
    get plan() {
      return host?.stage.plan;
    },
    get state() {
      return host?.orientation;
    },
    connect(viewer) {
      host = viewer;
      host.controls.rotate.title = "Turn the house 90° clockwise";
      host.controls.mirror.title = "Mirror the house left to right";
    },
    async change(command) {
      if (busy()) return;
      const { stage, controls, orientation, element, render } = host;
      const action = controls[command];
      const menu = action.closest("details");
      if (menu) menu.open = false;
      action.setAttribute("aria-busy", "true");
      const before = { ...orientation },
        previous = element.dataset.source;
      const next = nextOrientation(before, command);
      const duration = reduced.matches ? 0 : command === "rotate" ? 670 : 550;
      const assign = (state, source) => {
        Object.assign(orientation, state);
        element.dataset.source = source;
        controls.mirror.setAttribute("aria-pressed", String(state.mirror));
        render();
      };
      try {
        start(command);
        await frame();
        await frame();
        initialHouse ??= mainHouse(stage.plan);
        const source = sourceFor(next, initialHouse);
        const swap = () => assign(next, source);
        this.swapping = true;
        if (stage.threeD && stage.viewer)
          await turnModel(stage, command, swap, duration);
        else if (duration) await turnPaper(stage, command, swap, duration);
        else swap();
      } catch (error) {
        assign(before, previous);
        fail(error);
      } finally {
        this.swapping = false;
        action.removeAttribute("aria-busy");
        finish();
      }
    },
  };
}

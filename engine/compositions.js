import { EYE_HEIGHT } from "../node_modules/@plandl/3d/dist/walk.js";

// Frame the contents of each compiled room regardless of the finish.
// The plan's furniture footprints are local to each placed house. Openings
// and room bounds are already in site coordinates (sitePlan).
const subjects = {
  LIVING: ["SOFA", "FIREPLACE", "TABLE", "ARMCHAIR"],
  BEDROOM: ["BED", "DESK", "WARDROBE"],
  KITCHEN: ["SINK", "OVEN", "CABINET"],
  BATHROOM: ["BATHTUB", "SHOWER", "SINK"],
  UTILITY: ["WASHER", "SINK"],
  STORAGE: ["WARDROBE", "CABINET"],
};
const defaults = ["BED", "SOFA", "TABLE", "DESK", "BATHTUB", "SINK", "CABINET"];

function centre(item, offsets) {
  const offset = offsets.get(item.prefix) ?? { x: 0, y: 0 };
  const mean = (axis) =>
    offset[axis] +
    item.footprint.reduce((sum, p) => sum + p[axis], 0) / item.footprint.length;
  return { x: mean("x"), y: mean("y") };
}

function subject(plan, r, offsets) {
  const props = plan.furniture.filter(
    (f) => f.room === r.name && f.footprint?.length,
  );
  const priority = subjects[r.roomType] ?? defaults;
  const type = priority.find((kind) => props.some((f) => f.type === kind));
  const item = props
    .filter((f) => f.type === type)
    .sort((a, b) => b.width - a.width)[0];
  if (item) {
    const pair = { SINK: "OVEN", SOFA: "TABLE", BED: "DESK", BATHTUB: "SINK" };
    const other = props.find((f) => f.type === pair[type]);
    return {
      ...centre(item, offsets),
      type,
      width: item.width,
      height: ["BED", "BATHTUB", "SOFA", "TABLE"].includes(type) ? 800 : 1080,
      other: other && centre(other, offsets),
    };
  }
  if (r.roomType === "CIRCULATION") return;
  const win = plan.openings
    .filter((o) => o.room === r.name && o.type === "WINDOW")
    .sort((a, b) => b.width - a.width)[0];
  if (win)
    return {
      type: "WINDOW",
      width: win.width,
      height: 1250,
      x: (win.start.x + win.end.x) / 2,
      y: (win.start.y + win.end.y) / 2,
    };
}

// Find architecture worth seeing from the room. All targets are in the
// same site frame as the route. Prefer upper panes and glazed garden walls
// over decorative details, but retain the furniture as a fallback.
function views(plan, room, model, offsets) {
  const result = [];
  const floor =
    room.floor ??
    model?.storeys.find((s) => s.name === room.storey)?.elevation ??
    0;
  // A merged living area can contain several named stops. Give the
  // highest pane one reveal and let the kitchen show its own furnishings.
  const group = plan.rooms.filter(
    (r) =>
      r.prefix === room.prefix &&
      (r.compound ?? r.name) === (room.compound ?? room.name),
  );
  const peak = model?.gableWindows
    ?.filter((w) => group.some((r) => r.name === w.room))
    .sort((a, b) => b.top - a.top || b.width - a.width)[0];
  if (peak?.room === room.name) {
    const w = peak;
    result.push({
      ...w.centre,
      type: "GABLE",
      width: w.width,
      height: (w.top - floor) * 0.55,
      rise: w.top - floor,
      priority: 1350,
    });
  }
  for (const o of plan.openings) {
    if (
      o.room !== room.name ||
      o.type !== "WINDOW" ||
      (peak && peak.room !== room.name) ||
      (!o.tall && o.width < 2000)
    )
      continue;
    result.push({
      type: "GLAZING",
      x: (o.start.x + o.end.x) / 2,
      y: (o.start.y + o.end.y) / 2,
      width: o.width,
      height: o.tall ? 1450 : 1550,
      priority: Math.min(525, o.width * 0.15),
    });
  }
  for (const prop of plan.furniture) {
    if (
      prop.room === room.name &&
      prop.type === "FIREPLACE" &&
      prop.footprint?.length
    )
      result.push({
        ...centre(prop, offsets),
        type: "HEARTH",
        width: prop.width ?? 1300,
        height: 1200,
        priority: 470,
      });
  }
  // A gallery can overlook a room even without an exterior window.
  const b = room.bounds;
  const above = plan.voids?.find(
    (v) =>
      v.prefix === room.prefix &&
      v.storey !== room.storey &&
      (v.floor ?? model?.storeys.find((s) => s.name === v.storey)?.elevation) >
        floor &&
      Math.min(b.maxX, v.bounds.maxX) - Math.max(b.minX, v.bounds.minX) >
        1000 &&
      Math.min(b.maxY, v.bounds.maxY) - Math.max(b.minY, v.bounds.minY) > 1000,
  );
  if (above) {
    const a = above.bounds;
    result.push({
      type: "GALLERY",
      x: (Math.min(a.maxX, b.maxX) + Math.max(a.minX, b.minX)) / 2,
      y: (Math.min(a.maxY, b.maxY) + Math.max(a.minY, b.minY)) / 2,
      width: 2400,
      height: 2320,
      rise: 4400,
      priority: room.roomType === "LIVING" ? 1180 : 450,
    });
  }
  return result;
}

export function tourRooms(plan, model) {
  const offsets = new Map(plan.plans?.map((p) => [p.name + "/", p.offset]));
  const merged = new Set(
    plan.rooms.flatMap((r) =>
      (r.merge ?? []).map((id) => (r.prefix ?? "") + id),
    ),
  );
  return plan.rooms
    .filter((r) => r.type === "ROOM")
    .map((r) => ({
      ...r,
      focus: subject(plan, r, offsets),
      views: views(plan, r, model, offsets),
      passage:
        r.roomType === "CIRCULATION" || (!r.roomType && merged.has(r.name)),
    }));
}

// The named corner of a half room lies on the occupied side of its diagonal.
export function insideRoom(r, x, y, margin = 160) {
  const { minX, minY, maxX, maxY, half } = r;
  if (
    x < minX + margin ||
    x > maxX - margin ||
    y < minY + margin ||
    y > maxY - margin
  )
    return false;
  if (!half) return true;
  const dx = half.endsWith("LEFT") ? x - minX : maxX - x;
  const dy = half.startsWith("TOP") ? maxY - y : y - minY;
  return dx / (maxX - minX) + dy / (maxY - minY) < 1;
}

// Rank only positions the solid walker actually reached. Allow a little
// foreground and a three-quarter view, with space behind the camera.
function shotScore(room, node, focus) {
  const { x, y } = room;
  const centre = Math.hypot(x - node.x, y - node.y);
  if (!focus) return centre;
  const dx = Math.abs(node.x - focus.x),
    dy = Math.abs(node.y - focus.y);
  const distance = Math.hypot(dx, dy);
  const diagonal = Math.atan2(Math.min(dx, dy), Math.max(dx, dy));
  const ideal = focus.rise
    ? Math.max(3550, focus.rise * 0.84)
    : Math.min(3900, 2150 + focus.width * 0.55);
  const margin = Math.min(
    node.x - room.minX,
    room.maxX - node.x,
    node.y - room.minY,
    room.maxY - node.y,
  );
  return (
    Math.abs(distance - ideal) +
    centre * 0.15 +
    600 * Math.abs(diagonal - 0.46) +
    2 * Math.max(0, 440 - margin)
  );
}

// Check the line of sight at eye level against partitions, tall furniture
// and door leaves in their OPEN pose. A pane or the subject itself can be
// at the far end of the ray.
function obscured(from, focus, screens) {
  const dx = focus.x - from.x,
    dy = focus.y - from.y;
  for (const { footprint, bottom, top } of screens) {
    if (
      bottom >= from.z + Math.max(EYE_HEIGHT, focus.height) ||
      top < from.z + Math.min(EYE_HEIGHT, focus.height)
    )
      continue;
    let a = footprint.at(-1);
    for (const b of footprint) {
      const ux = b.x - a.x,
        uy = b.y - a.y;
      const det = dx * uy - dy * ux;
      if (det) {
        const x = a.x - from.x,
          y = a.y - from.y;
        const t = (x * uy - y * ux) / det;
        const s = (x * dy - y * dx) / det;
        const z = from.z + EYE_HEIGHT + t * (focus.height - EYE_HEIGHT);
        if (s >= 0 && s <= 1 && t > 0 && t < 0.8 && z > bottom && z < top)
          return true;
      }
      a = b;
    }
  }
  return false;
}

export function chooseStop(room, world, model) {
  const screens = model.solids.flatMap((s) => {
    if (s.open) return s.open.slice(0, 1);
    return ["wall", "post", "furniture"].includes(s.kind) ? [s] : [];
  });
  let best = Infinity;
  const original = room.focus;
  const choices = room.passage ? [original] : [original, ...(room.views ?? [])];
  for (const focus of choices)
    for (const node of room.candidates) {
      const score = shotScore(room, node, focus) - (focus?.priority ?? 0);
      if (score >= best) continue;
      const clear = world.clearance(node.x, node.y, node.z, 380);
      const hidden = focus && obscured(node, focus, screens);
      if (
        focus?.priority &&
        (hidden ||
          Math.hypot(node.x - focus.x, node.y - focus.y) <
            (focus.rise ? 2050 : 1450))
      )
        continue;
      const penalty = hidden ? 2600 : 0;
      const cost = score + penalty + (380 - clear) * 2;
      if (cost < best) {
        best = cost;
        room.stop = node;
        room.focus = focus;
      }
    }
}

export function composition(room, points) {
  const p = points.at(-1),
    a = points[0];
  const { focus, minX, maxX, minY, maxY } = room;
  const width = maxX - minX,
    depth = maxY - minY;
  const tight = Math.min(width, depth) < 2000;
  if (focus) {
    const dx = focus.x - p.x,
      dy = focus.y - p.y;
    const range = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    let side = Math.sign(dx * (room.y - p.y) - dy * (room.x - p.x)) || 1;
    let pan = side * (tight ? 0.15 : 0.24);
    // Pan along a run of appliances or across a seating group. Only
    // pair features close enough to share the same establishing view.
    if (focus.other) {
      const x = focus.other.x - p.x,
        y = focus.other.y - p.y;
      const gap = Math.atan2(dx * y - dy * x, dx * x + dy * y);
      if (
        Math.hypot(x, y) > 1100 &&
        Math.abs(gap) > 0.4 &&
        Math.abs(gap) < 1.9
      ) {
        side = Math.sign(gap);
        pan = -side * Math.min(0.73, Math.abs(gap) * 0.55);
      }
    }
    return {
      subject: focus.type,
      lift: focus.rise
        ? Math.min(0.34, Math.atan2(focus.rise * 0.25, range))
        : 0,
      look: angle + side * 0.095,
      pitch:
        Math.min(
          0.34,
          Math.max(-0.5, Math.atan2(focus.height - EYE_HEIGHT, range)),
        ) - 0.025,
      pan,
      fov: focus.rise
        ? 76
        : Math.min(74, Math.max(54, 45 + 44000 / Math.max(1200, range))),
    };
  }
  // Keep looking down the hall on arrival instead of pivoting to face
  // the door we just came through. Empty rooms get a diagonal view.
  const x = (a.x > room.x ? -1 : 1) * width;
  const y = (a.y > room.y ? -1 : 1) * depth;
  const axial = room.roomType === "CIRCULATION";
  const look = axial
    ? Math.atan2(width > depth ? 0 : y, width > depth ? x : 0)
    : Math.atan2(y, x);
  return { look, pitch: -0.14, pan: axial ? 0 : 0.17, fov: tight ? 71 : 62 };
}

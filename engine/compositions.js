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

export function tourRooms(plan) {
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
function shotScore(room, node) {
  const { x, y, focus } = room;
  const centre = Math.hypot(x - node.x, y - node.y);
  if (!focus) return centre;
  const dx = Math.abs(node.x - focus.x),
    dy = Math.abs(node.y - focus.y);
  const distance = Math.hypot(dx, dy);
  const diagonal = Math.atan2(Math.min(dx, dy), Math.max(dx, dy));
  const ideal = Math.min(3900, 2150 + focus.width * 0.55);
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
    if (bottom >= from.z + EYE_HEIGHT || top < from.z + focus.height) continue;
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
  for (const node of room.candidates) {
    const score = shotScore(room, node);
    if (score >= best) continue;
    const clear = world.clearance(node.x, node.y, node.z, 380);
    const penalty =
      room.focus && obscured(node, room.focus, screens) ? 2600 : 0;
    const cost = score + penalty + (380 - clear) * 2;
    if (cost < best) {
      best = cost;
      room.stop = node;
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
      look: angle + side * 0.095,
      pitch:
        Math.max(-0.5, Math.atan2(focus.height - EYE_HEIGHT, range)) - 0.025,
      pan,
      fov: Math.min(74, Math.max(54, 45 + 44000 / Math.max(1200, range))),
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

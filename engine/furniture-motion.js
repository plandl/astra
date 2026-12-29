import { CHAIR_PULL_OUT } from "@plandl/core/internal";
import { Box3, Matrix4, Vector3 } from "three";

// Use the convex footprints in the plan, including angled walls and the
// present positions of the other chairs. The first edge faces the table.
function overlap(a, b) {
  for (const poly of [a, b]) {
    let p = poly.at(-1);
    for (const q of poly) {
      const nx = q.y - p.y,
        ny = p.x - q.x;
      p = q;
      if (!nx && !ny) continue;
      const project = (v) => nx * v.x + ny * v.y;
      const A = a.map(project),
        B = b.map(project);
      if (Math.max(...A) <= Math.min(...B) || Math.max(...B) <= Math.min(...A))
        return false;
    }
  }
  return true;
}
const displaced = (p, x, y) => p.map((v) => ({ x: v.x + x, y: v.y + y }));
export function chairTravel(s, obstacles) {
  const [a, , , d] = s.footprint;
  const depth = Math.hypot(d.x - a.x, d.y - a.y);
  const dx = (d.x - a.x) / depth,
    dy = (d.y - a.y) / depth;
  const blocks = obstacles.filter(
    (o) =>
      o.id !== s.id &&
      o.id !== s.id.split(":chair:")[0] &&
      [
        "wall",
        "post",
        "furniture",
        "door",
        "window",
        "railing",
        "curtain",
        "stair",
        "partition",
      ].includes(o.kind) &&
      o.bottom < s.top - 3 &&
      o.top > s.bottom + 10 &&
      o.footprint?.length >= 3 &&
      !/:(?:rug|mat)$/.test(o.id),
  );
  // The allowance includes the portion of the seat already outside
  // the table edge. Test the entire translation, not just its end.
  const parent = obstacles.find((o) => o.id === s.id.split(":chair:")[0]);
  const projection = (v) => v.x * dx + v.y * dy;
  const inset = parent
    ? Math.max(...parent.footprint.map(projection)) - projection(a)
    : 100;
  const aim = Math.max(
    300,
    CHAIR_PULL_OUT - depth + Math.max(0, Math.min(depth, inset)),
  );
  const clear = (n) =>
    !blocks.some((o) =>
      overlap(
        [a, s.footprint[1], ...displaced(s.footprint.slice(2), n * dx, n * dy)],
        o.footprint,
      ),
    );
  let distance = aim;
  if (!clear(aim)) {
    let lo = 0,
      hi = aim;
    while (hi - lo > 1) {
      const mid = (lo + hi) / 2;
      if (clear(mid)) lo = mid;
      else hi = mid;
    }
    distance = Math.max(0, Math.floor(lo) - 5);
  }
  return { dx, dy, distance, aim };
}

function pose(item, amount) {
  if (!item.hinge)
    return new Matrix4().makeTranslation(
      (item.x * amount) / 1000,
      (item.y * amount) / 1000,
      0,
    );
  const { x, y } = item.hinge;
  return new Matrix4()
    .makeTranslation(x / 1000, y / 1000, 0)
    .multiply(new Matrix4().makeRotationZ(amount * item.angle))
    .multiply(new Matrix4().makeTranslation(-x / 1000, -y / 1000, 0));
}

// Keep the existing material batches. Only upload changed vertex ranges.
// Always transform from the original data to avoid drift on repeated clicks.
function apply(item) {
  const matrix = pose(item, item.amount),
    v = new Vector3();
  item.bounds.makeEmpty();
  for (const { mesh, start, end, rest } of item.ranges) {
    const geometry = mesh.geometry;
    for (const key of ["position", "normal"]) {
      const attr = geometry.attributes[key];
      for (let i = start; i < end; i += 3) {
        v.fromArray(rest[key], i - start);
        if (key === "position") {
          v.applyMatrix4(matrix);
          item.bounds.expandByPoint(v);
        } else v.transformDirection(matrix);
        v.toArray(attr.array, i);
      }
      attr.addUpdateRange(start, end - start);
      attr.needsUpdate = true;
    }
    geometry.boundingSphere = null;
    geometry.boundingBox = null;
  }
}
export function furnitureMotion(view, previous) {
  const items = new Map(),
    picks = new Map();
  for (const { mesh, pieces, phase } of view.buckets) {
    if (phase !== "furnish" || !pieces) continue;
    const attrs = mesh.geometry.attributes;
    for (const [i, { start, part, solid }] of pieces.entries()) {
      const leaf = part?.cabinetDoor;
      if (
        !leaf &&
        (!solid.id.includes(":chair:") || solid.footprint.length !== 4)
      )
        continue;
      const end = pieces[i + 1]?.start ?? attrs.position.array.length;
      if (start >= end) continue;
      const key = leaf
        ? [solid.id, leaf.hinge.x, leaf.hinge.y].join(":")
        : solid.id;
      let item = items.get(key);
      if (!item) {
        const old = previous?.items.get(key);
        item = {
          key,
          solid,
          bounds: new Box3(),
          ...leaf,
          x: old?.x ?? 0,
          y: old?.y ?? 0,
          amount: old?.target ?? 0,
          target: old?.target ?? 0,
          ranges: [],
        };
        items.set(key, item);
      }
      const range = { mesh, start, end, item, rest: {} };
      item.ranges.push(range);
      for (const name of ["position", "normal"])
        range.rest[name] = attrs[name].array.slice(start, end);
      item.bounds.union(new Box3().setFromArray(range.rest.position));
      if (!picks.has(mesh)) picks.set(mesh, []);
      picks.get(mesh).push(range);
    }
  }
  for (const item of items.values()) if (item.amount) apply(item);
  function toggle(item, instant) {
    if (!item.hinge && !item.target && item.amount === 0) {
      const blocks = view.model.solids.map((s) => {
        const chair = items.get(s.id);
        if (!chair) return s;
        return {
          ...s,
          footprint: displaced(
            s.footprint,
            chair.x * chair.target,
            chair.y * chair.target,
          ),
        };
      });
      const { dx, dy, distance } = chairTravel(item.solid, blocks);
      item.x = dx * distance;
      item.y = dy * distance;
      if (!distance) return;
    }
    item.target = 1 - item.target;
    item.from = item.amount;
    item.start = performance.now() - (instant ? 1000 : 0);
  }
  return {
    items,
    pick() {
      const candidates = new Set();
      for (const item of items.values()) {
        if (view.raycaster && !view.raycaster.ray.intersectsBox(item.bounds))
          continue;
        for (const { mesh } of item.ranges)
          if (mesh.visible && mesh.material !== view.ghost)
            candidates.add(mesh);
      }
      if (!candidates.size) return;
      const visible = [...candidates];
      for (const hit of view.pickHits(visible)) {
        const i = hit.faceIndex * 9;
        const item = picks
          .get(hit.object)
          .find((r) => i >= r.start && i < r.end)?.item;
        if (!item) continue;
        const label = item.hinge
          ? item.target
            ? "Close cabinet"
            : "Open cabinet"
          : item.target
            ? "Push chair in"
            : "Pull chair out";
        return {
          furniture: true,
          distance: hit.distance,
          label,
          click: (instant) => toggle(item, instant),
        };
      }
    },
    animate(now) {
      let active = false;
      for (const item of items.values()) {
        if (item.start === undefined) continue;
        const t = Math.min(
          1,
          Math.max(0, (now - item.start) / (item.hinge ? 470 : 390)),
        );
        item.amount =
          item.from + (item.target - item.from) * t * t * (3 - 2 * t);
        apply(item);
        if (t < 1) active = true;
        else item.start = undefined;
      }
      return active;
    },
    transform(s, part) {
      const h = part.cabinetDoor?.hinge;
      const item = items.get(h ? [s.id, h.x, h.y].join(":") : s.id);
      if (!item?.amount) return part;
      const matrix = pose(item, item.amount);
      return {
        ...part,
        footprint: part.footprint.map((p) => {
          const { x, y } = new Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(
            matrix,
          );
          return { x: x * 1000, y: y * 1000 };
        }),
      };
    },
  };
}

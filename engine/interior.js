import * as T from "three";
import { designs } from "./styles.js";
import { layoutLights, lightMaterials } from "./lighting.js";
import {
  SLAB_THICKNESS,
  openingHeights,
  opensToCeiling,
  rectangle,
  subtractConvex,
} from "@plandl/core/geometry";

// Work in the compiler's local millimetres. Combine grid segments before
// cutting out openings, including passages described from the opposite room.
export function wallPanels(style, type) {
  return (
    (style === "Art Deco" && type === "LIVING") ||
    (style === "Country" && ["LIVING", "CIRCULATION"].includes(type))
  );
}
export function wallRuns(plan, model) {
  const runs = [];
  const panes = new Map(
    model.solids.filter((s) => s.kind === "window").map((s) => [s.id, s]),
  );
  for (const room of plan.rooms) {
    const { minX, maxX, minY, maxY } = room.bounds;
    const storey =
      room.levelIndex ?? model.storeys.findIndex((l) => l.name === room.storey);
    if (storey < 0 || !model.storeys[storey] || room.half) continue;
    // Pane bounds are in site coordinates. Use the same floor for both
    // converting them to local heights and positioning the finished trim.
    const floor = room.floor ?? model.storeys[storey].elevation;
    const heights = openingHeights(
      room.roomHeight ?? model.storeys[storey].height,
    );
    for (const [vertical, line, sign] of [
      [true, minX, 1],
      [true, maxX, -1],
      [false, minY, 1],
      [false, maxY, -1],
    ]) {
      const u = vertical ? "y" : "x",
        v = vertical ? "x" : "y";
      const along = (s) =>
        s.storey === room.storey &&
        s.prefix === room.prefix &&
        s.start[v] === line &&
        s.end[v] === line;
      const walls = plan.walls
        .filter((w) => along(w) && w.rooms.includes(room.name))
        .sort((a, b) => a.start[u] - b.start[u]);
      const spans = [];
      for (const w of walls) {
        const last = spans.at(-1);
        const face = line + sign * w.inside;
        if (last && last.end === w.start[u] && last.face === face)
          last.end = w.end[u];
        else spans.push({ start: w.start[u], end: w.end[u], face });
      }
      for (const { start, end, face } of spans) {
        const openings = new Map();
        for (const o of plan.openings.filter(along)) {
          // A door inside a window shares the casing. The compiled pane
          // parts already supply the mullions and any short side sills.
          if (o.inWindow !== undefined) continue;
          const a = Math.min(o.start[u], o.end[u]),
            b = Math.max(o.start[u], o.end[u]);
          if (a >= end || b <= start) continue;
          const key = a + "/" + b;
          if (openings.has(key) && o.type === "WINDOW") continue;
          const id = (o.prefix ?? "") + "window@" + o.location.line;
          const pane = o.type === "WINDOW" && panes.get(id);
          const upperPane = o.doors ? (panes.get(id + ":over") ?? pane) : pane;
          // Beside stairs and voids PlanDL can leave the entire wall open.
          // There is no lintel there to carry a casing or a cornice.
          const fullHeight =
            o.type === "OPENING" &&
            (o.edge ||
              opensToCeiling(plan, o) ||
              heights.opening === heights.ceiling);
          openings.set(key, {
            a,
            b,
            ...(upperPane?.surfaces && { raked: true }),
            sill: pane && !o.doors ? pane.bottom - floor : 0,
            head: upperPane
              ? upperPane.top - floor
              : fullHeight
                ? heights.ceiling
                : o.type === "OPENING"
                  ? heights.opening
                  : heights.door,
            ...(fullHeight && { fullHeight: true }),
          });
        }
        const holes = [...openings.values()].sort((a, b) => a.a - b.a);
        const inset = (at) =>
          Math.max(
            0,
            ...plan.walls
              .filter(
                (w) =>
                  w.storey === room.storey &&
                  w.start[u] === at &&
                  w.end[u] === at &&
                  Math.min(w.start[v], w.end[v]) <= line &&
                  Math.max(w.start[v], w.end[v]) >= line,
              )
              .map((w) => w.inside),
          );
        runs.push({
          room,
          storey,
          floor,
          vertical,
          sign,
          face,
          start: start + inset(start),
          end: end - inset(end),
          holes,
        });
      }
    }
  }
  return runs;
}

const finishes = {
  Modern: {
    panel: "#dac1a3",
    base: designs.Modern.colors.lacquer,
    edge: "#6d5340",
    frame: "#c29e78",
    crown: "#f8f5eb",
  },
  "Art Deco": {
    panel: "#1c4947",
    base: "#132f31",
    edge: "#d7ab61",
    frame: "#143b3c",
    crown: "#f4e3c2",
  },
  Country: {
    panel: "#a6b4a1",
    base: "#efe4cc",
    edge: "#647761",
    frame: "#faf0db",
    crown: "#fff2d8",
  },
};

export function interior(plan, model, matrix, style, lighting) {
  const root = new T.Group(),
    mats = new Map(),
    batches = new Map(),
    pose = new T.Object3D();
  const deco = style === "Art Deco",
    country = style === "Country";
  for (const [key, color] of Object.entries(finishes[style]))
    mats.set(
      key,
      new T.MeshStandardMaterial({
        color,
        roughness: key === "base" && style === "Modern" ? 0.45 : 0.6,
        metalness: key === "edge" && deco ? 0.44 : 0,
      }),
    );
  lightMaterials(mats, lighting);
  // Use individual rectangular worktop pieces, including the dishwasher
  // cover and the narrow strip behind a sink, in site coordinates.
  const tops = [];
  for (const s of model.solids) {
    if (s.kind !== "furniture") continue;
    for (const p of s.parts ?? []) {
      if (p.material === "stone" && p.footprint.length === 4)
        tops.push({ storey: s.storey, top: p.top, footprint: p.footprint });
    }
  }
  function box(storey, ceiling, key, x, y, z, w, d, h) {
    if (Math.min(w, d, h) < 0.5) return;
    const id = storey + "/" + ceiling + "/" + key;
    if (!batches.has(id))
      batches.set(id, { storey, ceiling, key, instances: [] });
    pose.position.set(x / 1000, y / 1000, z / 1000);
    pose.scale.set(w / 1000, d / 1000, h / 1000);
    pose.updateMatrix();
    batches.get(id).instances.push(pose.matrix.clone());
  }
  for (const {
    room,
    storey,
    floor,
    vertical,
    sign,
    face,
    start,
    end,
    holes,
  } of wallRuns(plan, model)) {
    const height =
      (room.roomHeight ?? model.storeys[storey].height) - SLAB_THICKNESS;
    const paneled = wallPanels(style, room.roomType);
    const width = deco ? 78 : country ? 74 : 48;
    function strip(key, a, b, low, high, depth, ceiling = false) {
      const along = (a + b) / 2,
        across = face + (sign * depth) / 2;
      box(
        storey,
        ceiling,
        key,
        vertical ? across : along,
        vertical ? along : across,
        floor + (low + high) / 2,
        vertical ? depth : b - a,
        vertical ? b - a : depth,
        high - low,
      );
    }
    // Stepped plaster cornice, with a narrow contrasting fillet.
    const profile = deco
      ? [
          [130, 22],
          [101, 42],
          [66, 76],
          [32, 113],
        ]
      : country
        ? [
            [108, 20],
            [86, 34],
            [64, 46],
            [48, 61],
            [32, 76],
            [20, 97],
          ]
        : [
            [43, 18],
            [19, 65],
          ];
    const vaulted = model.vaults?.some((v) => v.room === room.name);
    function cornice(a, b) {
      if (vaulted || b <= a) return;
      for (const [drop, depth] of profile)
        strip("crown", a, b, height - drop, height, depth, true);
      if (deco) strip("edge", a, b, height - 95, height - 86, 45, true);
    }
    function panels(a, b, cap = 840) {
      if (b - a < 1) return;
      const skirting = deco ? 132 : country ? 115 : 76;
      strip("base", a, b, 1, skirting, 28);
      strip(
        deco ? "edge" : country ? "frame" : "base",
        a,
        b,
        skirting - 10,
        skirting + 3,
        32,
      );
      if (!paneled || cap < skirting + 100) return;
      strip("panel", a, b, skirting, cap, 13);
      strip("base", a, b, cap - 38, cap, 26);
      strip(deco ? "edge" : "frame", a, b, cap - 10, cap + 6, 34);
      const count = Math.max(
          1,
          Math.round((b - a) / (country ? 114 : deco ? 800 : 590)),
        ),
        span = (b - a) / count;
      for (let i = 0; i < count; i++) {
        const x = a + i * span;
        if (deco && span > 240) {
          const l = x + 48,
            r = x + span - 48,
            lo = skirting + 58,
            hi = cap - 88;
          for (const z of [lo, hi]) strip("edge", l, r, z, z + 8, 17);
          for (const p of [l, r - 8]) strip("edge", p, p + 8, lo + 8, hi, 17);
        } else if (i) strip("edge", x - 2, x + 2, skirting + 4, cap - 38, 16);
      }
    }
    let cursor = start,
      crownStart = start;
    for (const { a, b, sill, head, fullHeight, raked } of holes) {
      if (raked) {
        panels(cursor, a);
        if (sill > 0) panels(a, b, Math.min(840, sill - 85));
        cursor = b;
        continue;
      }
      if (fullHeight) {
        cornice(crownStart, a);
        panels(cursor, a);
        crownStart = cursor = b;
        continue;
      }
      const left = Math.max(start, a - width),
        right = Math.min(end, b + width);
      panels(cursor, left);
      if (sill > 0) panels(left, right, Math.min(840, sill - 85));
      const low = sill ? Math.max(0, sill - 65) : 0;
      const casing = style === "Modern" && !sill ? "base" : "frame";
      strip(casing, left, a, low, head, 35);
      strip(casing, b, right, low, head, 35);
      strip(casing, left, right, head, head + width, 36);
      if (sill) {
        // A flush counter owns the shared surface. Cut only the projecting
        // trim, leaving the compiled window ledge and exposed ends intact.
        const depth = 68;
        const from = Math.min(face, face + sign * depth);
        let pieces = [
          vertical
            ? rectangle(from, left, from + depth, right)
            : rectangle(left, from, right, from + depth),
        ];
        for (const top of tops) {
          if (top.storey !== storey || Math.abs(top.top - floor - sill) > 0.5)
            continue;
          pieces = pieces.flatMap((p) => subtractConvex(p, top.footprint));
          if (!pieces.length) break;
        }
        for (const piece of pieces) {
          const { min, max } = new T.Box2().setFromPoints(piece);
          box(
            storey,
            false,
            "frame",
            (min.x + max.x) / 2,
            (min.y + max.y) / 2,
            floor + (low + sill) / 2,
            max.x - min.x,
            max.y - min.y,
            sill - low,
          );
        }
      }
      if (deco || country) {
        const accent = deco ? "edge" : "base";
        strip(accent, left + 10, left + 19, low, head + width - 10, 39);
        strip(accent, right - 19, right - 10, low, head + width - 10, 39);
        strip(
          accent,
          left + 10,
          right - 10,
          head + width - 10,
          head + width,
          41,
        );
        strip("frame", left, right, head + width, head + width + 18, 51);
      }
      cursor = right;
    }
    cornice(crownStart, end);
    panels(cursor, end);
  }
  // A stepped plaster rose around each hanging light. Build it in the
  // same local frame as its fixture so it also follows rotations and mirrors.
  if (deco || country) {
    for (const lamp of layoutLights(plan, model, matrix)) {
      if (lamp.vaulted || lamp.drop < 0.25) continue;
      const radius = lamp.radius * (deco ? 1.28 : 1.06);
      for (const [i, fraction] of [1, 0.88, 0.79, 0.55, 0.4].entries()) {
        const radiusAt = radius * fraction;
        const geometry = new T.CylinderGeometry(
          radiusAt,
          radiusAt,
          0.009,
          deco ? 8 : 48,
        );
        geometry.rotateX(Math.PI / 2);
        const mesh = new T.Mesh(
          geometry,
          mats.get(deco && i === 1 ? "edge" : "crown"),
        );
        mesh.position.set(
          lamp.point.x,
          lamp.point.y,
          lamp.ceiling - 0.004 - i * 0.008,
        );
        mesh.applyMatrix4(matrix);
        mesh.userData = { storey: lamp.storey, ceiling: true, fixture: true };
        mesh.receiveShadow = true;
        root.add(mesh);
      }
    }
  }
  for (const { storey, ceiling, key, instances } of batches.values()) {
    const mesh = new T.InstancedMesh(
      new T.BoxGeometry(),
      mats.get(key),
      instances.length,
    );
    instances.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.applyMatrix4(matrix);
    mesh.userData = { storey, ceiling };
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  root.dispose = () => {
    root.removeFromParent();
    for (const mesh of root.children) {
      mesh.dispose?.();
      mesh.geometry.dispose();
    }
    for (const m of mats.values()) m.dispose();
  };
  return root;
}

import * as T from "three";
import { anticlockwise, clipConvex } from "@plandl/core/geometry";
import { isStreet, neighbourhoodLayout, strip } from "./layout.js";

// In this frame +X follows the kerb, +Y points into the property. Centring
// at the edge midpoint keeps the two lanes consistent even after mirroring.
export function streets(plot) {
  const edges = plot?.edges ?? [];
  const paths = edges.filter(isStreet);
  const layout = plot?.points && neighbourhoodLayout(plot);
  return paths.map(({ start, end, inward, length, beyond, index, z = 0 }) => {
    const angle = Math.atan2(-inward.x, inward.y);
    const frame = new T.Matrix4().makeRotationZ(angle);
    frame.setPosition((start.x + end.x) / 2000, (start.y + end.y) / 2000, z);
    const inverse = frame.clone().invert();
    const local = (p) =>
      new T.Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(inverse);
    const road = beyond === "ROAD";
    const half = length / 2000;
    const zone = layout?.get(index);
    const direction = local(start).x < 0 ? 1 : -1;
    const [left, right] = zone
      ? zone.clear
          .map((u) => direction * (u / 1000 - half))
          .sort((a, b) => a - b)
      : [-half - 28, half + 28];
    const gates = (plot.gates ?? [])
      .filter((g) => g.edge === index)
      .map((g) => [local(g.start).x, local(g.end).x].sort((a, b) => a - b));
    return {
      index,
      road,
      half,
      frame,
      gates,
      zone,
      left,
      right,
    };
  });
}

export const pavement = 2.5;
export const grade = 0.045;
export const asphalt = -0.014;

// A repeatable path in metres, with a short break between journeys.
// Tuck inactive actors below the ground so they cast no stray shadows.
export function passage(actor, left, right, direction, initial, gap) {
  const start = direction > 0 ? left : right;
  const distance = right - left;
  const cycle = distance + gap;
  const z = actor.position.z;
  const phase = (initial - start) * direction;
  return (travel) => {
    const u = T.MathUtils.euclideanModulo(travel + phase, cycle);
    const edge = Math.min(u, distance - u);
    actor.presence = T.MathUtils.smoothstep(edge, 0, Math.min(3, distance / 4));
    actor.position.x = start + direction * Math.min(u, distance);
    actor.position.z = edge <= 0 ? -8 : z;
  };
}

// Paint the asphalt and lines on the same surface. Mipmaps average thin
// stripes at flyover distances instead of letting the depth test pick a
// different colour each frame. One repeat is four metres of roadway.
function roadDeck(length, geometry) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const g = canvas.getContext("2d");
  g.scale(64, 64);
  g.fillStyle = "#51565a";
  g.fillRect(0, 0, 4, 6);
  g.fillStyle = "#eae6cc";
  g.fillRect(0.675, 3 - 0.0425, 1.85, 0.085);
  g.fillStyle = "#e4ded2";
  for (const d of [0.26, 5.74]) g.fillRect(0, d - 0.031, 4, 0.062);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  map.repeat.x = length / 4;
  map.anisotropy = 4;
  const deck = new T.Mesh(
    geometry ?? new T.PlaneGeometry(length, 6),
    new T.MeshStandardMaterial({ map, roughness: 0.95 }),
  );
  // Soft tyre tracks are all that stays visible through fresh road snow.
  // Restore the exact dry markings without allocating another GPU texture.
  let dry;
  deck.snowstorm = (active) => {
    if (active === !!dry) return;
    if (active) {
      dry = g.getImageData(0, 0, canvas.width, canvas.height);
      const snow = g.createLinearGradient(0, 0, 0, 6);
      snow.addColorStop(0, "#ecf3fa");
      for (const y of [0.76, 2.24, 3.76, 5.24]) {
        snow.addColorStop((y - 0.31) / 6, "#e1eaf3f0");
        snow.addColorStop(y / 6, "#c2cfe0a0");
        snow.addColorStop((y + 0.31) / 6, "#e1eaf3f0");
      }
      snow.addColorStop(1, "#ecf3fa");
      g.fillStyle = snow;
      g.fillRect(0, 0, 4, 6);
    } else {
      g.putImageData(dry, 0, 0);
      dry = null;
    }
    map.needsUpdate = true;
  };
  deck.receiveShadow = true;
  return deck;
}

// On a clipped run, intersect each paving course and the carriageway
// with the same finite allocation. World-space UVs keep the road paint
// and tyre tracks continuous across the resulting triangles.
function clippedSurface({ zone, road, frame }) {
  const { edge, start, end, pieces } = zone;
  const paving = [],
    colors = [],
    lane = [],
    uv = [];
  const inverse = frame.clone().invert();
  const length = (end - start) / 1000;
  function band(a, b, z, paint) {
    const outline = strip(edge, start, end, a, b);
    const c = paint && new T.Color(paint);
    for (const piece of pieces) {
      const ring = anticlockwise(clipConvex(piece, outline));
      for (let i = 2; i < ring.length; i++) {
        for (const p of [ring[0], ring[i - 1], ring[i]]) {
          const x = p.x / 1000,
            y = p.y / 1000;
          if (c) {
            paving.push(x, y, z);
            colors.push(c.r, c.g, c.b);
          } else {
            const local = new T.Vector3(x, y, 0).applyMatrix4(inverse);
            lane.push(x, y, z);
            uv.push((local.x + length / 2) / length, (local.y + 8.5) / 6);
          }
        }
      }
    }
  }
  band(0, road ? 2320 : 2820, grade, 0xc9c5ba);
  band(road ? 2320 : 2820, road ? 2500 : 3000, grade + 0.022, 0xdad6ca);
  if (road) {
    band(2500, 8500, asphalt);
    band(8500, 8700, grade + 0.022, 0xc9c4b9);
    band(8700, 10400, grade, 0xbcb8ad);
  }
  function geometry(positions, key, data, size) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute(key, new T.Float32BufferAttribute(data, size));
    g.computeVertexNormals();
    return g;
  }
  const mesh = new T.Mesh(
    geometry(paving, "color", colors, 3),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  );
  mesh.receiveShadow = true;
  if (lane.length) mesh.add(roadDeck(length, geometry(lane, "uv", uv, 2)));
  return mesh;
}

// One static batch for paving and kerbs. Driveway crossovers get a flush kerb.
export function surface(street) {
  const { road, left, right, gates, frame, half, zone } = street;
  if (zone?.clipped) return clippedSurface(street);
  const items = [],
    part = new T.Object3D();
  // A plain continuation takes the vanishing point beyond the busy part
  // of the street. At a corner, the surface stops with its route.
  const start = !zone && road && left < -half ? left - 125 : left;
  const end = !zone && road && right > half ? right + 125 : right;
  const length = end - start,
    mid = (start + end) / 2;
  function slab(x, d, top, w, b, h, color) {
    part.position.set(x, -d, top - h / 2);
    part.scale.set(w, b, h);
    part.updateMatrix();
    items.push([part.matrix.clone(), new T.Color(color)]);
  }
  const width = road ? pavement : 3;
  const n = Math.ceil((right - left) / 1.15),
    step = (right - left) / n;
  slab(mid, width / 2, grade - 0.012, length, width, 0.31, 0x968f84);
  for (let i = 0; i < n; i++) {
    const x = left + (i + 0.5) * step;
    const drive = gates.some(([a, b]) => x + step / 2 > a && x - step / 2 < b);
    for (let row = 0; row < 2; row++) {
      const b = (width - 0.18) / 2;
      slab(
        x,
        b * (row + 0.5),
        grade,
        step - 0.012,
        b - 0.012,
        0.025,
        drive ? 0xafa99f : [0xc9c5ba, 0xc4bfb5, 0xcec9bd][(i + row) % 3],
      );
    }
    slab(
      x,
      width - 0.09,
      drive ? grade : grade + 0.022,
      step - 0.01,
      0.17,
      0.12,
      0xdad6ca,
    );
  }
  if (road) {
    slab(mid, width + 3, asphalt - 0.08, length, 6, 0.17, 0x51565a);
    slab(mid, width + 6.1, grade + 0.022, length, 0.2, 0.34, 0xc9c4b9);
    slab(mid, width + 7.05, grade, length, 1.7, 0.32, 0xbcb8ad);
  }
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.95 }),
    items.length,
  );
  items.forEach(([matrix, color], i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.applyMatrix4(frame);
  if (road) {
    const deck = roadDeck(length);
    deck.position.set(mid, -width - 3, asphalt);
    mesh.add(deck);
  }
  mesh.receiveShadow = true;
  return mesh;
}

// A standalone house gets an illustrative street beyond its approach.
// Keep it outside the compiler model and leave authored plot edges untouched.
export function frontage(plan, model) {
  if (plan.plot || plan.plans?.length || !model?.entrances.length)
    return plan.plot;
  const { min, max } = model.bounds;
  const y = min.y - 7400;
  return {
    edges: [
      {
        start: { x: min.x - 4000, y },
        end: { x: max.x + 4000, y },
        inward: { x: 0, y: 1 },
        index: 1,
        beyond: "ROAD",
        length: max.x - min.x + 8000,
        z: model.ground / 1000 + 0.05,
      },
    ],
  };
}

// The straight runs stop at a common corner. Continue the same kerbs,
// pavement and carriageway around the outside arc, for either plot winding.
export function streetCorner(edge, next) {
  if (![edge, next].every((e) => ["ROAD", "FOOTPATH"].includes(e.beyond)))
    return;
  const a = edge.inward,
    b = next.inward;
  const turn = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  if (
    Math.abs(turn) < 0.001 ||
    (next.end.x - edge.end.x) * a.x + (next.end.y - edge.end.y) * a.y <= 0
  )
    return;
  const start = Math.atan2(-a.y, -a.x);
  const steps = Math.ceil(18 * Math.abs(turn));
  const pos = [],
    col = [];
  const point = (r, z, t) => [
    r * Math.cos(start + turn * t),
    r * Math.sin(start + turn * t),
    z,
  ];
  function strip(from, to, z, paint, bottom = z, i0 = 0, i1 = steps) {
    const c = new T.Color(paint);
    for (let i = i0; i < i1; i++) {
      const A = point(from, bottom, i / steps),
        B = point(to, z, i / steps);
      const C = point(to, z, (i + 1) / steps),
        D = point(from, bottom, (i + 1) / steps);
      const face = turn > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C];
      for (const p of face) {
        pos.push(...p);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  if (edge.beyond === "ROAD" && next.beyond === "ROAD") {
    strip(0, 2.32, grade, 0xc9c5ba);
    strip(2.32, 2.5, grade + 0.022, 0xdad6ca);
    strip(2.5, 2.5, asphalt, 0xdad6ca, grade + 0.022);
    strip(2.5, 8.5, asphalt, 0x51565a);
    strip(8.5, 8.5, grade + 0.022, 0xc9c4b9, asphalt);
    strip(8.5, 8.7, grade + 0.022, 0xc9c4b9);
    strip(8.7, 10.4, grade, 0xbcb8ad);
    strip(10.4, 10.4, -0.3, 0xbcb8ad, grade);
    for (let i = 2; i < steps; i += 13)
      strip(
        5.45,
        5.55,
        asphalt + 0.006,
        0xeae6cc,
        asphalt + 0.006,
        i,
        Math.min(i + 6, steps),
      );
  } else {
    // A footpath joins the near pavement, never the traffic lanes.
    const end = edge.beyond === next.beyond ? 3 : pavement;
    strip(0, end, grade, 0xc9c5ba);
    strip(end, end, -0.3, 0xbcb8ad, grade);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      side: T.DoubleSide,
    }),
  );
  mesh.position.set(edge.end.x / 1000, edge.end.y / 1000, 0);
  mesh.receiveShadow = true;
  mesh.name = "Street corner";
  return mesh;
}

import { resolveSource } from "@plandl/core";
import { buildScene } from "@plandl/3d";
import { catalog, houseSource } from "../houses.js";
import { sites } from "../gallery-sites.js";
import { batches } from "./geometry.js";
import { vaultedRooms } from "./vaults.js";

import * as T from "three";
import {
  neighbourhoodLayout,
  gardenDepth,
  fits,
  strip,
  isStreet as street,
} from "./neighbourhood/layout.js";

const finishes = {
  Modern: {
    wall: [0xedebdb, 0x9daca9, 0xe6dbca, 0xd0b293],
    roof: [0x48515c, 0x393f40, 0x586267],
    trim: 0x303c40,
    accent: 0xad7445,
  },
  "Art Deco": {
    wall: [0xd5ded4, 0xe8d7ae, 0xe7c4aa, 0xebe3cd],
    roof: [0x2e4c51, 0x355563, 0x424452],
    trim: 0x23393c,
    accent: 0xb79351,
  },
  Country: {
    wall: [0xf0dfc6, 0xe4d7b2, 0xc9cdb6, 0xc98968],
    roof: [0x98472e, 0x634c40, 0xae6240, 0x525759],
    trim: 0xf1ead5,
    accent: 0x3f6149,
  },
};

// Compile a house on first use. Cache just its exterior triangles in metres.
// No nested plots, walk worlds, furniture, mirrors or lights on the next lot.
const shells = new Map();
function shell(id) {
  if (shells.has(id)) return shells.get(id);
  const { plan } = resolveSource(houseSource(sites[id], false));
  const raw = vaultedRooms(buildScene(plan), plan);
  const solids = [];
  for (const s of raw.solids) {
    if (s.kind === "wall" && s.sides !== "outer-wall" && !s.surfaces) continue;
    if (s.kind === "door") {
      if (
        raw.entrances.some((e) => s.id === e.id || s.id.startsWith(e.id + ":"))
      ) {
        // The background doors stay closed. Omit tiny moving handles.
        solids.push({ ...s, parts: undefined, open: undefined });
      }
    } else if (
      ["slab", "roof", "post", "railing", "window", "wall", "step"].includes(
        s.kind,
      )
    )
      solids.push(s);
  }
  const groups = batches({ solids }).map(
    ({ material, positions, normals }) => ({
      material,
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
    }),
  );
  const { min, max } = raw.bounds;
  const result = {
    groups,
    entrance: raw.entrances[0],
    cx: (max.x + min.x) / 2000,
    cy: (max.y + min.y) / 2000,
    width: (max.x - min.x) / 1000,
    depth: (max.y - min.y) / 1000,
  };
  shells.set(id, result);
  return result;
}

const neighbourHomes = catalog.filter((home) => home.storeys === 2);

// One two-storey house per adjoining garden. Different addresses use different
// designs, stable as the primary building turns, or its finish changes.
export function placeNeighbours(sides, plot) {
  const zones = neighbourhoodLayout(plot);
  const own = new Set();
  for (const { id } of neighbourHomes) {
    const points = sites[id]["plot:Garden"].points;
    if (
      points.length === plot.points.length &&
      points.every(
        ([x, y], i) => x === plot.points[i].x && y === plot.points[i].y,
      )
    )
      own.add(id);
  }
  let seed =
    plot.edges.reduce(
      (a, e) => Math.imul(a ^ Math.round(e.length), 16777619),
      2166136261,
    ) >>> 0;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Assign a stable pool to each edge before consulting the chosen scenery.
  // Replacing a garden with a field must not reshuffle houses across the road.
  const used = new Set();
  for (const [i, side] of sides.entries()) {
    const { edge, at, dx, dy, l } = side;
    const ranked = neighbourHomes
      .map((home) => ({
        home,
        order:
          rand() + (used.has(home.id) ? 1 : 0) + (own.has(home.id) ? 2 : 0),
      }))
      .sort((a, b) => a.order - b.order);
    const front = rand(),
      sideOffset = rand(),
      colour = rand();
    used.add(ranked[0].home.id);
    if (edge.beyond !== "NEIGHBOUR" || l < 10) continue;
    const { inward, start } = edge;
    const zone = zones.get(edge.index);
    if (!zone.pieces.length) continue;
    const previous = sides[(i + sides.length - 1) % sides.length].edge;
    const next = sides[(i + 1) % sides.length].edge;
    const dir = street(previous) ? -1 : street(next) ? 1 : 0;
    const face = dir ? { x: dir * dx, y: dir * dy } : inward;
    for (const { home } of ranked) {
      const shape = shell(home.id);
      const { entrance: door, width, depth, cx, cy } = shape;
      const angle =
        Math.atan2(face.y, face.x) - Math.atan2(door.out.y, door.out.x);
      const cos = Math.cos(angle),
        sin = Math.sin(angle);
      const xAlong = Math.abs(dx * cos + dy * sin) > 0.5;
      const span = xAlong ? width : depth;
      const wide = xAlong ? depth : width;
      if (span > l - 3 || wide > gardenDepth - 5) continue;
      const setback = Math.min(4.3 + front * 4.8, (l - span) / 2);
      const ideal = dir
        ? l / 2 + dir * ((l - span) / 2 - setback)
        : l / 2 + (front - 0.5) * Math.min(4, l - span - 3);
      const near = Math.min(4 + sideOffset * 2.8, gardenDepth - wide - 1);
      // Try the street end first, then slide along the fence before
      // trying another real design. Never shrink a building into a notch.
      const margin = span / 2 + 0.6;
      const u = [ideal, l / 2, margin, l - margin].find((u) =>
        fits(
          zone,
          strip(
            edge,
            (u - span / 2) * 1000,
            (u + span / 2) * 1000,
            near * 1000,
            (near + wide) * 1000,
          ),
        ),
      );
      if (u === undefined) continue;
      const d = near + wide / 2;
      const centre = at(u, d);
      const x = centre.x - cos * cx + sin * cy,
        y = centre.y - sin * cx - cos * cy;
      const point = {
        x: x + (door.x * cos - door.y * sin) / 1000,
        y: y + (door.x * sin + door.y * cos) / 1000,
      };
      const doorD =
        (start.x / 1000 - point.x) * inward.x +
        (start.y / 1000 - point.y) * inward.y;
      const doorU =
        (point.x - start.x / 1000) * dx + (point.y - start.y / 1000) * dy;
      // Stop on the adjacent pavement, including when it is oblique.
      const toward = dir < 0 ? previous : next;
      let walk = null;
      if (dir) {
        const den = dx * toward.inward.x + dy * toward.inward.y;
        const along =
          den === 0
            ? Infinity
            : ((toward.start.x / 1000 - point.x) * toward.inward.x +
                (toward.start.y / 1000 - point.y) * toward.inward.y) /
              den;
        const landing = doorU + along;
        const road = zones.get(toward.index);
        const walkX = point.x + along * dx,
          walkY = point.y + along * dy;
        const distance =
          ((walkX * 1000 - toward.start.x) * (toward.end.x - toward.start.x) +
            (walkY * 1000 - toward.start.y) * (toward.end.y - toward.start.y)) /
          toward.length;
        if (
          along * dir > 0 &&
          distance >= road.start &&
          distance <= road.end &&
          fits(
            zone,
            strip(
              edge,
              Math.min(doorU, landing) * 1000,
              Math.max(doorU, landing) * 1000,
              doorD * 1000 - 610,
              doorD * 1000 + 610,
            ),
          )
        )
          walk = {
            from: Math.min(doorU, landing),
            to: Math.max(doorU, landing),
            d: doorD,
          };
      }
      side.lot = {
        home,
        angle,
        x,
        y,
        u,
        span,
        near,
        far: near + wide,
        walk,
        dir,
        face,
        finish: Math.floor(12 * colour),
      };
      used.add(home.id);

      break;
    }
  }
}

export function neighbourHouse(side, style) {
  const { lot, at, dx, dy } = side;
  const { home, x, y, angle, finish, walk } = lot;
  const { groups } = shell(home.id);
  const palette = finishes[style] ?? finishes.Modern;
  const trim = palette.trim,
    wall = palette.wall[finish % palette.wall.length],
    roof = palette.roof[finish % palette.roof.length];
  const paints = {
    "outer-wall": wall,
    "wall-top": wall,
    "inner-wall": wall,
    "roof-tile": roof,
    roof,
    fascia: trim,
    soffit: 0xece4cc,
    ceiling: 0xece4cc,
    glass: 0x425c6b,
    pane: 0x425c6b,
    frame: trim,
    door: palette.accent,
    post: trim,
    railing: trim,
    terrace: 0xbcaa91,
    brick: 0x995846,
    wood: 0x885136,
    metal: 0x516069,
  };
  const count = groups.reduce((n, g) => n + g.positions.length, 0);
  const geometry = new T.BufferGeometry();
  const positions = new Float32Array(count),
    normals = new Float32Array(count),
    colors = new Float32Array(count);
  const season = [],
    night = [];
  const paint = (a, b, c) => {
    for (let i = a; i < b; i += 3) c.toArray(colors, i);
  };
  let offset = 0;
  for (const g of groups) {
    const end = offset + g.positions.length;
    positions.set(g.positions, offset);
    normals.set(g.normals, offset);
    const c = new T.Color(paints[g.material] ?? 0xbab3a4);
    paint(offset, end, c);
    if (g.material === "roof-tile" || g.material === "roof")
      season.push([offset, end, c]);
    if (g.material === "pane" || g.material === "glass")
      night.push([offset, end, c]);
    offset = end;
  }
  for (const [key, buffer] of Object.entries({
    position: positions,
    normal: normals,
    color: colors,
  }))
    geometry.setAttribute(key, new T.BufferAttribute(buffer, 3));
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  );
  mesh.name = home.name;
  mesh.userData.neighbour = home.id;
  mesh.position.set(x, y, 0.14);
  mesh.rotation.z = angle;
  mesh.castShadow = mesh.receiveShadow = true;
  function tint(ranges, colour) {
    let previous = 0;
    const target = new T.Color(colour);
    return (level) => {
      if (level === previous) return;
      previous = level;
      for (const [a, b, c] of ranges)
        paint(a, b, c.clone().lerp(target, level));
      geometry.attributes.color.needsUpdate = true;
    };
  }
  const cover = tint(season, 0xe8eced);
  mesh.season = (s) => cover(s.snow);
  mesh.evening = tint(night, finish % 2 ? 0xffcb85 : 0xffe3ac);
  if (walk) {
    const centre = at((walk.from + walk.to) / 2, walk.d);
    const path = new T.Mesh(
      new T.BoxGeometry(walk.to - walk.from, 1.22, 0.08),
      new T.MeshStandardMaterial({ color: 0xc4b9a3, roughness: 0.94 }),
    );
    path.position
      .set(centre.x - x, centre.y - y, -0.162)
      .applyAxisAngle(new T.Vector3(0, 0, 1), -angle);
    path.rotation.z = Math.atan2(dy, dx) - angle;
    path.receiveShadow = true;
    mesh.add(path);
  }
  return mesh;
}

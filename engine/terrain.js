import { neighbourhoodLayout, fits } from "./neighbourhood/layout.js";
import { anticlockwise, clipConvex, rectangle } from "@plandl/core/geometry";
import { alpine, rockMaterial } from "./alpine.js";
import * as T from "three";
import { frame } from "./plot-trees.js";

const { smoothstep, lerp } = T.MathUtils;
function noise(x, y) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const h = (i, j) => {
    const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const row = (j) => lerp(h(ix, j), h(ix + 1, j), smoothstep(x - ix, 0, 1));
  return lerp(row(iy), row(iy + 1), smoothstep(y - iy, 0, 1));
}

function spread(d, plot, edge, end) {
  const zone = neighbourhoodLayout(plot).get(edge.index);
  return ((Math.max(0, d - 3) / 36) * (end ? zone.right : zone.left)) / 1000;
}
export function ravines(plot) {
  return plot
    ? [...neighbourhoodLayout(plot).values()].flatMap((z) =>
        z.hole ? [z.hole] : [],
      )
    : [];
}

// Blend the grass into the actual textured ground, including in autumn.
// The opaque ground still takes depth and shadows underneath the fringe.
function feather(mesh, alpha) {
  const geo = mesh.geometry;
  const { color } = geo.attributes;
  const rgba = new T.BufferAttribute(new Float32Array(color.count * 4), 4);
  for (let i = 0; i < color.count; i++)
    rgba.setXYZW(i, color.getX(i), color.getY(i), color.getZ(i), alpha[i]);
  geo.setAttribute("color", rgba);
  mesh.material.transparent = true;
  mesh.material.depthWrite = false;
  mesh.material.forceSinglePass = true;
  mesh.renderOrder = -1;
}

// One vertex-coloured mesh per edge. Independent ridges give parallax in
// Walk and the high shot sees a real rock face and a wooded valley floor.
export function terrain(edge, ground, plot, trees = []) {
  const { at, l } = frame(edge),
    forest = edge.beyond === "FOREST",
    cliff = edge.beyond === "CLIFF";
  const pos = [],
    colors = [],
    indices = [];
  function grid(cols, rows, vertex) {
    const tip = rows === 1;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        if (rows === 1 && j === 1 && i === 0) continue;
        const [u, d, z, c] = vertex(i / cols, j / rows, i, j);
        const { x, y } = at(u, d);
        pos.push(x, y, z);
        colors.push(c.r, c.g, c.b);
        if (i && j) {
          const k = pos.length / 3 - 1,
            a = k - cols - 2 + (rows === 1 ? 1 : 0);
          const reversed =
            edge.inward.x * (edge.end.y - edge.start.y) -
              edge.inward.y * (edge.end.x - edge.start.x) <
            0;

          if (reversed) {
            indices.push(a, k, a + 1);
            if (!tip) indices.push(a, k - 1, k);
          } else {
            indices.push(a, a + 1, k);
            if (!tip) indices.push(a, k, k - 1);
          }
        }
      }
  }
  const lawn = ground / 1000;
  const alpha = [];
  const zone = neighbourhoodLayout(plot).get(edge.index);
  if (forest || zone.clipped || (cliff && !zone.hole)) {
    // Sample a regular grid only where this strip survives. A narrow
    // recess gets exposed rock at grade, never a hole under another wing.
    const pitch = Math.max(
      100,
      Math.min(720, edge.length / 3),
      Math.sqrt((edge.length * zone.reach) / 4000),
    );
    function vertex(p) {
      const x = p.x / 1000,
        y = p.y / 1000;
      const n = noise(x * 0.28, y * 0.28),
        tuft = noise(x * 1.7, y * 1.7);
      const d =
        ((edge.start.x - p.x) * edge.inward.x +
          (edge.start.y - p.y) * edge.inward.y) /
        zone.reach;
      const along =
        ((p.x - edge.start.x) * (edge.end.x - edge.start.x) +
          (p.y - edge.start.y) * (edge.end.y - edge.start.y)) /
        edge.length;
      const edgeFade = smoothstep(
        Math.min(along, edge.length - along),
        0,
        Math.min(2400, edge.length * 0.24),
      );
      if (forest) {
        // Use the planted crowns as a mask for the leaf litter. Glades
        // between groups of trees keep the underlying grass and its texture.
        let canopy = 0;
        for (const tree of trees) {
          const r2 = ((x - tree.x) ** 2 + (y - tree.y) ** 2) / tree.r ** 2;
          canopy = Math.max(canopy, 1 - smoothstep(r2, 0.13, 4.8 + n * 5));
        }
        const fade = edgeFade * (1 - smoothstep(d, 0.54 + n * 0.22, 1));
        const cover = canopy * fade;
        const bank = (1 - smoothstep(d * zone.reach, 300, 4400)) * edgeFade;
        const z =
          lerp(lawn + 0.012, -0.02, bank) +
          cover * (0.05 + n * 0.25 + tuft * 0.045);
        const moss = new T.Color(0x364d2b).lerp(
          new T.Color(0x84954d),
          n * 0.55 + tuft * 0.45,
        );
        moss.lerp(new T.Color(0x60462c), canopy * smoothstep(tuft, 0.45, 1));
        pos.push(x, y, z);
        colors.push(moss.r, moss.g, moss.b);
        alpha.push(cover * (0.55 + 0.33 * tuft));
        return;
      }
      const weight = (1 - smoothstep(d, 0.45, 1)) * edgeFade;
      pos.push(
        x,
        y,
        lerp(lawn - 0.08, -0.016 + (cliff ? 0.29 : 0.085) * n * tuft, weight),
      );
      const color = new T.Color(cliff ? 0x666965 : 0x91a762).lerp(
        new T.Color(cliff ? 0xb3a591 : 0xd8c471),
        n * 0.65 + tuft * 0.31,
      );
      colors.push(color.r, color.g, color.b);
      alpha.push(weight * 0.78);
    }
    for (const piece of zone.pieces) {
      const xs = piece.map((p) => p.x),
        ys = piece.map((p) => p.y);
      const maxX = Math.max(...xs),
        maxY = Math.max(...ys);
      for (
        let x = Math.floor(Math.min(...xs) / pitch) * pitch;
        x < maxX;
        x += pitch
      )
        for (
          let y = Math.floor(Math.min(...ys) / pitch) * pitch;
          y < maxY;
          y += pitch
        ) {
          const ring = anticlockwise(
            clipConvex(piece, rectangle(x, y, x + pitch, y + pitch)),
          );
          const k = pos.length / 3;
          for (const point of ring) vertex(point);
          for (let i = 2; i < ring.length; i++)
            indices.push(k, k + i - 1, k + i);
        }
    }
  } else if (!cliff) {
    grid(90, 112, (t, v) => {
      const u = t * l,
        d = 25 * v;
      const f = noise(u * 0.23, d * 0.16);
      const fade = smoothstep(v, 0.27 + f * 0.19, 1);
      const crop =
        0.5 + 0.5 * Math.sin(d * 9 + Math.sin(u * 0.32) * 0.92 + f * 1.6);
      const side = smoothstep(Math.min(t, 1 - t), 0, 0.12);
      alpha.push(
        (0.66 + 0.25 * f) *
          smoothstep(Math.min(t, 1 - t), 0, 0.19) *
          (1 - smoothstep(fade, 0.04, 0.75)),
      );
      const c = new T.Color(0x97a34f)
        .lerp(new T.Color(0xdac46b), 0.24 + crop * 0.27 + f * 0.45)
        .lerp(new T.Color(0x92a864), 1 - side * (1 - fade));
      // Bury the irregular far edge into the textured ground plane.
      const z =
        lerp(-0.014, lawn - 0.115, fade) +
        side * (0.022 * crop + 0.12 * f * (1 - fade));
      return [u, d, z, c];
    });
  } else {
    // Scatter conifers from terrain vertices, with the roots below grade.
    const pines = [];
    grid(125, 68, (t, v, i, j) => {
      const d = j < 8 ? (j * 3) / 8 : 3 + (j - 8) * 0.6;
      const u = lerp(
        -spread(d, plot, edge, false),
        l + spread(d, plot, edge, true),
        t,
      );
      const detail = noise(u * 2, d * 0.7),
        n = noise(u * 0.22, d * 0.22);
      const lip = 3 + 0.9 * n + 0.3 * detail;
      const depth =
        smoothstep(d, lip, lip + 6 + 3 * n) *
        (1 - smoothstep(d, 16, 39)) *
        smoothstep(Math.min(t, 1 - t), 0, 0.26 + 0.15 * n);
      // Bring the rim back to the level of the shared ground before
      // the cut begins, even where the house stands on a raised slab.
      const rim = smoothstep(Math.min(t, 1 - t), 0, 0.06);
      // Roll the far bank up into the foothills, keeping the outer
      // vertices at ground level so adjoining plots still meet.
      const bank = smoothstep(d, 30, 36) * (1 - smoothstep(d, 36, 39));
      const z =
        lerp(lawn - 0.018, -0.016, rim * (1 - smoothstep(d, 1, 3))) +
        bank * rim * (0.98 + 0.77 * n) +
        (0.08 + 0.24 * n) * detail * (1 - v) * rim -
        depth * (2.45 + 0.85 * n + 0.16 * detail);
      const rock = new T.Color(0x535967).lerp(
        new T.Color(0xcbb59b),
        0.2 * n + 0.6 * detail,
      );
      rock.lerp(
        new T.Color(0x87984c),
        (1 - smoothstep(d, lip, lip + 3)) * (0.6 + 0.4 * n),
      );
      rock.lerp(
        new T.Color(0x495a2f),
        smoothstep(d, 5, 10) * (0.76 + 0.24 * n),
      );
      // A broad grassy shoulder softens the seam with the common ground.
      // Let the pines end in irregular clumps instead of a straight row.
      const shoulder = smoothstep(Math.min(t, 1 - t), 0, 0.07 + 0.14 * n);
      rock.lerp(new T.Color(0x96aa6d), 1 - shoulder);
      // Blend the far bank into the first belt of firs.
      rock.lerp(
        new T.Color(0x274236),
        shoulder * smoothstep(d, 25 + 6 * n, 39),
      );
      if (
        d > 7 &&
        t > 0.03 &&
        t < 0.97 &&
        d < 38 &&
        noise(i * 17, j * 9) <
          (0.036 + 0.094 * smoothstep(d, 22, 37)) * (0.25 + 0.75 * shoulder) &&
        (depth < 0.75 || d > 13)
      )
        pines.push([u, d, z - 0.48, 1.5 + 3.2 * noise(i, j)]);
      return [u, d, z, rock];
    });
    for (const [u, d, z, h] of pines) {
      const c = new T.Color(0x122d27).lerp(new T.Color(0x45582a), noise(u, d));
      // Stagger the boughs rather than repeating smooth, concentric cones.
      // The trunk is buried far enough to meet the slope on the downhill side.
      grid(5, 1, (t, v) => [
        u + 0.065 * Math.cos(t * 6.283) * (1 - v),
        d + 0.065 * Math.sin(t * 6.283) * (1 - v),
        z - 0.23 + v * h,
        new T.Color(0x4e3c2b),
      ]);
      const bands = d > 25 ? 6 : 8;
      for (let j = 0; j < bands; j++) {
        const y = j / (bands - 1),
          top = z + h * (0.43 + y * 0.68),
          r = h * (0.203 - 0.148 * y);
        grid(14, 1, (t, v, i) => {
          const a = t * 2 * Math.PI + u + j * 2.7;
          const variation = noise((i % 14) + j, d);
          const branch = (1 - v) * r * (i % 2 ? 0.52 : 0.86 + 0.37 * variation);
          return [
            u + Math.cos(a) * branch,
            d + Math.sin(a) * branch,
            top -
              (1 - v) *
                h *
                (0.29 - 0.11 * y + 0.08 * variation + (i % 2 ? 0 : 0.047)),
            c
              .clone()
              .multiplyScalar(0.59 + 0.53 * y + 0.39 * v + 0.3 * variation),
          ];
        });
      }
    }
  }
  if (zone.ridgeOffset !== undefined) {
    const right = Math.sign(
      edge.inward.x * (edge.end.y - edge.start.y) -
        edge.inward.y * (edge.end.x - edge.start.x),
    );
    alpine(grid, l, noise, zone.ridgeOffset, right);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 1,
    }),
  );
  if (!cliff) feather(mesh, alpha);
  mesh.name = cliff ? "alpine valley" : forest ? "woodland floor" : "meadow";
  mesh.receiveShadow = true;
  const winter = cliff && rockMaterial(mesh.material, edge, zone.ridgeOffset);
  let lastSnow, lastTurn;
  const summer = colors,
    snow = new T.Color(0xe5eaf3),
    autumn = new T.Color(0xd9a452);
  mesh.season = (s) => {
    if (lastSnow === s.snow && lastTurn === s.turn) return;
    lastSnow = s.snow;
    lastTurn = s.turn;
    if (winter) winter.value = s.snow;
    const col = geometry.attributes.color,
      c = new T.Color();
    for (let i = 0; i < col.count; i++) {
      const z = pos[i * 3 + 2];
      c.fromArray(summer, i * 3);
      if (z < 7) c.lerp(autumn, s.turn * (cliff ? 0.1 : 0.48));
      c.lerp(snow, s.snow * (cliff ? 0.38 + 0.5 * smoothstep(z, 0, 16) : 0.92));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  };
  return mesh;
}

// Join two edge strips in the exterior sector of their shared vertex.
// A road has its own continuous verge. Never plant on its extension.
export function cornerLandscape(edge, next, plot, ground) {
  const types = [edge.beyond, next.beyond];
  // The continuous shore already wraps this corner.
  if (types.includes("BEACH")) return;
  const zone = neighbourhoodLayout(plot).get(edge.index);
  if (!zone.corner) return;
  const a = edge.inward,
    b = next.inward;
  const cross = a.x * b.y - a.y * b.x;
  if (Math.abs(cross) < 0.01) return;
  const cliff = types.includes("CLIFF"),
    wood = types.includes("FOREST"),
    field = types.includes("FIELD");
  const origin = edge.end;
  const position = [],
    color = [],
    indices = [],
    trees = [],
    alpha = [];
  const extent = Math.min(zone.corner, wood ? 26 : 22),
    n = 32;
  function point(x, y) {
    // Follow the splayed lip of a ravine as it leaves the fence.
    const da = x + (next.beyond === "CLIFF" ? spread(y, plot, next, false) : 0);
    const db = y + (edge.beyond === "CLIFF" ? spread(x, plot, edge, true) : 0);
    const u = origin.x / 1000 - a.x * da - b.x * db;
    const v = origin.y / 1000 - a.y * da - b.y * db;
    const tuft = noise(u * 0.45, v * 0.45),
      roll = noise(u * 0.17, v * 0.17);
    const radial = Math.hypot(x, y);
    const fade = smoothstep(
      radial,
      Math.min(extent * 0.6, 8 + roll * 3),
      extent,
    );
    const mound = smoothstep(Math.min(x, y), 0, 4);
    const relief = cliff ? 1.9 : wood ? 1.15 : 0.42;
    const z =
      lerp(-0.021, ground / 1000 - 0.09, fade) +
      mound * relief * (roll * 0.82 + 0.18 * tuft) * (1 - fade);
    return { x: u, y: v, z, tuft, roll, fade, mound };
  }
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const p = point((extent * i) / n, (extent * j) / n);
      position.push(p.x, p.y, p.z);
      alpha.push(
        (1 - smoothstep(p.fade, 0, 0.7)) * smoothstep(Math.min(i, j), 0, 5),
      );
      const c = new T.Color(wood ? 0x536a39 : 0x778a47).lerp(
        new T.Color(field ? 0xc9bf78 : 0xadc077),
        p.tuft * 0.57 + p.roll * 0.28,
      );
      if (cliff)
        c.lerp(new T.Color(0x858379), smoothstep(p.roll, 0.5, 0.86) * p.mound);
      color.push(c.r, c.g, c.b);
      const k = i + j * (n + 1);
      if (i && j)
        indices.push(
          ...(cross > 0
            ? [k - n - 2, k - n - 1, k, k - n - 2, k, k - 1]
            : [k - n - 2, k, k - n - 1, k - n - 2, k - 1, k]),
        );
    }
  // A staggered mix of species breaks the straight edge of the woodland.
  const pair = types.every((t) => t === "CLIFF");
  const count = pair ? 20 : wood ? 17 : cliff ? 12 : field ? 5 : 7;
  const scatter = Math.min(pair ? 22 : 15, extent - 3.6);
  for (let i = 0; scatter > 0 && i < 100 && trees.length < count; i++) {
    const s = edge.index * 101 + i;
    const p = point(1.8 + noise(s, 5) * scatter, 1.8 + noise(7, s) * scatter);
    const h = (wood ? 3.5 : 2) + noise(21, s) * (field ? 3 : 5),
      r = h * 0.21;
    const span = r * 1.2;
    if (
      !fits(
        { pieces: [zone.cornerBounds] },
        rectangle(
          (p.x - span) * 1000,
          (p.y - span) * 1000,
          (p.x + span) * 1000,
          (p.y + span) * 1000,
        ),
      )
    )
      continue;
    if (trees.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < (r + t.r) * 1.13))
      continue;
    trees.push({
      x: p.x,
      y: p.y,
      z: Math.max(ground / 1000, p.z) - 0.11,
      r,
      h,
      base: 0.24 * h,
      setting: cliff || wood ? "forest" : "garden",
      draw: noise(s, 14),
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  );
  feather(mesh, alpha);
  mesh.name = types.join(" · ");
  mesh.receiveShadow = true;
  const snow = new T.Color(0xe8eced),
    fall = new T.Color(0xd1a24d);
  mesh.season = (s) => {
    const attr = g.attributes.color,
      c = new T.Color();
    for (let i = 0; i < attr.count; i++) {
      c.fromArray(color, 3 * i)
        .lerp(fall, s.turn * 0.38)
        .lerp(snow, s.snow * 0.95);
      attr.setXYZ(i, c.r, c.g, c.b);
    }
    attr.needsUpdate = true;
  };
  return { mesh, trees };
}

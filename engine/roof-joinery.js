import { Vector3 } from "three";

// Section in millimetres, normal to the length of the member. Use a single
// buffer per material so rafter ends, flashing and brackets can share draws.
function joinery() {
  const materials = new Map();
  function faces(material) {
    if (!materials.has(material)) materials.set(material, []);
    return materials.get(material);
  }
  function beam(material, a, b, width, depth = width) {
    const axis = new Vector3().subVectors(b, a);
    if (axis.lengthSq() < 0.01) return;
    axis.normalize();
    const side = new Vector3(-axis.y, axis.x, 0);
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
    side.setLength(width / 2);
    const up = new Vector3().crossVectors(axis, side).setLength(depth / 2);
    const corners = (p) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([s, h]) =>
        p.clone().addScaledVector(side, s).addScaledVector(up, h).toArray(),
      );
    const start = corners(a),
      end = corners(b),
      out = faces(material);
    const quad = (a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    quad(...end);
    quad(start[3], start[2], start[1], start[0]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(start[i], start[j], end[j], end[i]);
    }
  }
  return {
    beam,
    parts: () =>
      Array.from(materials, ([material, positions]) => ({
        material,
        positions,
      })),
  };
}

export const isCarport = (s) => /(?:^|\/)carport:[^:]*:roof:/.test(s.id);

// Cut a line through the actual soffit triangles. Even a rafter crossing
// a hip or a ridge must end exactly under the roof skin.
function sections(triangles, v) {
  const segments = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const hits = [];
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k],
        b = triangles[i + ((k + 1) % 3)];
      if (Math.abs(a.v - b.v) < 1e-5) continue;
      const t = (v - a.v) / (b.v - a.v);
      if (t >= 0 && t <= 1)
        hits.push({ u: a.u + t * (b.u - a.u), z: a.z + t * (b.z - a.z) });
    }
    if (hits.length === 2 && Math.abs(hits[0].u - hits[1].u) > 1)
      segments.push(hits);
  }
  return segments;
}

export function carportFrame(roof, solids, style) {
  if (!isCarport(roof) || roof.footprint.length !== 4) return [];
  const { beam, parts } = joinery();
  const [a, b, , d] = roof.footprint;
  const span = (p) => Math.hypot(p.x - a.x, p.y - a.y);
  const [across, along] = span(b) < span(d) ? [b, d] : [d, b];
  const W = span(across),
    L = span(along);
  if (W < 500) return [];
  const uAxis = new Vector3(across.x - a.x, across.y - a.y, 0).normalize(),
    vAxis = new Vector3(along.x - a.x, along.y - a.y, 0).normalize();
  if (Math.abs(uAxis.dot(vAxis)) > 0.001) return [];
  const at = (u, v, z) =>
    new Vector3(a.x, a.y, z)
      .addScaledVector(uAxis, u)
      .addScaledVector(vAxis, v);
  const project = (x, y, z) => {
    const p = new Vector3(x - a.x, y - a.y, 0);
    return { u: p.dot(uAxis), v: p.dot(vAxis), z };
  };
  const positions = roof.surfaces?.find(
    (f) => f.material === "soffit",
  )?.positions;
  const triangles = [];
  if (positions)
    for (let i = 0; i < positions.length; i += 3)
      triangles.push(project(positions[i], positions[i + 1], positions[i + 2]));
  const country = style === "Country",
    deco = style === "Art Deco";
  const frame = country ? "post" : "fascia",
    cap = country ? "copper" : deco ? "metal" : "flashing";
  const n = Math.ceil(L / (country ? 560 : 750));
  for (let i = 0; i <= n; i++) {
    const v = 55 + ((L - 110) * i) / n;
    const runs = positions
      ? sections(triangles, v)
      : [
          [
            { u: 0, z: roof.bottom },
            { u: W, z: roof.bottom },
          ],
        ];
    for (const [start, end] of runs) {
      const edge = i === 0 || i === n;
      const size = country ? 104 : deco ? 73 : 55;
      const point = (p, h) => at(p.u, v, p.z + h);
      beam(
        frame,
        point(start, -size * 0.43),
        point(end, -size * 0.43),
        edge ? 86 : 54,
        size,
      );
      if (edge) {
        const off = i === 0 ? -57 : 57;
        const lip = (p) => point(p, 103).addScaledVector(vAxis, off);
        beam(cap, lip(start), lip(end), 26, deco ? 45 : 25);
      }
    }
  }
  if (!positions) {
    // A flat carport has no pitched faces. Finish its standing seams,
    // perimeter cappings and the rain leader at a rear support.
    for (const u of [0, W])
      beam(cap, at(u, 0, roof.top), at(u, L, roof.top), 52, 52);
    for (const v of [0, L])
      beam(cap, at(0, v, roof.top), at(W, v, roof.top), 48, 48);
    const count = Math.ceil(W / 440);
    for (let i = 1; i < count; i++)
      beam(
        frame,
        at((i * W) / count, 23, roof.top + 8),
        at((i * W) / count, L - 23, roof.top + 8),
        18,
        22,
      );
  }
  const prefix = roof.id.split("carport:")[0] + "carport:";
  const posts = solids
    .filter((s) => s.kind === "post" && s.id.startsWith(prefix))
    .map((s) => {
      const [p, , q] = s.footprint;
      return {
        ...project((p.x + q.x) / 2, (p.y + q.y) / 2, s.top),
        base: s.bottom,
      };
    })
    .filter((p) => p.u >= 0 && p.u <= W && p.v >= 0 && p.v <= L);
  for (const side of [true, false]) {
    const row = posts
      .filter((p) => p.u < W / 2 === side)
      .sort((a, b) => a.v - b.v);
    const seat = (p) => at(p.u, p.v, p.z - 131);
    for (let i = 1; i < row.length; i++)
      beam(frame, seat(row[i - 1]), seat(row[i]), 138, 128);
    for (const p of row) {
      const collar = (z, w, h, material) =>
        beam(material, at(p.u, p.v, z), at(p.u, p.v, z + h), w);
      collar(p.z - 238, 165, 48, cap);
      collar(p.base, 153, 108, frame);
      collar(p.base + 106, 165, 22, cap);
      if (deco) {
        collar(p.z - 281, 148, 18, cap);
        collar(p.z - 185, 205, 39, cap);
      }
      if (country && row.length >= 2) {
        const sign = p === row.at(-1) ? -1 : 1;
        beam(
          frame,
          at(p.u, p.v, p.z - 636),
          at(p.u, p.v + sign * 495, p.z - 145),
          88,
          104,
        );
      }
    }
    if (!positions && side && row.length) {
      const p = row.at(-1),
        u = p.u - 116;
      beam(cap, at(u, p.v, p.base + 100), at(u, p.v, roof.top - 64), 77);
      beam(cap, at(u, p.v, roof.top - 65), at(p.u, p.v, roof.top - 65), 99);
    }
  }
  return parts();
}

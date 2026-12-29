import { wallRuns } from "./interior.js";
import {
  SLAB_THICKNESS,
  tableFlowers,
  area,
  clipConvex,
  rectangle,
} from "@plandl/core/geometry";
import * as T from "three";
import { lightMaterials } from "./lighting.js";

const palettes = {
  Modern: ["#e9deca", "#386066", "#bc5735", "#c99c5d", "#213d44"],
  "Art Deco": ["#eddbac", "#153e42", "#be7547", "#dda957", "#12232f"],
  Country: ["#f0dfbd", "#637961", "#a44431", "#d9a353", "#543b38"],
};
const tau = Math.PI * 2;

// Draw each print at its final aspect ratio. All artwork is generated locally.
function painted(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  const rect = (color, ...args) => {
    c.fillStyle = color;
    c.fillRect(...args);
  };
  const disc = (color, x, y, r) => {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fillStyle = color;
    c.fill();
  };
  const path = (color, points, weight = 0) => {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    if (weight) {
      c.strokeStyle = color;
      c.lineWidth = weight;
      c.stroke();
    } else {
      c.fillStyle = color;
      c.fill();
    }
  };
  draw(c, rect, disc, path);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// These panoramic prints share the room palette, with a different composition
// in each bedroom. Draw at the installed 2:1 ratio so suns stay circular.
function panorama(style, index) {
  const [cream, green, clay, gold, ink] = palettes[style];
  return painted(1024, 512, (c, rect, disc, path) => {
    rect(cream, 0, 0, 1024, 512);
    c.save();
    c.beginPath();
    c.rect(36, 36, 952, 440);
    c.clip();
    const x = [328, 652, 476][index];
    if (style === "Art Deco") {
      rect(ink, 0, 0, 1024, 512);
      for (let j = -12; j <= 12; j++) {
        const a = j * 0.13;
        path(
          gold,
          [
            [512, 365],
            [512 + 1100 * Math.sin(a), 365 - 1100 * Math.cos(a)],
          ],
          2,
        );
      }
      disc(gold, 512, 278, 123);
      disc(clay, 512, 278, 110);
      for (const sign of [-1, 1]) {
        c.save();
        c.translate(512, 0);
        c.scale(sign, 1);
        for (let k = 0; k < 5; k++) {
          const u = 520 - 69 * k,
            v = 89 + 28 * k;
          const ridge = [
            [u, v],
            [u - 65, v + 75],
            [u - 65, v + 138],
            [-12, 445],
          ];
          path(k % 2 ? ink : green, [...ridge, [-12, 512], [550, 512]]);
          path(gold, ridge, 5);
          path(
            gold,
            ridge.map(([x, y]) => [x + 14, y + 22]),
            2,
          );
        }
        c.restore();
      }
      for (let i = 0; i < 2; i++) {
        c.lineWidth = 4 - i * 2;
        c.strokeStyle = gold;
        c.strokeRect(49 + i * 9, 49 + i * 9, 926 - i * 18, 414 - i * 18);
      }
    } else if (style === "Country") {
      rect("#c6d8d5", 0, 0, 1024, 512);
      disc("#fff1c8", x, 163, 84);
      for (const [k, col] of [
        "#859f98",
        "#567567",
        "#d6b46e",
        "#829366",
        green,
      ].entries()) {
        const hills = Array.from({ length: 104 }, (_, i) => [
          i * 10,
          222 +
            k * 44 +
            36 * Math.sin(0.094 * i + k + index) +
            8 * Math.sin(0.28 * i + k),
        ]);
        path(col, [...hills, [1040, 512], [0, 512]]);
      }
      // Meadow daisies in the foreground, each on a leaning stem.
      for (let i = 0; i < 46; i++) {
        const a = 65 + i * 20 + 16 * Math.cos(i * 3),
          y = 381 + 56 * Math.sin(i * 11.39 + index) + 26 * Math.cos(i * 1.76);
        const r = 4 + 4 * (1 + Math.sin(i * 14));
        path(
          "#344e36",
          [
            [a + 17, 485],
            [a, y],
          ],
          3,
        );
        path("#bec284", [
          [a + 11, y + 54],
          [a - 17, y + 31],
          [a + 8, y + 42],
        ]);
        for (let k = 0; k < 6; k++)
          disc(
            i % 3 ? cream : clay,
            a + r * Math.cos((k * tau) / 6),
            y + r * Math.sin((k * tau) / 6),
            r * 0.65,
          );
        disc(gold, a, y, r * 0.61);
      }
    } else {
      rect("#d8d5c2", 0, 0, 1024, 512);
      disc(clay, x, 200, 106);
      disc("#779c97", 866, 718, 553);
      disc(green, 135, 805, 590);
      for (let i = 0; i < 10; i++) {
        c.beginPath();
        c.arc(830, 800, 460 + i * 12, Math.PI, tau);
        c.strokeStyle = i === 0 ? gold : ink;
        c.lineWidth = i === 0 ? 9 : 4;
        c.stroke();
      }
    }
    c.restore();
  });
}

function print(style, index) {
  const [cream, green, clay, gold, ink] = palettes[style];
  return painted(512, 704, (c, rect, disc, path) => {
    rect(cream, 0, 0, 512, 704);
    c.save();
    c.beginPath();
    c.rect(42, 42, 428, 620);
    c.clip();
    if (style === "Art Deco") {
      rect(index === 1 ? green : ink, 0, 0, 512, 704);
      const x = [330, 256, 170][index];
      for (let i = 0; i < 48; i++) {
        const a = (i * tau) / 48;
        path(
          gold,
          [
            [x, 280],
            [x + 700 * Math.cos(a), 280 + 700 * Math.sin(a)],
          ],
          2,
        );
      }
      disc(gold, x, 280, 91);
      if (index === 1) {
        // A stepped city skyline in front of the sun.
        for (const [left, top, w] of [
          [32, 430, 80],
          [92, 360, 95],
          [316, 308, 82],
          [377, 466, 122],
          [173, 228, 148],
        ]) {
          rect(ink, left, top, w, 480);
          rect(ink, left + w * 0.2, top - 44, w * 0.6, 48);
          rect(gold, left + w * 0.5, top - 90, 4, 90);
          for (let i = 1; i < 6; i++)
            rect(i === 3 ? gold : clay, left + (i * w) / 6, top + 14, 4, 421);
        }
      } else if (index === 2) {
        path(clay, [
          [20, 545],
          [314, 227],
          [478, 518],
          [478, 669],
          [20, 669],
        ]);
        path(green, [
          [20, 315],
          [312, 660],
          [20, 662],
        ]);
        path(ink, [
          [0, 662],
          [470, 416],
          [470, 662],
        ]);
        for (let i = 0; i < 8; i++)
          path(
            gold,
            [
              [0, 660 + i * 21],
              [470, 414 + i * 21],
            ],
            4,
          );
      } else
        for (let j = 0; j < 3; j++) {
          const y = 360 + j * 130;
          for (let i = -1; i < 4; i++) {
            const cx = i * 220 + 110 * (j % 2);
            disc([clay, green, ink][j], cx, y + 118, 145);
            for (let r = 140; r > 30; r -= 19) {
              c.beginPath();
              c.arc(cx, y + 118, r, Math.PI, tau);
              c.strokeStyle = gold;
              c.lineWidth = 3;
              c.stroke();
            }
          }
        }
    } else if (style === "Country") {
      rect("#bed2cc", 0, 0, 512, 340);
      disc("#fff4cc", index === 1 ? 164 : 345, 185, 68);
      for (let j = 0; j < 6; j++) {
        const ridge = Array.from({ length: 80 }, (_, k) => [
          k * 7,
          285 +
            j * 63 +
            Math.sin(k * 0.08 + index + j * 2) * 38 +
            Math.cos(k * 0.17 + j) * 9,
        ]);
        path(
          ["#8daba2", "#788e76", "#d9b86b", "#b48548", green, "#385947"][j],
          [...ridge, [550, 710], [0, 710]],
        );
      }
      const x = 170 + index * 80;
      if (index === 0) {
        rect(cream, x, 380, 93, 69);
        path(clay, [
          [x - 12, 383],
          [x + 42, 340],
          [x + 104, 383],
        ]);
        rect(ink, x + 36, 411, 18, 38);
      } else if (index === 1) {
        path("#adc9c4", [
          [45, 414],
          [334, 438],
          [115, 526],
          [470, 575],
          [470, 662],
          [321, 662],
          [45, 552],
          [232, 449],
        ]);
      }
      for (const dx of index === 2
        ? [-220, -118, -69, -19, 65, 90]
        : [-67, -37, 134]) {
        rect(ink, x + dx, 355, 5, 100);
        c.beginPath();
        c.ellipse(x + dx, 366, 15, 66 + dx * 0.12, 0, 0, tau);
        c.fillStyle = "#294e43";
        c.fill();
      }
      for (let i = 0; i < 100; i++)
        disc(
          i % 3 ? cream : gold,
          256 + 225 * Math.sin(i * 7.1),
          600 + 60 * Math.cos(i * 2.8),
          2 + (i % 4),
        );
    } else {
      rect("#dcd1bb", 0, 0, 512, 704);
      if (index === 1) {
        rect(green, 42, 42, 428, 620);
        disc(gold, 272, 229, 115);
        path(clay, [
          [42, 438],
          [470, 212],
          [470, 662],
          [42, 662],
        ]);
        for (let i = 0; i < 10; i++)
          path(
            cream,
            [
              [42, 278 + i * 18],
              [470, 520 + i * 18],
            ],
            5,
          );
        c.restore();
        return;
      }
      const x = [168, 310, 229][index];
      disc([clay, gold, green][index], x, 217, 114);
      disc(index === 1 ? clay : green, 416, 632, 264);
      disc(index === 1 ? green : gold, 56, 648, 206);
      for (let i = 0; i < 9; i++) {
        const r = 66 + i * 12;
        c.beginPath();
        c.arc(256, 400, r, Math.PI, tau);
        c.lineTo(256 + r, 700);
        c.strokeStyle = ink;
        c.lineWidth = 5;
        c.stroke();
      }
    }
    c.restore();
  });
}

function textile(style) {
  const [cream, green, clay, gold, ink] = palettes[style];
  return painted(1024, 768, (c, rect, disc, path) => {
    const deco = style === "Art Deco",
      country = style === "Country";
    rect(deco ? green : country ? clay : cream, 0, 0, 1024, 768);
    const border = (color, d, w) => {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.strokeRect(d, d, 1024 - 2 * d, 768 - 2 * d);
    };
    if (deco) {
      for (let y = 0; y < 11; y++)
        for (let x = 0; x < 11; x++) {
          const cx = x * 104 + (y % 2) * 52,
            cy = y * 78;
          for (let r = 12; r <= 66; r += 12) {
            c.beginPath();
            c.arc(cx, cy, r, Math.PI * 1.18, Math.PI * 1.82);
            c.strokeStyle = "#477165";
            c.lineWidth = 3;
            c.stroke();
          }
        }
      border(ink, 27, 52);
      border(gold, 10, 5);
      border(gold, 44, 4);
      border(gold, 59, 2);
      for (const x of [46, 978])
        for (const y of [46, 722]) {
          path(gold, [
            [x - 30, y],
            [x, y - 30],
            [x + 30, y],
            [x, y + 30],
          ]);
          disc(ink, x, y, 10);
        }
    } else if (country) {
      border(cream, 38, 64);
      border(green, 40, 38);
      border(gold, 80, 6);
      for (let y = 0; y < 12; y++)
        for (let x = 0; x < 16; x++) {
          const a = 32 + x * 64,
            b = 32 + y * 64;
          const edge = x === 0 || x === 15 || y === 0 || y === 11;
          const r = edge ? 13 : 24;
          path(edge ? clay : (x + y) % 2 ? gold : cream, [
            [a - r, b],
            [a, b - r],
            [a + r, b],
            [a, b + r],
          ]);
          disc(edge ? cream : green, a, b, r * 0.5);
        }
    } else {
      disc("#c2c8b6", 110, 96, 331);
      disc("#d59369", 940, 678, 299);
      for (let i = 0; i < 10; i++) {
        c.beginPath();
        c.arc(386, 430, 265 + i * 14, 0, Math.PI * 1.5);
        c.lineTo(1100, 165 - i * 14);
        c.strokeStyle = green;
        c.lineWidth = 5;
        c.stroke();
      }
      border(cream, 12, 17);
      border(ink, 24, 3);
    }
    // Warp and weft.
    for (let i = 0; i < 1024; i += 3) {
      rect("#ffffff22", i, 0, 1, 768);
      rect("#24150733", 0, i, 1024, 1);
    }
  });
}

// PlanDL appends its vase and stems to the tabletop solid. Use that vase
// as the placement marker, keeping the compiler model intact for comparison.
export function diningModel(model, plan, rugs = true) {
  const tables = new Map(
    plan.furniture
      .filter((f) => f.type === "TABLE")
      .map((f) => [(f.prefix ?? "") + "furniture@" + f.location.line, f]),
  );
  const decor = [],
    diningRooms = new Set();
  const solids = model.solids.map((s) => {
    const table = tables.get(s.id);
    if (!table || !s.parts) return s;
    const start = table.flowers
      ? s.parts.findIndex((p) => p.material === "pot" && p.bottom === s.top)
      : -1;
    const center = (points) =>
      points
        .reduce((a, p) => a.add(new T.Vector3(p.x, p.y, 0)), new T.Vector3())
        .multiplyScalar(0.001 / points.length);
    if (start >= 0) {
      const base = s.parts[start];
      const position = center(base.footprint);
      position.z = base.bottom / 1000;
      decor.push({
        type: "bouquet",
        position,
        storey: s.storey,
        scale: tableFlowers(table.width, table.depth) / 300,
      });
    }
    const room = plan.rooms.find(
      (r) => r.name === table.room && r.storey === table.storey,
    );
    if (
      room?.type === "ROOM" &&
      !room.half &&
      table.tableType !== "COFFEE" &&
      table.depth >= 700 &&
      ["LIVING", "DINING"].includes(room.roomType)
    ) {
      diningRooms.add(room);
      const position = center(s.footprint);
      const { minX, maxX, minY, maxY } = room.bounds;
      const size = (key, min, max) => {
        const mid = position[key] * 1000;
        const span =
          2 * Math.max(...s.footprint.map((p) => Math.abs(p[key] - mid)));
        const low = Math.max(min + 85, mid - span / 2 - 810),
          high = Math.min(max - 85, mid + span / 2 + 810);
        position[key] = (low + high) / 2000;
        return high - low >= span + 220 && mid >= low && mid <= high
          ? (high - low) / 1000
          : 0;
      };
      const x = size("x", minX, maxX),
        y = size("y", minY, maxY);
      position.z = s.bottom / 1000 + 0.006;
      if (
        rugs &&
        x &&
        y &&
        !decor.some(
          (d) =>
            d.type === "rug" &&
            d.storey === s.storey &&
            Math.abs(position.x - d.position.x) <
              (x + (d.angle ? d.depth : d.width)) / 2 &&
            Math.abs(position.y - d.position.y) <
              (y + (d.angle ? d.width : d.depth)) / 2,
        )
      )
        decor.push({
          type: "rug",
          position,
          storey: s.storey,
          angle: y > x ? Math.PI / 2 : 0,
          width: Math.max(x, y),
          depth: Math.min(x, y),
        });
    }
    return {
      ...s,
      table: true,
      parts: start < 0 ? s.parts : s.parts.slice(0, start),
    };
  });
  return {
    ...model,
    solids,
    decor,
    artwork: galleryLayout(plan, model, diningRooms),
  };
}

// A bed's first edge is the headboard, in the placed building's coordinates.
// Use the highest of the three headboard profiles and leave room for the
// picture rail at the top. Do not shift the art off-centre to dodge a window.
function bedroomLayout(plan, model, runs) {
  const beds = new Map(
    plan.furniture
      .filter((f) => f.type === "BED")
      .map((f) => [(f.prefix ?? "") + "furniture@" + f.location.line, f]),
  );
  const prints = [];
  for (const bed of model.solids) {
    const spec = beds.get(bed.id);
    if (!spec || bed.footprint.length !== 4) continue;
    const [a, b, , foot] = bed.footprint;
    const vertical = a.x === b.x,
      u = vertical ? "y" : "x",
      v = vertical ? "x" : "y";
    const mid = (a[u] + b[u]) / 2,
      sign = Math.sign(foot[v] - a[v]);
    const width = Math.min(1420, Math.abs(b[u] - a[u]) * 0.72);
    if (width < 580) continue;
    const left = mid - width / 2 - 30,
      right = mid + width / 2 + 30;
    const run = runs.find(
      (r) =>
        r.room.name === spec.room &&
        (r.room.roomType === "BEDROOM" ||
          (!r.room.roomType &&
            plan.rooms.some(
              (parent) =>
                parent.prefix === r.room.prefix &&
                parent.storey === r.room.storey &&
                parent.roomType === "BEDROOM" &&
                parent.compound &&
                parent.compound === r.room.compound,
            ))) &&
        r.storey === bed.storey &&
        r.vertical === vertical &&
        r.sign === sign &&
        Math.abs(r.face - a[v]) < 90 &&
        left > r.start + 90 &&
        right < r.end - 90,
    );
    if (!run || run.holes.some((h) => left < h.b + 110 && right > h.a - 110))
      continue;
    const { face, storey, floor, room } = run;
    const ceiling =
      floor +
      (room.roomHeight ?? model.storeys[storey].height) -
      SLAB_THICKNESS;
    const bottom = floor + 1380,
      top = bottom + width / 2 + 60;
    if (top > ceiling - 215) continue;
    const low = Math.min(face, face + 145 * sign),
      high = Math.max(face, face + 145 * sign);
    const mount = vertical
      ? rectangle(low, left, high, right)
      : rectangle(left, low, right, high);
    if (
      model.solids.some((s) => {
        if (
          s.storey !== storey ||
          s === bed ||
          s.bottom > top + 60 ||
          s.kind === "wall"
        )
          return false;
        if (s.top < bottom - 60 && !s.parts?.some((p) => p.top >= bottom - 60))
          return false;
        // Terrace roof outlines can wrap around the room. Test the actual
        // soffit triangles, since the low eave may be several metres away.
        if (s.kind === "roof" && s.surfaces) {
          for (const face of s.surfaces) {
            if (face.material !== "soffit") continue;
            const p = face.positions;
            for (let j = 0; j < p.length; j += 9) {
              if (Math.min(p[j + 2], p[j + 5], p[j + 8]) > top + 60) continue;
              const tri = [j, j + 3, j + 6].map((k) => ({
                x: p[k],
                y: p[k + 1],
              }));
              if (area(clipConvex(tri, mount)) > 0) return true;
            }
          }
          return false;
        }
        const side = s.footprint.map((p) => sign * (p[v] - face)),
          span = s.footprint.map((p) => p[u]);
        return (
          Math.min(...side) < 145 &&
          Math.max(...side) > 0 &&
          Math.min(...span) < right + 45 &&
          Math.max(...span) > left - 45
        );
      })
    )
      continue;
    const line = face + sign * 2;
    prints.push({
      x: (vertical ? line : mid) / 1000,
      y: (vertical ? mid : line) / 1000,
      z: (bottom + top) / 2000,
      w: width / 1000,
      angle: vertical ? (sign * Math.PI) / 2 : sign === 1 ? Math.PI : 0,
      storey,
      bed: bed.id,
    });
  }
  return prints;
}

// Hang prints only on continuous wall spans clear of openings and tall furniture.
function galleryLayout(plan, model, rooms) {
  const art = [];
  const runs = wallRuns(plan, model);
  for (const room of rooms) {
    let best;
    for (const run of runs.filter((r) => r.room === room)) {
      const { vertical, sign, face, storey, start, end } = run;
      const floor = room.floor ?? model.storeys[storey].elevation;
      if ((room.roomHeight ?? model.storeys[storey].height) < 2250) continue;
      const holes = [...run.holes];
      for (const s of model.solids) {
        if (
          s.storey !== storey ||
          (s.top < floor + 970 &&
            !s.parts?.some((p) => p.top >= floor + 970)) ||
          s.bottom > floor + 2150 ||
          !s.id.includes("furniture@")
        )
          continue;
        const d = s.footprint.map(
          (p) => sign * ((vertical ? p.x : p.y) - face),
        );
        if (Math.min(...d) > 200 || Math.max(...d) < 0) continue;
        const u = s.footprint.map((p) => (vertical ? p.y : p.x));
        holes.push({ a: Math.min(...u), b: Math.max(...u) });
      }
      let cursor = start;
      for (const h of [
        ...holes.sort((a, b) => a.a - b.a),
        { a: end, b: end },
      ]) {
        const span = Math.min(end, h.a) - cursor;
        if (span >= 1000 && (!best || span > best.span))
          best = {
            span,
            mid: cursor + span / 2,
            vertical,
            sign,
            face,
            storey,
            floor,
          };
        cursor = Math.max(cursor, h.b);
      }
    }
    if (!best) continue;
    const { span, mid, vertical, sign, face, storey, floor } = best;
    const count = Math.min(3, Math.floor((span - 100) / 900));
    for (let i = 0; i < count; i++) {
      const u = mid + (i - (count - 1) / 2) * 900,
        v = face + sign * 22;
      art.push({
        x: (vertical ? v : u) / 1000,
        y: (vertical ? u : v) / 1000,
        z: (floor + 1560) / 1000,
        w: 0.68,
        angle: vertical ? (sign * Math.PI) / 2 : sign === 1 ? Math.PI : 0,
        storey,
      });
    }
  }
  return art.concat(bedroomLayout(plan, model, runs));
}
export function diningDecor(style, lighting, decor, artwork) {
  const root = new T.Group(),
    materials = new Map();
  const deco = style === "Art Deco",
    country = style === "Country";
  const [cream, green, clay, gold, ink] = palettes[style];
  function mat(key, color, options = {}) {
    if (materials.has(key)) return materials.get(key);
    const m = new T.MeshStandardMaterial({
      color,
      roughness: 0.76,
      ...options,
    });
    materials.set(key, m);
    return m;
  }
  function put(parent, geometry, material, x, y, z) {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  for (const item of decor.filter((d) => d.type === "rug")) {
    const rug = put(
      root,
      new T.BoxGeometry(item.width, item.depth, 0.012),
      materials.get("floor") ??
        mat("floor", "white", { map: textile(style), roughness: 1 }),
      ...item.position.toArray(),
    );
    rug.rotation.z = item.angle;
    rug.userData.storey = item.storey;
    rug.castShadow = false;
  }
  const trim = mat("trim", deco ? gold : country ? "#845335" : ink, {
    metalness: deco ? 0.52 : 0.06,
    roughness: 0.38,
  });
  const mount = mat("mat", cream);
  for (const [index, { x, y, z, w, angle, storey, bed }] of artwork.entries()) {
    const i = index % 3;
    const frame = new T.Group();
    frame.position.set(x, y, z);
    frame.rotation.z = angle;
    frame.userData.storey = storey;
    root.add(frame);
    const h = bed ? w / 2 : w * 1.375;
    const key = (bed ? "panorama" : "art") + i;
    put(
      frame,
      new T.BoxGeometry(w + 0.06, 0.043, h + 0.06),
      trim,
      0,
      -0.023,
      0,
    );
    put(
      frame,
      new T.BoxGeometry(w + 0.018, 0.01, h + 0.018),
      mount,
      0,
      -0.046,
      0,
    );
    const canvas = put(
      frame,
      new T.PlaneGeometry(w, h),
      materials.get(key) ??
        mat(key, "white", { map: bed ? panorama(style, i) : print(style, i) }),
      0,
      -0.052,
      0,
    );
    canvas.rotation.x = Math.PI / 2;
  }
  for (const item of decor.filter((d) => d.type === "bouquet")) {
    const bunch = new T.Group();
    root.add(bunch);
    bunch.position.copy(item.position);
    bunch.scale.setScalar(item.scale);
    bunch.userData.storey = item.storey;
    const profile = deco
      ? [
          [0, 0],
          [0.085, 0],
          [0.085, 0.02],
          [0.06, 0.026],
          [0.1, 0.16],
          [0.1, 0.18],
          [0.056, 0.207],
          [0.056, 0.235],
        ]
      : country
        ? [
            [0, 0],
            [0.069, 0],
            [0.104, 0.064],
            [0.102, 0.118],
            [0.066, 0.174],
            [0.047, 0.18],
            [0.05, 0.202],
            [0.058, 0.207],
          ]
        : [
            [0, 0],
            [0.062, 0],
            [0.094, 0.046],
            [0.096, 0.116],
            [0.078, 0.172],
            [0.04, 0.2],
            [0.04, 0.245],
          ];
    const vase = new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      deco ? 12 : 40,
    );
    vase.rotateX(Math.PI / 2);
    put(
      bunch,
      vase,
      mat("ceramic", deco ? green : country ? cream : clay, {
        roughness: 0.29,
        flatShading: deco,
        side: T.DoubleSide,
      }),
      0,
      0,
      0,
    );
    const [radius, height] = profile.at(-1);
    put(bunch, new T.TorusGeometry(radius, 0.005, 8, 40), trim, 0, 0, height);
    const petals = [];
    function bud(p, axis, r, length, color) {
      const q = new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 0, 1),
        axis.clone().normalize(),
      );
      petals.push([
        new T.Matrix4().compose(p, q, new T.Vector3(r, r * 0.72, length)),
        new T.Color(color),
      ]);
    }
    const up = new T.Vector3(0, 0, 1);
    const count = deco ? 11 : country ? 17 : 7;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4,
        f = Math.sqrt(i / count);
      const radial = new T.Vector3(Math.cos(a), Math.sin(a), 0);
      const center = radial
        .clone()
        .multiplyScalar(f * (country ? 0.215 : 0.165));
      center.z = height + 0.29 - f * 0.148 + 0.044 * Math.sin(i * 7);
      const base = new T.Vector3(0, 0, height - 0.055);
      const stem = center.clone().sub(base);
      bud(
        base.clone().lerp(center, 0.5),
        stem,
        0.004,
        stem.length() * 0.54,
        "#36613b",
      );
      const leaf = radial
        .clone()
        .multiplyScalar(0.077)
        .addScaledVector(up, 0.058);
      bud(
        base.clone().lerp(center, 0.47).add(leaf),
        leaf,
        0.026,
        0.104,
        i % 2 ? "#466f3b" : "#72904a",
      );
      const axis = radial
        .clone()
        .multiplyScalar(f)
        .addScaledVector(up, 0.58)
        .normalize();
      const tangent = new T.Vector3(-radial.y, radial.x, 0);
      const bitangent = new T.Vector3().crossVectors(axis, tangent);
      const color = country
        ? [cream, "#edb342", "#e57247"][i % 3]
        : deco
          ? [cream, "#e88c83", "#c65056"][i % 3]
          : i % 2
            ? "#fff2d6"
            : "#fc9057";
      const n = deco ? 15 : country ? 9 : 6;
      for (let j = 0; j < n; j++) {
        const theta = (j * tau) / n;
        const dir = tangent
          .clone()
          .multiplyScalar(Math.cos(theta))
          .addScaledVector(bitangent, Math.sin(theta));
        const p = center
          .clone()
          .addScaledVector(dir, country ? 0.023 : 0.019)
          .addScaledVector(axis, 0.012);
        dir.addScaledVector(axis, country ? 0.16 : deco ? 0.55 : 1.6);
        bud(p, dir, country ? 0.012 : 0.021, country ? 0.024 : 0.032, color);
      }
      bud(
        center.clone().addScaledVector(axis, 0.021),
        axis,
        0.014,
        0.013,
        gold,
      );
    }
    const flowers = new T.InstancedMesh(
      new T.SphereGeometry(1, 10, 7),
      mat("petals", "white"),
      petals.length,
    );
    petals.forEach(([m, c], i) => {
      flowers.setMatrixAt(i, m);
      flowers.setColorAt(i, c);
    });
    flowers.castShadow = true;
    flowers.receiveShadow = true;
    bunch.add(flowers);
  }
  lightMaterials(materials, lighting);
  root.dispose = () => {
    root.removeFromParent();
    root.traverse((o) => {
      o.geometry?.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    for (const m of materials.values()) {
      m.map?.dispose();
      m.dispose();
    }
  };
  return root;
}

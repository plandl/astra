import { recline } from "./lounger.js";
import { carportFrame, isCarport } from "./roof-joinery.js";
import { rainwater } from "./rainwater.js";
import { fenceParts } from "./garden.js";
import { flowerParts } from "./flowers.js";
import { shrubParts } from "./shrubs.js";
import { furnitureParts } from "./furniture.js";
import {
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Mesh,
  Path,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import {
  hash,
  planarUvs,
  prism,
  shaped,
  triangles,
} from "../node_modules/@plandl/3d/dist/mesh.js";
import { PLANT_ROLES, NO_SHADOW, SEE_THROUGH } from "./catalog.js";
import {
  chimneySections,
  isChimneyBreast,
  isStack,
  stackParts,
} from "./chimney.js";

// A carport, pool or open pavilion can also have a compiled plan. Only
// buildings with enclosed rooms belong in the exploded house diagram.
export function houseNames(plan) {
  return new Set(
    plan?.plans
      ?.filter((p) => p.plan.rooms.some((r) => r.type === "ROOM"))
      .map((p) => p.name),
  );
}

export function isSiteObject(s, buildings) {
  return !!buildings?.size && !buildings.has(s.id.split("/")[0]);
}

// Spin a front-facing profile about the part's depth axis. Keep the curved
// normals in the same material and storey batches as the rest of the fixture.
function lathe(part, group) {
  const [a, , c, d] = part.footprint;
  const geometry = new LatheGeometry(part.form.profile, 64);
  geometry.rotateZ(Math.atan2(a.x - d.x, d.y - a.y));
  const x = (a.x + c.x) / 2,
    y = (a.y + c.y) / 2,
    z = (part.bottom + part.top) / 2;
  appendGeometry(geometry, group, x, y, z);
}

function appendGeometry(geometry, group, x = 0, y = 0, z = 0) {
  const { position, normal } = geometry.attributes;
  for (let j = 0; j < (geometry.index?.count ?? position.count); j++) {
    const i = geometry.index ? geometry.index.getX(j) : j;
    group.positions.push(
      (x + position.getX(i)) / 1000,
      (y + position.getY(i)) / 1000,
      (z + position.getZ(i)) / 1000,
    );
    group.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
  }
  geometry.dispose();
}

// Batch by cut plane and finish. All dimensions enter in millimetres.
// The PlanDL shape tessellators output metres in a right-handed Z-up world.
export function batches(model, style, trackPieces = false, buildings) {
  const groups = new Map();
  for (const [index, s] of model.solids.entries()) {
    // Modern blinds have a track in the reveal instead of a wall-mounted rod.
    if (s.curtainTrack && style === "Modern") continue;
    if (
      model.rainwaterOnly &&
      s.kind === "roof" &&
      !s.surfaces &&
      !isCarport(s)
    )
      continue;
    if (s.open && s.parts && s.grip) continue;
    const fence = s.id.startsWith("fence:");
    const stack = isStack(s);
    const site = isSiteObject(s, buildings);
    function layer(material, part) {
      const phase = s.visualFootprint
        ? "backdrop"
        : fence
          ? "fence"
          : s.ceiling
            ? "roof"
            : ["furniture", "curtain", "mat"].includes(s.kind)
              ? "furnish"
              : s.kind === "slab"
                ? "base"
                : "shell";
      const vehicle = s.material === "car" ? s.id : undefined;
      const drainage = !!part?.rainwater;
      const key = [
        s.storey,
        phase,
        material,
        site,
        vehicle,
        stack,
        drainage,
      ].join("/");
      if (!groups.has(key))
        groups.set(key, {
          material,
          rainwater: drainage,
          stack,
          phase,
          site,
          vehicle,
          storey: s.storey,
          ceiling: !!s.ceiling,
          positions: [],
          normals: [],
          charts: [],
          plants: [],
        });
      const batch = groups.get(key);
      // Retain the start of each part in the demo's non-indexed buffers.
      // No extra draw calls or duplicate geometry in the completed house.
      if (trackPieces) {
        const pieces = (batch.pieces ??= []);
        const last = pieces.at(-1);
        if (last?.solid !== s || last.part !== part)
          pieces.push({ solid: s, part, start: batch.positions.length });
      }
      return batch;
    }
    if (style && isCarport(s)) {
      for (const part of carportFrame(
        s,
        model.context ?? model.solids,
        style,
      )) {
        triangles(
          layer(part.material, { ...part, rainwater: true }),
          part.positions,
        );
      }
      if (model.rainwaterOnly && !s.surfaces) continue;
    }
    if (stack && style) {
      for (const p of stackParts(s, style)) {
        const sink = layer(p.material, p);
        prism(p.footprint, p.bottom, p.top, { caps: sink, sides: sink });
      }
    } else if (
      fence &&
      s.kind === "railing" &&
      style &&
      s.footprint.length === 4
    ) {
      for (const p of fenceParts(s, style)) {
        const sink = layer(p.material);
        prism(p.footprint, p.bottom, p.top, { caps: sink, sides: sink });
      }
    } else if (s.parts) {
      const parts =
        style && s.fitting === "BUSH"
          ? shrubParts(s)
          : style && s.fitting === "FLOWERS"
            ? flowerParts(s, style)
            : furnitureParts(s, style);
      for (const [j, p] of parts.entries()) {
        const group = layer(p.material, p),
          start = group.positions.length;
        if (p.form?.shape === "lathe") {
          lathe(p, group);
          continue;
        }
        if (p.form?.shape === "hose") {
          const curve = new CatmullRomCurve3(
            p.form.knots.map(({ x, y, z }) => new Vector3(x, y, z)),
          );
          appendGeometry(
            new TubeGeometry(
              curve,
              32,
              p.form.radius ?? 7,
              p.form.radius ? 12 : 8,
            ),
            group,
          );
          continue;
        }
        if (p.form?.shape === "rim") {
          const path = (points) => points.map(({ x, y }) => new Vector2(x, y));
          const outline = new Shape(path(p.footprint));
          outline.holes.push(new Path(path(p.form.hole)));
          const g = new ExtrudeGeometry(outline, {
            depth: p.top - p.bottom,
            bevelEnabled: false,
          });
          appendGeometry(g, group, 0, 0, p.bottom);
          continue;
        }
        if (p.faces) triangles(group, p.faces);
        else
          shaped(
            p.footprint,
            p.bottom,
            p.top,
            p.form,
            group,
            Math.floor(hash(index, j) * 100000),
          );
        if (p.hinge) recline(group, start, p.hinge);
        if (!PLANT_ROLES[p.material]) continue;
        const t = p.plant;
        const attr = t
          ? [
              t.x / 1000,
              t.y / 1000,
              t.z / 1000,
              t.kind + Math.min(0.9999, t.seed),
            ]
          : [0, 0, 0, -1];
        for (let i = start; i < group.positions.length; i += 3)
          group.plants.push(...attr);
      }
    } else if (s.surfaces) {
      if (s.kind === "roof" && style) {
        for (const { positions, ...part } of rainwater(
          s,
          model.context ?? model.solids,
          style,
        )) {
          triangles(layer(part.material, part), positions);
        }
        if (model.rainwaterOnly) continue;
      }
      for (const face of s.displaySurfaces ?? s.surfaces) {
        const group = layer(face.material, face.vault ? face : undefined),
          offset = (group.positions.length / 3) * 2;
        const uv = triangles(group, face.positions, face.uvs);
        if (face.uvs) group.charts.push({ offset, uv });
      }
    } else {
      const side = (a, b) => {
        const near = (m) =>
          Math.hypot(m.x - (a.x + b.x) / 2, m.y - (a.y + b.y) / 2) < 1;
        if (s.lining && s.lined?.some(near)) return layer(s.lining);
        if (s.inside && !s.outdoors?.some(near)) return layer(s.inside);
        return layer(s.sides ?? s.material);
      };
      const discard = { positions: [], normals: [] };
      if (s.regions) {
        for (const [key, polys] of Object.entries(s.regions))
          for (const poly of polys)
            prism(poly, s.bottom, s.top, {
              caps: discard,
              sides: discard,
              top: layer(key === "tiles" ? "tile" : "floor"),
            });
      }
      const faces = {
        caps: layer(s.material),
        sides: side,
        top: s.regions ? discard : s.finish ? layer(s.finish) : undefined,
        bottom: s.under ? layer(s.under) : undefined,
      };
      if (isChimneyBreast(s)) {
        for (const part of chimneySections(s, model.solids))
          prism(part.footprint, part.bottom, part.top, faces);
      } else prism(s.visualFootprint ?? s.footprint, s.bottom, s.top, faces);
    }
  }
  return [...groups.values()].filter((g) => g.positions.length);
}

export function meshFor(materials, key, data) {
  const g = new BufferGeometry();
  const uv = planarUvs(data.positions, data.normals);
  for (const chart of data.charts ?? []) uv.set(chart.uv, chart.offset);
  for (const [name, values, size] of [
    ["position", data.positions, 3],
    ["normal", data.normals, 3],
    ["uv", uv, 2],
  ])
    g.setAttribute(name, new Float32BufferAttribute(values, size));
  const mesh = new Mesh(g, materials.get(key));
  mesh.userData.material = key;
  mesh.castShadow = !NO_SHADOW.has(key);
  mesh.receiveShadow = !SEE_THROUGH.has(key);
  return mesh;
}

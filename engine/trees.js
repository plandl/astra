import { dropsLeaves } from "./tree-regions.js";
import { blossomSpray, canopy } from "./foliage.js";
import * as T from "three";
import { treeType } from "@plandl/core/geometry";

export function treeSpecs(plan, model) {
  const byId = new Map(model.solids.map((s) => [s.id, s]));
  const trees = [];
  for (const item of plan.furniture) {
    if (item.type !== "TREE") continue;
    const id = (item.prefix ?? "") + "furniture@" + item.location.line;
    const crown = byId.get(id),
      base = byId.get(id + ":trunk");
    if (!base || !crown) continue;
    const xs = crown.footprint.map((p) => p.x),
      ys = crown.footprint.map((p) => p.y);
    trees.push({
      id,
      storey: base.storey,
      x: (Math.min(...xs) + Math.max(...xs)) / 2000,
      y: (Math.min(...ys) + Math.max(...ys)) / 2000,
      z: base.bottom / 1000,
      r: (Math.max(...xs) - Math.min(...xs)) / 2000,
      h: (crown.top - base.bottom) / 1000,
      base: (crown.bottom - base.bottom) / 1000,
      type: treeType(item),
    });
  }
  return trees;
}

// The alpha mask is a spray of individual leaves. Mipmaps keep the distant
// silhouette soft and the same cutout also casts the sun shadow.
function spray(needle) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  function stem(x, y, u, v, width) {
    c.strokeStyle = "#8c8963";
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  stem(128, 256, 128, 12, 4);
  for (let i = 0; i < 16; i++) {
    const sign = i % 2 ? 1 : -1,
      y = 246 - 14 * i,
      w = (0.37 + 0.63 * Math.sin(i * 0.21)) * 92 * sign;
    stem(128, y, 128 + w, y - 45, 2);
    for (let j = 1; j <= 15; j++) {
      const t = j / 16;
      c.fillStyle = ["#c2d091", "#f7f6c0", "#abb784", "#e4ebbb"][j % 4];
      c.beginPath();
      c.ellipse(
        128 + t * w,
        y - 45 * t,
        needle ? 2.4 : 7,
        needle ? 18 : 14,
        sign * (j % 2 ? 0.22 : 1.4),
        0,
        2 * Math.PI,
      );
      c.fill();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
const up = new T.Vector3(0, 0, 1);
const taper = 0.48;

// Place the bulb on the stem just drawn, in its unit cylinder coordinates.
// The seven-sided trunk narrows towards the top. Leave the lens exposed.
function bulb(bulbs, stem, t, angle) {
  const r = 0.95 * (1 - (1 - taper) * t) + 0.012 / stem.scale.x;
  const p = new T.Vector3(
    r * Math.cos(angle),
    r * Math.sin(angle),
    t - 0.5,
  ).applyMatrix4(stem.matrix);
  bulbs.push(p.x * 1000, p.y * 1000, p.z * 1000);
}

export function grove(trees, style, context) {
  const compact = context === "plot";
  const group = new T.Group(),
    batches = new Map(),
    dummy = new T.Object3D();
  const leafTypes = [],
    flowerTypes = [],
    updates = [];
  const gardenLights = (group.userData.gardenLights = []);
  let root;
  function add(key, p, q, w, h, color, roll = 0) {
    const dir = q.clone().sub(p);
    dummy.position.lerpVectors(p, q, 0.5);
    dummy.quaternion.setFromUnitVectors(up, dir.clone().normalize());
    dummy.rotateZ(roll);
    dummy.scale.set(w, h, dir.length());
    dummy.updateMatrix();
    if (!batches.has(key)) batches.set(key, []);
    const items = batches.get(key);
    if (context && items.roots?.at(-1)?.tree !== root)
      (items.roots ??= []).push({ tree: root, start: items.length });
    items.push([dummy.matrix.clone(), new T.Color(color)]);
  }
  for (root of trees) {
    const { x, y, z, h, r, base, type } = root;
    let seed = Math.round(x * 99991 + y * 3347 + h * 359);
    const rand = () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const birch = type === "BIRCH",
      cypress = type === "CYPRESS",
      umbrella = type === "PINE",
      pine = type === "CONIFER" || cypress || umbrella,
      palm = type === "PALM";
    const bark = birch ? 0xded9c8 : palm ? 0x937054 : 0x604935;
    const green = cypress
      ? 0x274734
      : umbrella
        ? 0x607b3c
        : type === "EVERGREEN"
          ? 0x387844
          : pine
            ? 0x38604c
            : palm
              ? 0x659140
              : birch
                ? 0x94b858
                : type === "FRUIT"
                  ? 0x699448
                  : style === "Country"
                    ? 0x7b993f
                    : style === "Modern"
                      ? 0x578247
                      : 0x417354;
    const at = (a, d, v) =>
      new T.Vector3(x + Math.cos(a) * d, y + Math.sin(a) * d, z + v);
    const stem = (p, q, d) => add("wood", p, q, d, d, bark);
    const thick = Math.min(0.21, h * (birch ? 0.013 : 0.023));
    const depth = h - base;
    const trunk = at(0, 0, base + (palm ? depth * 0.42 : 0));
    // Only declared garden trees receive lights. Conifers retain the
    // compiler's coloured spiral and star. The other trees lose their
    // foliage in winter or have fronds that follow the individual stems.
    const bulbs = !context && !pine ? [] : null;
    stem(at(0, 0, 0), trunk, thick);
    if (bulbs) {
      gardenLights.push({ kind: "garden", storey: root.storey, bulbs });
      const height = trunk.z - z;
      for (let i = 0; 0.4 + i * 0.095 < height; i++)
        bulb(bulbs, dummy, (0.4 + i * 0.095) / height, i * 0.95);
    }
    if (!palm) stem(trunk, at(0, 0, h - 0.12), thick * 0.53);
    // Plot trees share the demo's silhouette and leaf cards, with fewer
    // branches and open-ended stems at neighbourhood distances.
    const n = pine ? (compact ? 48 : 76) : palm ? 20 : 24;
    for (let i = 0; i < n; i++) {
      const t = i / n,
        a = i * 2.4 + rand() * 0.48;
      const arch = Math.sqrt(1 - (2 * t - 1) ** 2);
      const reach = cypress
        ? 0.43 * arch ** 0.65
        : umbrella
          ? Math.sqrt(1 - t)
          : birch
            ? 0.72 * arch
            : pine
              ? (1 - t) * 0.97
              : palm
                ? 1 - 0.66 * t
                : arch * (type === "FRUIT" ? 0.96 : 0.83);
      const origin = at(
        0,
        0,
        base + depth * (palm ? 0.42 : pine ? t : t * 0.74),
      );
      const tip = at(
        a,
        r * reach * (0.74 + rand() * 0.24),
        base +
          depth *
            (umbrella
              ? 0.64 + t * 0.3
              : pine
                ? t * 0.92
                : palm
                  ? 0.1 + t * 0.85
                  : 0.14 + t * 0.69),
      );
      const elbow = origin.clone().lerp(tip, 0.48);
      elbow.z += (palm ? 0.31 : pine ? -0.025 : 0.045) * depth;
      stem(origin, elbow, thick * (pine ? 0.18 : 0.34));
      stem(elbow, tip, thick * 0.16);
      if (bulbs) {
        const nLights = Math.ceil(elbow.distanceTo(tip) / 0.4);
        for (let k = 0; k < nLights; k++)
          bulb(bulbs, dummy, (k + 0.8) / nLights, a);
      }
      const count = pine ? 9 : palm ? 10 : context ? 8 : 24;
      for (let j = 0; j < count; j++) {
        const k = j / count,
          b = a + rand() * 2.6 - 1.3;
        const start = palm
          ? k < 0.4
            ? origin.clone().lerp(elbow, k / 0.4)
            : elbow.clone().lerp(tip, (k - 0.4) / 0.6)
          : elbow.clone().lerp(tip, k);
        const size = cypress
          ? r * 0.35 * (1 - t * 0.55)
          : umbrella
            ? r * 0.54
            : pine
              ? Math.min(r * 0.8, depth * 0.2) * (1 - t * 0.69)
              : palm
                ? r * 0.43
                : Math.min(r * 0.55, depth * 0.37);
        const end = start
          .clone()
          .add(
            new T.Vector3(
              Math.cos(b),
              Math.sin(b),
              pine ? 0.65 : palm ? -0.28 : rand() * 1.85 - 0.45,
            ).multiplyScalar(size * (0.45 + 0.55 * rand())),
          );
        const radial = Math.hypot(end.x - x, end.y - y);
        if (radial > r) {
          end.x = x + ((end.x - x) * r) / radial;
          end.y = y + ((end.y - y) * r) / radial;
        }
        end.z = T.MathUtils.clamp(end.z, z + base, z + h);
        if (j % 4 === 0 && !pine && !palm) stem(start, end, thick * 0.079);
        const tint = new T.Color(green).multiplyScalar(
          (0.65 + rand() * 0.63) * (0.75 + t * 0.5),
        );
        const roll = rand() * Math.PI;
        add(
          pine
            ? "needles"
            : palm
              ? "fronds"
              : type === "EVERGREEN"
                ? "evergreen"
                : "leaves",
          start,
          end,
          size * (context ? 1.2 : 0.83),
          1,
          tint,
          roll,
        );
        if (dropsLeaves(type)) leafTypes.push(type);
        // Compiled fruit trees already carry PlanDL's blossom geometry.
        if (context && type === "FRUIT" && j % 2 === 0) {
          add(
            "blossoms",
            start,
            end,
            size * 0.88,
            1,
            j % 3 ? 0xffbfd6 : 0xffeced,
            roll,
          );
          flowerTypes.push(type);
        }
      }
    }
  }
  for (const [key, items] of batches) {
    const wood = key === "wood";
    const geo = wood
      ? new T.CylinderGeometry(
          taper,
          1,
          1,
          compact ? 5 : 7,
          1,
          compact,
        ).rotateX(Math.PI / 2)
      : new T.PlaneGeometry().rotateX(Math.PI / 2);
    const mat = new T.MeshStandardMaterial(
      wood
        ? { roughness: 1 }
        : {
            map:
              typeof document === "undefined"
                ? null
                : key === "blossoms"
                  ? blossomSpray()
                  : spray(key === "needles" || key === "fronds"),
            side: T.DoubleSide,
            alphaTest: 0.34,
            roughness: 1,
            emissive: 0x101907,
          },
    );
    const mesh = new T.InstancedMesh(geo, mat, items.length);
    mesh.name = key;
    if (context) mesh.userData.roots = items.roots;
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = !context;
    mesh.receiveShadow = true;
    if (key === "needles") {
      const frost = new T.Color(0xe4edf3);
      const tint = new T.Color();
      const greens = mesh.instanceColor.array.slice();
      let previous = 0;
      updates.push(({ snow }) => {
        if (previous === snow) return;
        previous = snow;
        for (let i = 0; i < mesh.count; i++) {
          const load = 0.14 + 0.66 * Math.max(0, Math.sin(i * 23.7));
          mesh.setColorAt(
            i,
            tint.fromArray(greens, i * 3).lerp(frost, snow * load),
          );
        }
        mesh.instanceColor.needsUpdate = true;
      });
    }
    if (key === "leaves") updates.push(canopy(mesh, leafTypes));
    if (key === "blossoms") updates.push(canopy(mesh, flowerTypes));
    group.add(mesh);
  }
  group.season = (s) => {
    for (const update of updates) update(s);
  };
  return group;
}

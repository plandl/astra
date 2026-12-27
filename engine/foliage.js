import * as T from "three";
import {
  autumnColour,
  clumpGrowth,
  clumpTurn,
  plantSeed,
  PLANT_KINDS,
} from "@plandl/3d";

// A flowering spray grows along the same branch axis as the leaf card.
export function blossomSpray() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  for (let i = 0; i < 46; i++) {
    const angle = 2.4 * i;
    const r = Math.sqrt((i + 0.5) / 46);
    const x = 128 + Math.cos(angle) * r * 111;
    const y = 128 + Math.sin(angle) * r * 111;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.fillStyle = ["#fff3f4", "#ffc6d9", "#ff9cbf", "#ffd6dd"][i % 4];
    for (let j = 0; j < 5; j++) {
      c.rotate(Math.PI * 0.4);
      c.beginPath();
      c.ellipse(0, 7, 5.5, 8, 0, 0, 2 * Math.PI);
      c.fill();
    }
    c.fillStyle = "#d55272";
    c.beginPath();
    c.arc(0, 0, 4.2, 0, 2 * Math.PI);
    c.fill();
    c.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Reuse the full-sized transforms for every date, including reverse seeks.
// Vary the timing by branch, so a crown thins gradually before it goes bare.
export function canopy(mesh, types) {
  const flowers = mesh.name === "blossoms";
  const rest = mesh.instanceMatrix.array.slice();
  const greens = mesh.instanceColor.array.slice();
  const fresh = new T.Color(0x9ac845);
  const color = new T.Color();
  const clumps = types.map((type, i) => {
    const j = i * 16;
    const seed = plantSeed(rest[j + 12] * 1000, rest[j + 13] * 1000, i);
    if (flowers) return { seed };
    const kind =
      type === "BIRCH"
        ? PLANT_KINDS.birch
        : type === "FRUIT"
          ? PLANT_KINDS.fruit
          : PLANT_KINDS.tree;
    const fall = new T.Color().setRGB(
      ...autumnColour(kind, seed),
      T.SRGBColorSpace,
    );
    return { seed, fall, fruit: type === "FRUIT" };
  });
  mesh.computeBoundingSphere();
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  mesh.userData.noAO = true;
  const keys = flowers ? ["blossom"] : ["blossom", "leaves", "turn", "fresh"];
  let last;
  return (s) => {
    if (last && keys.every((key) => s[key] === last[key])) return;
    last = s;
    mesh.visible = (flowers ? s.blossom : s.leaves) > 0;
    if (!mesh.visible) return;
    const matrices = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++) {
      const { seed, fall, fruit } = clumps[i];
      const fullness = flowers
        ? s.blossom
        : s.leaves * (fruit ? 1 - 0.7 * s.blossom : 1);
      const scale = clumpGrowth(fullness, seed);
      const start = i * 16;
      for (let j = start; j < start + 12; j++) matrices[j] = rest[j] * scale;
      if (!flowers) {
        color
          .fromArray(greens, i * 3)
          .lerp(fresh, s.fresh * (0.4 + seed * 0.45))
          .lerp(fall, clumpTurn(s.turn, seed));
        mesh.setColorAt(i, color);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (!flowers) mesh.instanceColor.needsUpdate = true;
  };
}

import { CanvasTexture, Vector3 } from "three";
import { furnitureParts } from "./furniture.js";
import { SEE_THROUGH } from "./catalog.js";

// Project each furniture part onto the room floor from each fixture. Packing
// the masks into one texture avoids drawing a cubemap per lamp every frame.
export function project(part, lamp, local) {
  const { point, floor } = lamp;
  const base = part.bottom / 1000;
  if (base >= point.z || part.top / 1000 <= floor) return [];
  const xy = part.footprint.map((p) =>
    new Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(local),
  );
  const b = lamp.bounds;
  if (!xy.some((p) => p.x >= b.x && p.x <= b.y && p.y >= b.z && p.y <= b.w))
    return [];
  const layer = (z) =>
    xy.map((p) => {
      const k = (point.z - floor) / Math.max(0.05, point.z - z);
      return [point.x + (p.x - point.x) * k, point.y + (p.y - point.y) * k];
    });
  const a = layer(base),
    c = layer(part.top / 1000);
  return [
    a,
    c,
    ...a.map((p, i) => {
      const j = (i + 1) % a.length;
      return [p, a[j], c[j], c[i]];
    }),
  ];
}

export function bakeShadows(v) {
  const atlas = document.createElement("canvas"),
    tile = document.createElement("canvas");
  const size = 256;
  tile.width = tile.height = size;
  atlas.width = 8 * size;
  atlas.height = 4 * size;
  const out = atlas.getContext("2d"),
    ctx = tile.getContext("2d");
  const furniture = v.model.solids
    .filter((s) => s.kind === "furniture" && s.parts?.length)
    .map((s) => ({
      storey: s.storey,
      parts: furnitureParts(s, v.styleName).map(
        (part) => v.furnitureMotion?.transform(s, part) ?? part,
      ),
    }));
  for (const [i, l] of v.lamps.entries()) {
    ctx.clearRect(0, 0, size, size);
    const b = l.bounds;
    const sx = size / (b.y - b.x),
      sy = size / (b.w - b.z);
    for (const item of furniture) {
      if (item.storey !== l.storey) continue;
      for (const part of item.parts) {
        if (SEE_THROUGH.has(part.material) || part.footprint.length < 3)
          continue;
        for (const poly of project(part, l, v.lighting.lampLocal.value)) {
          ctx.beginPath();
          for (const [x, y] of poly) ctx.lineTo((x - b.x) * sx, (y - b.z) * sy);
          ctx.fill();
        }
      }
    }
    out.save();
    const x = (i % 8) * size,
      y = Math.floor(i / 8) * size;
    out.beginPath();
    out.rect(x, y, size, size);
    out.clip();
    out.filter = "blur(" + Math.min(8, 0.045 * Math.min(sx, sy)) + "px)";
    out.drawImage(tile, x, y);
    out.restore();
  }
  const texture = new CanvasTexture(atlas);
  texture.flipY = false;
  const slot = v.lighting.floorShadow;
  slot.value?.dispose();
  slot.value = texture;
}

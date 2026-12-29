import { DataTexture, LinearFilter, RGFormat } from "three";

// Each light sees a little beyond its room. Shadow wedges come from the
// compiled wall faces, so merged rooms share their light and a real doorway
// leaves a pool of light on the far side. Both channels use the same UVs.
export const spill = 1.8;
const size = 160;

// Scan-convert convex polygons clipped to a tile. Pixel centres lie at half
// integers, as in the bilinear GPU sampler. Reuse the arrays between lamps.
function fill(mask, polygon) {
  const y = polygon.map((p) => p.y);
  const end = Math.min(size, Math.ceil(Math.max(...y) - 0.5));
  for (let j = Math.max(0, Math.ceil(Math.min(...y) - 0.5)); j < end; j++) {
    const scan = j + 0.5;
    let lo = size,
      hi = 0,
      a = polygon.at(-1);
    for (const b of polygon) {
      if (a.y > scan !== b.y > scan) {
        const x = a.x + ((b.x - a.x) * (scan - a.y)) / (b.y - a.y);
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      a = b;
    }
    if (lo < hi)
      mask.fill(
        255,
        j * size + Math.max(0, Math.ceil(lo - 0.5)),
        j * size + Math.min(size, Math.ceil(hi - 0.5)),
      );
  }
}

// A sliding box filter keeps the same cost for a broad ambient contact
// shadow near a skirting board and a narrow penumbra at the edge of a door.
function blur(src, dst, radius, xStep, yStep) {
  for (let j = 0; j < size; j++) {
    let sum = 0;
    const start = yStep * j;
    for (let k = 0; k < radius; k++) sum += src[start + k * xStep];
    for (let i = 0; i < size; i++) {
      if (i + radius < size) sum += src[start + (i + radius) * xStep];
      if (i > radius) sum -= src[start + (i - radius - 1) * xStep];
      dst[start + i * xStep] = sum / (radius * 2 + 1);
    }
  }
}

export function wallShadows(model, lamps, doors = []) {
  const width = 8 * size;
  const bytes = new Uint8Array(width * 4 * size * 2);
  const texture = new DataTexture(bytes, width, 4 * size, RGFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  const hard = new Uint8Array(size * size),
    contact = hard.slice(),
    scratch = hard.slice();
  const walls = model.solids.filter(
    (s) => s.kind === "wall" || s.kind === "post",
  );
  const panels = doors.filter(
    (d) =>
      d.solid.kind === "door" &&
      !d.solid.parts?.some((p) => p.material === "pane"),
  );
  const tiles = lamps.map((l, index) => {
    const { bounds: b, point } = l;
    const x0 = b.x - spill,
      y0 = b.z - spill;
    const sx = size / (b.y + spill - x0),
      sy = size / (b.w + spill - y0);
    const near = (s) =>
      s.storey === l.storey &&
      s.top > l.floor * 1000 + 450 &&
      s.bottom < l.floor * 1000 + 500 &&
      !s.footprint.every((p) => p.x < x0 * 1000) &&
      !s.footprint.every((p) => p.x > (b.y + spill) * 1000) &&
      !s.footprint.every((p) => p.y < y0 * 1000) &&
      !s.footprint.every((p) => p.y > (b.w + spill) * 1000);
    const pixels = (s) =>
      s.footprint.map((p) => ({
        x: (p.x / 1000 - x0) * sx,
        y: (p.y / 1000 - y0) * sy,
      }));
    const solids = walls.filter(near).map(pixels);
    const leaves = panels
      .filter((d) => near(d.solid))
      .map((d) => ({ door: d, polygon: pixels(d.solid) }));
    const x = (point.x - x0) * sx,
      y = (point.y - y0) * sy;
    function block(poly) {
      fill(contact, poly);
      fill(hard, poly);
      const far = poly.map((p) => ({
        x: x + 128 * (p.x - x),
        y: y + 128 * (p.y - y),
      }));
      for (let i = 0; i < poly.length; i++) {
        const k = (i + 1) % poly.length;
        fill(hard, [poly[i], poly[k], far[k], far[i]]);
      }
    }
    function bake() {
      hard.fill(0);
      contact.fill(0);
      for (const poly of solids) block(poly);
      for (const leaf of leaves) {
        leaf.closed = leaf.door.openness < 0.45;
        if (leaf.closed) block(leaf.polygon);
      }
      for (const [data, r] of [
        [hard, 0.037],
        [contact, 0.125],
        [contact, 0.125],
      ]) {
        blur(data, scratch, Math.max(1, Math.round(r * sx)), 1, size);
        blur(scratch, data, Math.max(1, Math.round(r * sy)), size, 1);
      }
      const base = (index % 8) * size + Math.floor(index / 8) * size * width;
      for (let i = 0; i < hard.length; i++) {
        const k = 2 * (base + (i % size) + Math.floor(i / size) * width);
        bytes[k] = 255 - hard[i];
        bytes[k + 1] = contact[i];
      }
      texture.needsUpdate = true;
    }
    bake();
    return () => {
      if (leaves.some((l) => l.closed !== l.door.openness < 0.45)) bake();
    };
  });
  // Changes in the clock, finishes or furniture don't affect the wall mask.
  texture.updateDoors = () => {
    for (const refresh of tiles) refresh();
  };
  return texture;
}

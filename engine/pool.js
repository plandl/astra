import * as T from "three";

// Periodic distorted wave ridges and a fine submerged mosaic. World UVs
// keep seams continuous across the compiler's separate slabs.
export function poolMap(water) {
  const n = 512,
    c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d"),
    image = g.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (2 * Math.PI * i) / n,
        y = (2 * Math.PI * j) / n;
      const u =
          x + 0.11 * Math.sin(3 * y + x) + 0.044 * Math.sin(7 * y - 4 * x),
        v = y + 0.12 * Math.cos(3 * x - y) + 0.047 * Math.cos(6 * x + 4 * y);
      const ripple =
        Math.sin(5 * u + 4 * v) +
        Math.cos(7 * v - 2 * u) +
        0.53 * Math.sin(11 * u - 3 * v) +
        0.34 * Math.cos(18 * u + 7 * v) +
        0.22 * Math.sin(23 * v - 9 * u);
      const light = Math.exp(-11 * ripple * ripple);
      const shade = water
        ? 184 +
          light * 28 +
          8 * ripple +
          (i % 16 === 0 || j % 16 === 0 ? 12 : 0)
        : i % 128 < 2 || j % 128 < 2
          ? 151
          : 222 + 8 * Math.sin(3 * u + v) + 5 * Math.sin(83 * x + 77 * y);
      const k = 4 * (j * n + i);
      image.data.set([shade, shade, shade, 255], k);
    }
  g.putImageData(image, 0, 0);
  const map = new T.CanvasTexture(c);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(water ? 1 / 1.76 : 1 / 2.4);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
export function poolColors(style) {
  const [deck, coping, water] =
    style === "Modern"
      ? ["#dddcd1", "#f8f6ed", "#52d9ed"]
      : style === "Art Deco"
        ? ["#e3d7ba", "#215353", "#38ccbf"]
        : ["#d4ad83", "#ffe0b3", "#66d1d3"];
  return { deck, coping, water };
}

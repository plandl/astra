import * as T from "three";
import { coverGrid } from "@plandl/3d";

// The same polygon rasterizer used for precipitation also works for the
// snow bed. Use two heights to distinguish lawn from hardscape and cover.
// It clips irregular lots and all the triangular cuts around path junctions.
function snowField({ model, plan, garden }) {
  const { min, max } = model.bounds;
  const plot = plan?.plot;
  const x0 = plot?.bounds.minX ?? min.x - 6500;
  const y0 = plot?.bounds.minY ?? min.y - 7100;
  const x1 = plot?.bounds.maxX ?? max.x + 6500;
  const y1 = plot?.bounds.maxY ?? max.y + 6500;
  const mask = [];
  const lawn = 1000,
    covered = 2000;
  if (!plot) {
    mask.push({
      bottom: lawn,
      footprint: [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
    });
    garden?.updateWorldMatrix(true, false);
    for (const slab of garden?.userData.paving ?? []) {
      // Include the narrow joints between stepping stones.
      const footprint = [0, 1, 3, 2].map((i) => {
        const p = new T.Vector3((i & 1) - 0.5, ((i >> 1) - 0.5) * 1.12, 0.5)
          .applyMatrix4(slab)
          .applyMatrix4(garden.matrixWorld);
        return { x: p.x * 1000, y: p.y * 1000 };
      });
      mask.push({ bottom: covered, footprint });
    }
  }
  for (const s of model.solids) {
    if (s.id.startsWith("plot:") && s.material === "lawn")
      mask.push({ bottom: lawn, footprint: s.footprint });
    else if (
      ["slab", "roof", "carport-roof", "wall"].includes(s.kind) ||
      s.material === "water"
    )
      mask.push({ bottom: covered, footprint: s.footprint, holes: s.holes });
  }
  const grid = coverGrid(
    mask,
    { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } },
    288,
    125,
  );
  const { width: w, height: h, data } = grid;
  // Two sweeps approximate the distance from each snowy point to the
  // nearest path, wall or fence. Do not bank up along internal lawn seams.
  for (let i = 0; i < data.length; i++)
    data[i] = data[i] === lawn / 1000 ? Infinity : 0;
  for (const sign of [1, -1]) {
    for (let row = 1; row < h - 1; row++) {
      const y = sign > 0 ? row : h - 1 - row;
      for (let col = 1; col < w - 1; col++) {
        const x = sign > 0 ? col : w - 1 - col;
        const i = y * w + x,
          prev = i - sign * w;
        data[i] = Math.min(
          data[i],
          1 + Math.min(data[i - sign], data[prev]),
          Math.SQRT2 + Math.min(data[prev - 1], data[prev + 1]),
        );
      }
    }
  }
  return grid;
}

// A single indexed surface per model, created only when a winter storm
// is selected. Never change PlanDL's walking, collision or gate geometry.
export function snowBanks(viewer) {
  const { minX, minY, width: w, sizeX, data } = snowField(viewer);
  const step = sizeX / w;
  const points = [],
    colors = [],
    triangles = [];
  const { smoothstep } = T.MathUtils;
  for (let i = 0; i < data.length; i++) {
    const x = minX + ((i % w) + 0.5) * step,
      y = minY + (Math.floor(i / w) + 0.5) * step;
    const distance = (data[i] - 1) * step;
    const wave =
      0.5 +
      0.24 * Math.sin(1.7 * x + 0.86 * y) +
      0.18 * Math.cos(2.1 * y - 0.58 * x) +
      0.08 * Math.cos(5 * x + 3 * y);
    const lip =
      smoothstep(distance, 0, 0.38) * (1 - smoothstep(distance, 0.39, 1.35));
    const depth =
      (0.12 + 0.13 * wave) * smoothstep(distance, 0, 0.5) +
      (0.23 + 0.31 * wave) * lip;
    points.push(x, y, depth - 0.014);
    const shade = 0.79 + 0.18 * wave + 0.12 * lip;
    colors.push(0.85 * shade, 0.93 * shade, shade);
    if (
      i % w &&
      i > w &&
      data[i] &&
      data[i - 1] &&
      data[i - w] &&
      data[i - w - 1]
    )
      triangles.push(i - w - 1, i - w, i, i - w - 1, i, i - 1);
  }
  if (!triangles.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }),
  );
  mesh.position.z = viewer.plan?.plot ? 0 : viewer.model.ground / 1000;
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

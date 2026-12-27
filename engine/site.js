import { Matrix4, Vector3 } from "three";

// The garden and surrounds were designed in the sample's original coordinates.
// Find its local axes from the entrance normal and its off-centre position so
// that rotating or mirroring the plan keeps the planting and porch aligned.
export function siteFrame(model) {
  const { out, x, y } = model.entrances[0];
  const { min, max } = model.bounds;
  const across = new Vector3(-out.y, out.x, 0);
  const inside = new Vector3(-out.x, -out.y, 0);
  const door = new Vector3(x / 1000, y / 1000, 0);
  const center = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
  if (door.clone().sub(center).dot(across) < 0) across.negate();
  const matrix = new Matrix4().makeBasis(across, inside, new Vector3(0, 0, 1));
  matrix.setPosition(
    door.addScaledVector(across, -4.8).addScaledVector(inside, -1.5),
  );
  const inverse = matrix.clone().invert();
  const windows = model.solids
    .filter((s) => s.kind === "window")
    .map((s) => ({
      ...s,
      footprint: s.footprint.map((p) =>
        new Vector3(p.x / 1000, p.y / 1000, 0)
          .applyMatrix4(inverse)
          .multiplyScalar(1000)
          .round(),
      ),
    }));
  return { matrix, local: { solids: windows } };
}

import { DynamicDrawUsage, Group, Matrix4, Vector3 } from "three";

export function ease(value, start = 0, end = 1) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// Each moving part has a matrix in the compiler's Z-up world. Compose around
// the hinge in that space, before translating the entire storey on the sheet.
function pivot(matrix, point) {
  const v = point.clone().applyMatrix4(matrix);
  return matrix.setPosition(point.x - v.x, point.y - v.y, point.z - v.z);
}

function centre(piece) {
  const p = new Vector3();
  for (const { x, y } of piece.footprint) {
    p.x += x;
    p.y += y;
  }
  p.multiplyScalar(0.001 / piece.footprint.length);
  p.z = (piece.top + piece.bottom) / 2000;
  return p;
}

function fold(axis, angle) {
  return axis === "x"
    ? new Matrix4().makeRotationY(angle)
    : new Matrix4().makeRotationX(-angle);
}

// All the fragments of a wall share a crease. Include the posts at the
// junctions, the window panes and reveals, and the still-operable door leaves.
export function wallHinges(plan, model) {
  const { minX, maxX, minY, maxY } = plan.plot?.bounds ?? plan.grid.outerBounds;
  const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const centers = new Map(
    plan.plans?.map(({ name, bounds: b }) => [
      name + "/",
      { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 },
    ]),
  );
  const hinges = model.storeys.map((level, i) => {
    const lines = new Map();
    for (const w of plan.walls) {
      if (!w.thickness || w.storey !== level.name) continue;
      const axis = w.start.x === w.end.x ? "x" : "y";
      const at = w.start[axis];
      const sign = at < (centers.get(w.prefix) ?? middle)[axis] ? -1 : 1;
      const exterior = w.type === "OUTER";
      const key = (w.prefix ?? "") + axis + at;
      if (lines.has(key)) continue;
      const point = new Vector3(0, 0, level.elevation / 1000);
      point[axis] = (at + sign * w.outside) / 1000;
      const delay = axis === "x" ? (sign < 0 ? 0 : 2) : sign < 0 ? 3 : 1;
      const start = (exterior ? 0.075 : 0.165) + 0.022 * delay + 0.02 * i;
      lines.set(key, {
        prefix: w.prefix,
        axis,
        exterior,
        centre: point[axis] - (sign * w.thickness) / 2000,
        matrix(t) {
          const f = ease(t, start, start + (exterior ? 0.165 : 0.115));
          // Exterior panels unfurl onto the paper, then swing up as a unit.
          // Interior partitions have less room to open between the joists.
          const reach = exterior ? ease(f, 0, 0.34) : f;
          const scale = new Vector3(1, 1, reach);
          scale[axis] = ease(f, 0, 0.22);
          const angle = (exterior ? 1.49 : 0.96) * sign * (1 - f);
          return pivot(fold(axis, angle).scale(scale), point);
        },
      });
    }
    return [...lines.values()];
  });
  return (solid) => {
    const p = centre(solid);
    let best,
      distance = Infinity;
    for (const hinge of hinges[solid.storey]) {
      if (hinge.prefix && !solid.id.startsWith(hinge.prefix)) continue;
      const d = Math.abs(hinge.centre - p[hinge.axis]);
      // Prefer the exterior run at the corner of an interior partition.
      const score = d - (hinge.exterior && d < 0.25 ? 0.25 : 0);
      if (score < distance) {
        distance = score;
        best = hinge;
      }
    }
    return best;
  };
}

export const roofStart = 0.65,
  roofEnd = 0.92;

// The deck, flat roof and stacks grow out of the top of their own storey.
// Both the paper animation and the direct view change use the same clock.
export function setRoofPose(object, level, t) {
  const deck = ease(t, roofStart, roofEnd);
  object.visible = deck > 0;
  const thickness = ease(deck, 0, 0.18);
  object.scale.z = thickness;
  object.position.z =
    ((level.elevation + level.height) / 1000) * (1 - thickness);
}

// Find the two slopes from the ridge, including their fascia and soffit.
// The compiler emits both pitches in one surface, even after a quarter turn.
export function roofMotion(model, roof) {
  const tiles = roof.surfaces?.find((f) => f.material === "roof-tile");
  if (!tiles)
    return () => (t) =>
      new Matrix4().makeTranslation(
        0,
        0,
        2 * (1 - ease(t, roofStart, roofEnd)),
      );
  const p = tiles.positions;
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < p.length; i += 3)
    if (p[i + 2] === roof.top) {
      lo = Math.min(lo, p[i]);
      hi = Math.max(hi, p[i]);
    }
  const axis = lo === hi ? "x" : "y";
  const along = axis === "x" ? "y" : "x";
  const ridge = centre(roof);
  ridge.z = roof.top / 1000;
  const deck = model.storeys[roof.storey];
  const eave = (deck.elevation + deck.height) / 1000;
  return (material, a, start) => {
    const gable = material === "outer-wall";
    const dir = gable ? along : axis;
    const i = start + (dir === "x" ? 0 : 1);
    const side = (a[i] + a[i + 3] + a[i + 6]) / 3 < ridge[dir] ? -1 : 1;
    if (gable) {
      const foot = ridge.clone();
      foot[dir] = a[i];
      foot.z = eave;
      return (t) => {
        const f = ease(t, 0.694, 0.801);
        return pivot(
          fold(dir, side * 1.49 * (1 - f)).scale(
            new Vector3(1, 1, ease(f, 0, 0.45)),
          ),
          foot,
        );
      };
    }
    const begin = side < 0 ? 0.755 : 0.719;
    return (t) => {
      const f = ease(t, begin, begin + 0.165);
      const k = 1 - f;
      const m = pivot(
        fold(dir, -side * 0.73 * k).scale(
          new Vector3().setScalar(ease(f, 0, 0.36)),
        ),
        ridge,
      );
      m.elements[dir === "x" ? 12 : 13] += side * 2.7 * k;
      m.elements[14] += k * 2.1;
      return m;
    };
  };
}

function furnishing(solid, part, floor, offset) {
  const p = centre(part ?? solid);
  const origin = centre(solid);
  // The low parts arrive first. Feet, frames, upholstery and cushions keep
  // their own centres, with progressively longer falls onto the frame.
  const lift = Math.min(1, Math.max(0, (p.z - floor) / 1.4));
  const x = Math.min(17, Math.max(0, origin.x - offset));
  const start = 0.247 + 0.007 * x + 0.018 * solid.storey + lift * 0.055;
  const direction = Math.sign(p.x - origin.x);
  return (t) => {
    const f = ease(t, start, start + 0.113);
    const k = 1 - f;
    const m = pivot(
      new Matrix4()
        .makeRotationY(direction * k * 0.32)
        .scale(new Vector3().setScalar(ease(f, 0, 0.52))),
      p,
    );
    m.elements[12] += direction * k * 0.21;
    m.elements[14] += k * (0.42 + 1.17 * lift);
    return m;
  };
}

function stairs(solid, floor) {
  const p = centre(solid);
  const delay = 0.02 * (p.z - floor);
  return (t) => {
    const f = ease(t, 0.22 + delay, 0.33 + delay);
    return pivot(new Matrix4().makeScale(f, f, f), p);
  };
}

// Transform one non-indexed range from its rest pose. The normal matrix
// accounts for panels extending at different rates along each axis.
function transform(source, dest, start, end, m) {
  for (let i = start; i < end; i += 3) {
    const x = source[i],
      y = source[i + 1],
      z = source[i + 2];
    dest[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    dest[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    dest[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
}

// The original buffers stay untouched, including all UV charts and material
// batches. Only allocate working copies while the transport is open.
export function movingParts(viewer, storeys, roofOnly = false) {
  const hingeFor = !roofOnly && wallHinges(viewer.plan, viewer.model);
  const placed = new Map(
    viewer.plan?.plans?.map((p) => [p.name, p.offset.x / 1000]),
  );
  const offset = (s) => placed.get(s.id.split("/")[0]) ?? 0;
  const roofs = new Map();
  // A pitched roof has an additional horizontal ceiling underneath. Its
  // triangles can share a buffer with an exposed terrace roof. Suppress
  // only the covered spans until the last pitch has settled into place.
  const storeyKey = (s) => s.id.slice(0, s.id.lastIndexOf("/") + 1) + s.storey;
  const covered = new Set(
    viewer.model.solids
      .filter((s) => s.ceiling && s.surfaces && /(^|\/)roof:/.test(s.id))
      .map(storeyKey),
  );
  const coveredSlab = (s) =>
    s.kind === "roof" && !s.surfaces && covered.has(storeyKey(s));
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const tracks = [],
    doors = [];
  const normalMatrix = new Matrix4();
  const identity = new Matrix4();
  for (const b of viewer.buckets) {
    const { mesh, phase, pieces, storey } = b;
    if (
      (roofOnly
        ? phase !== "roof"
        : b.site || mesh.material === viewer.ghost) ||
      !pieces?.length ||
      phase === "fence" ||
      phase === "backdrop" ||
      phase === "base" ||
      (phase === "roof" &&
        !b.stack &&
        !pieces.some(({ solid }) => solid.surfaces || coveredSlab(solid)))
    )
      continue;
    const rest = mesh.geometry;
    const moving = rest.clone();
    const culled = mesh.frustumCulled;
    mesh.geometry = moving;
    mesh.frustumCulled = false;
    const src = rest.attributes;
    const { position, normal } = moving.attributes;
    position.setUsage(DynamicDrawUsage);
    normal.setUsage(DynamicDrawUsage);
    const floor = viewer.model.storeys[storey].elevation / 1000;
    const spans = [];
    for (const [j, { solid, part, start }] of pieces.entries()) {
      const end = pieces[j + 1]?.start ?? position.array.length;
      if (end <= start) continue;
      if (phase === "roof") {
        // The gutter folds with its own pitch. Attach the ridge cover and
        // lower the downpipe once both pitches reach their final positions.
        if (part?.downpipe || part?.ridge !== undefined) {
          const anchor = (part.anchor ?? part.ridge) / 1000;
          spans.push({
            start,
            end,
            pose(t) {
              const f = ease(t, 0.858, roofEnd);
              if (!f) return hidden;
              return new Matrix4()
                .makeScale(1, 1, f)
                .setPosition(0, 0, anchor * (1 - f));
            },
          });
          continue;
        }
        if (
          coveredSlab(solid) ||
          (part?.vault && !["outer-wall", "ceiling"].includes(b.material))
        ) {
          spans.push({
            start,
            end,
            pose: (t) => (t < roofEnd ? hidden : identity),
          });
          continue;
        }
        if (b.stack) {
          const base = floor + viewer.model.storeys[storey].height / 1000;
          spans.push({
            start,
            end,
            pose(t) {
              const f = ease(t, 0.864, roofEnd);
              return new Matrix4()
                .makeScale(1, 1, f)
                .setPosition(0, 0, base * (1 - f));
            },
          });
          continue;
        }
        if (!solid.surfaces) continue;
        if (!roofs.has(solid))
          roofs.set(solid, roofMotion(viewer.model, solid));
        const roof = roofs.get(solid);
        // Keep the whole run and its brackets rigid on the same pitch.
        if (part?.rainwater) {
          spans.push({
            start,
            end,
            pose: roof(b.material, src.position.array, start),
          });
          continue;
        }
        for (let i = start; i < end; i += 9)
          spans.push({
            start: i,
            end: i + 9,
            pose: roof(b.material, src.position.array, i),
          });
        continue;
      }
      const pose =
        phase === "furnish"
          ? furnishing(solid, part, floor, offset(solid))
          : /(^|\/)stair:/.test(solid.id)
            ? stairs(solid, floor)
            : (hingeFor(solid)?.matrix ?? (() => identity));
      spans.push({ start, end, pose });
    }
    tracks.push({
      draw(t) {
        let changed = false;
        for (const span of spans) {
          const m = span.pose(t);
          if (span.last?.equals(m)) continue;
          changed = true;
          span.last = m;
          if (m.equals(identity)) {
            // Copy settled parts verbatim, including signed zero normals.
            for (const key of ["position", "normal"])
              moving.attributes[key].array.set(
                src[key].array.subarray(span.start, span.end),
                span.start,
              );
            continue;
          }
          transform(
            src.position.array,
            position.array,
            span.start,
            span.end,
            m.elements,
          );
          normalMatrix.copy(m).invert().transpose();
          transform(
            src.normal.array,
            normal.array,
            span.start,
            span.end,
            normalMatrix.elements,
          );
        }
        if (changed) position.needsUpdate = normal.needsUpdate = true;
      },
      dispose() {
        mesh.geometry = rest;
        mesh.frustumCulled = culled;
        moving.dispose();
      },
    });
  }
  for (const door of roofOnly ? [] : viewer.doors) {
    if (door.site || door.solid.id.startsWith("gate@")) continue;
    const parent = new Group();
    parent.matrixAutoUpdate = false;
    storeys[door.solid.storey].add(parent);
    for (const leaf of [door.leaf, door.raised]) if (leaf) parent.add(leaf);
    const { solid } = door;
    // Wardrobe doors are interactive too, but arrive with the cabinet.
    const pose =
      solid.kind === "furniture"
        ? furnishing(
            solid,
            null,
            viewer.model.storeys[solid.storey].elevation / 1000,
            offset(solid),
          )
        : (hingeFor(solid)?.matrix ?? (() => identity));
    doors.push({ parent, pose });
  }
  return {
    draw(t) {
      for (const track of tracks) track.draw(t);
      for (const { parent, pose } of doors) {
        parent.matrix.copy(pose(t));
        parent.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      for (const track of tracks) track.dispose();
      for (const { parent } of doors) {
        viewer.scene.add(...parent.children.slice());
        parent.removeFromParent();
      }
    },
  };
}

// Each tree grows about its own root. The branches spread after the trunk
// elongates, with leaves opening from the base of the crown to the tip.
export function growGrove(group) {
  const batches = group.children
    .filter((m) => m.userData.roots)
    .map((mesh) => ({
      mesh,
      rest: mesh.instanceMatrix.array.slice(),
    }));
  return (t) => {
    for (const { mesh, rest } of batches) {
      const data = mesh.instanceMatrix.array;
      const roots = mesh.userData.roots;
      if (t >= 1) data.set(rest);
      else
        for (const [i, { tree, start }] of roots.entries()) {
          const { x, y, z, h } = tree;
          const delay = 0.75 + 0.07 * (0.5 + 0.5 * Math.sin(x + 2 * y));
          const height = ease(t, delay, delay + 0.143);
          const width = ease(t, delay + 0.025, delay + 0.165);
          const end = roots[i + 1]?.start ?? mesh.count;
          for (let j = start * 16; j < end * 16; j += 16) {
            const bud = delay + 0.03 + (0.071 * (rest[j + 14] - z)) / h;
            const leaf = mesh.name === "wood" ? 1 : ease(t, bud, bud + 0.076);
            for (let k = 0; k < 12; k += 4) {
              data[j + k] = rest[j + k] * width * leaf;
              data[j + k + 1] = rest[j + k + 1] * width * leaf;
              data[j + k + 2] = rest[j + k + 2] * height * leaf;
            }
            data[j + 12] = x + (rest[j + 12] - x) * width;
            data[j + 13] = y + (rest[j + 13] - y) * width;
            data[j + 14] = z + (rest[j + 14] - z) * height;
          }
        }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

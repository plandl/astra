import assert from "node:assert/strict";
import test from "node:test";
import { resolveSource } from "@plandl/core";
import {
  area,
  anticlockwise,
  convexPieces,
  clipConvex,
} from "@plandl/core/geometry";
import {
  neighbourhoodLayout,
  strip,
  fits,
  isStreet,
} from "./engine/neighbourhood/layout.js";
import { scenery } from "./engine/edge-options.js";
import { streets, surface } from "./engine/neighbourhood/street.js";
import { placeNeighbours } from "./engine/neighbour-house.js";
import { frame } from "./engine/plot-trees.js";
import { terrain } from "./engine/terrain.js";

const plots = [
  [
    [0, 0],
    [30, 0],
    [19, 24],
  ],
  [
    [0, 0],
    [42, 0],
    [32, 25],
    [7, 29],
  ],
  [
    [0, 0],
    [32, 0],
    [32, 14],
    [15, 14],
    [15, 30],
    [0, 30],
  ],
  [
    [0, 0],
    [42, 0],
    [42, 38],
    [30, 38],
    [30, 9],
    [12, 9],
    [12, 38],
    [0, 38],
  ],
  [
    [0, 0],
    [35, 0],
    [35, 32],
    [20, 32],
    [18, 14],
    [14, 28],
    [0, 26],
  ],
  [
    [0, 0],
    [0.12, 0],
    [30, 0],
    [30, 16],
    [0, 16],
  ],
  [
    [0, 0],
    [2, 0],
    [2, 4],
    [0, 4],
  ],
  [
    [0, 0],
    [40, 0],
    [40, 14],
    [8, 14],
    [8, 19],
    [40, 19],
    [40, 35],
    [0, 35],
  ],
  [
    [5, 0],
    [32, 0],
    [38, 8],
    [35, 23],
    [20, 31],
    [7, 28],
    [0, 13],
  ],
  [
    [0, 0],
    [50, 0],
    [50, 15],
    [37, 15],
    [30, 9],
    [24, 23],
    [12, 16],
    [10, 40],
    [0, 36],
  ],
];
function site(coords) {
  const { plan } = resolveSource(
    JSON.stringify({
      version: "1.0",
      "plot:Garden": {
        points: coords.map((p) => p.map((x) => x * 1000)),
        beyond: "forest",
      },
    }),
  );
  assert.ok(plan.plot, plan.diagnostics[0]?.message);
  return plan.plot;
}

function configure(base, types) {
  return {
    ...base,
    edges: base.edges.map((e, i) => ({
      ...e,
      beyond: types[i % types.length],
    })),
  };
}

const types = Object.keys(scenery);
for (const [id, points] of plots.entries()) {
  test(
    "Every ordered pair of surroundings fits both windings of plot " + (id + 1),
    () => {
      for (const ring of [points, points.toReversed()]) {
        const base = site(ring);
        const property = convexPieces(anticlockwise(base.points));
        for (const a of types)
          for (const b of types) {
            const plot = configure(base, [a, b]);
            const zones = neighbourhoodLayout(plot);
            const occupied = [...property];
            function reserve(p) {
              assert.ok(
                p.length >= 3 && p.every(({ x, y }) => Number.isFinite(x + y)),
              );
              for (const other of occupied) {
                const clash = area(clipConvex(p, other));
                assert.ok(
                  clash <= 1,
                  `${a} / ${b} overlap ${clash} on ${ring[0]} mm²`,
                );
              }
              occupied.push(p);
            }
            for (const z of zones.values()) {
              for (const p of z.pieces) reserve(p);
              if (z.cornerBounds) reserve(z.cornerBounds);
              if (z.hole) {
                for (const p of property)
                  assert.ok(area(clipConvex(z.hole, p)) < 1);
                for (const other of zones.values())
                  if (z !== other)
                    for (const p of other.pieces)
                      assert.ok(area(clipConvex(z.hole, p)) < 1);
              }
              if (isStreet(z.edge) && z.clear[1] - z.clear[0] > 7e3) {
                assert.ok(
                  fits(z, strip(z.edge, ...z.clear, 0, z.reach)),
                  `broken lane ${z.edge.index} ${a}/${b}`,
                );
              }
            }
          }
      }
    },
  );
}
test("Opposite arms of a U cannot spawn a disconnected street, house or cliff beyond the other wing", () => {
  const base = site(plots[3]);
  for (const type of types) {
    const plot = configure(base, [type]);
    const sides = plot.edges.map(frame);
    const zones = neighbourhoodLayout(plot);
    placeNeighbours(sides, plot);
    for (const { edge, lot } of sides) {
      const z = zones.get(edge.index);
      if (lot)
        assert.ok(
          fits(
            z,
            strip(
              edge,
              1000 * (lot.u - lot.span / 2),
              1000 * (lot.u + lot.span / 2),
              lot.near * 1000,
              lot.far * 1000,
            ),
          ),
        );
      if ([4, 6].includes(edge.index)) {
        assert.ok(!z.hole);
        assert.ok(
          z.pieces
            .flat()
            .every((p) => p.x >= 12000 - 0.001 && p.x <= 30000 + 0.001),
        );
      }
    }
  }
});
test("Clipped paths, fields and rock preserve finite geometry even on narrow frontages", () => {
  const plot = configure(site(plots[7]), [
    "ROAD",
    "FOREST",
    "FOOTPATH",
    "FOOTPATH",
    "CLIFF",
    "NEIGHBOUR",
    "FIELD",
    "ROAD",
  ]);
  const lanes = streets(plot);
  const paths = lanes.filter((s) => s.zone.clipped && !s.road);
  assert.ok(paths.length);
  for (const mesh of [
    ...paths.map(surface),
    ...plot.edges
      .filter((e) => ["FIELD", "CLIFF"].includes(e.beyond))
      .map((e) => terrain(e, -250, plot)),
  ]) {
    const { geometry } = mesh;
    for (const a of Object.values(geometry.attributes))
      assert.ok(a.array.every(Number.isFinite));
    if (geometry.index)
      assert.ok(
        geometry.index.array.every(
          (i) => i < geometry.attributes.position.count,
        ),
      );
    geometry.dispose();
    mesh.material.dispose();
  }
});

test("Adjacent cliffs widen around a shared planted shoulder without crossing each other or a street", () => {
  const base = site([
    [0, 0],
    [35, 0],
    [35, 36],
    [0, 36],
  ]);
  const plot = configure(base, ["ROAD", "CLIFF", "CLIFF", "CLIFF"]);
  const [, east, north, west] = neighbourhoodLayout(plot).values();
  assert.equal(east.left, 0);
  assert.equal(west.right, 0);
  assert.ok(east.right && north.left && north.right && west.left);
  for (const zone of [east, north, west]) {
    for (const other of [east, north, west]) {
      if (zone !== other)
        assert.ok(area(clipConvex(zone.hole, other.hole)) < 1);
      if (other.cornerBounds)
        assert.ok(area(clipConvex(zone.hole, other.cornerBounds)) < 1);
    }
  }
  assert.ok(east.cornerBounds && north.cornerBounds);
});

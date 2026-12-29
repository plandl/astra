import { neighbourhoodLayout } from "./neighbourhood/layout.js";
import { neighbourHouse } from "./neighbour-house.js";
import { terrain, cornerLandscape } from "./terrain.js";
import {
  streets,
  surface,
  frontage,
  streetCorner,
} from "./neighbourhood/street.js";
import * as T from "three";
import { localTree } from "./tree-regions.js";
import { grove } from "./trees.js";
import { plotTrees } from "./plot-trees.js";
import { beach } from "./beach.js";

// Work in each edge's tangent / outward frame, independent of winding.
export function surroundings(
  plan,
  style,
  model,
  region = "temperate",
  waveTime,
) {
  const group = new T.Group(),
    beds = [],
    groves = [];
  group.leafSources = [];
  group.beach = beach(plan.plot, model.ground, waveTime);
  if (group.beach) group.add(group.beach);
  for (const road of streets(frontage(plan, model))) {
    const street = surface(road);
    street.userData.edge = road.index;
    group.add(street);
  }
  for (const side of plotTrees(plan, model)) {
    const { edge, lot, trees, garden } = side;
    const { beyond } = edge;
    const edges = plan.plot.edges;
    const bend =
      neighbourhoodLayout(plan.plot).get(edge.index).bend &&
      streetCorner(edge, edges[(edges.indexOf(edge) + 1) % edges.length]);
    if (bend) {
      bend.userData.edge = edge.index;
      group.add(bend);
    }
    const corner = cornerLandscape(
      edge,
      edges[(edges.indexOf(edge) + 1) % edges.length],
      plan.plot,
      model.ground,
    );
    if (corner) {
      corner.mesh.userData.edge = edge.index;
      group.add(corner.mesh);
    }
    const outsideTrees = corner ? trees.concat(corner.trees) : trees;
    beds.push({ trees: outsideTrees, edge: edge.index }, { trees: garden });
    const backdrop = lot
      ? neighbourHouse(side, style)
      : ["FIELD", "CLIFF", "FOREST"].includes(beyond)
        ? terrain(edge, model.ground, plan.plot, trees)
        : null;
    if (backdrop) {
      backdrop.userData.edge = edge.index;
      group.add(backdrop);
    }
  }
  // Changing the city leaves the terrain, lots, clearances and paths alone.
  group.plant = (region) => {
    for (const old of groves) disposeScenery(old);
    groves.length = group.leafSources.length = 0;
    for (const { trees, edge } of beds) {
      if (!trees.length) continue;
      const roots = trees.map((t) => localTree(t, region));
      const stand = grove(roots, style, "plot");
      if (edge !== undefined) stand.userData.edge = edge;
      groves.push(stand);
      group.leafSources.push(...roots);
      group.add(stand);
    }
  };
  group.plant(region);
  // Only Plot removes scenery. Orbiting must keep the same trees and shadows.
  group.setTreeShadows = (enabled) => {
    for (const grove of groves)
      for (const mesh of grove.children) mesh.castShadow = enabled;
  };
  return group;
}
export function disposeScenery(group) {
  group?.removeFromParent();
  group?.traverse((o) => {
    if (o.isMesh) {
      o.dispose?.();
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}

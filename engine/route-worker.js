import { resolveSource } from "@plandl/core";
import { buildScene } from "./scene.js";
import { sitePlan } from "./site-plan.js";
import { tourRooms } from "./compositions.js";
import { tourRoute } from "./route.js";
import { vaultedRooms } from "./vaults.js";

self.onmessage = ({ data }) => {
  if (data.source) {
    const { plan } = resolveSource(data.source);
    const model = buildScene(plan);
    const site = sitePlan(plan, model);
    const scene = vaultedRooms(model, site);
    self.postMessage(tourRoute(scene, tourRooms(site, scene)));
  } else self.postMessage(tourRoute(data.model, data.rooms));
};

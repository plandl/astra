import { resolveSource } from "@plandl/core";
import { buildScene } from "./scene.js";
import { sitePlan } from "./site-plan.js";
import { tourRooms } from "./compositions.js";
import { tourRoute } from "./route.js";

self.onmessage = ({ data }) => {
  if (data.source) {
    const { plan } = resolveSource(data.source);
    const model = buildScene(plan);
    self.postMessage(tourRoute(model, tourRooms(sitePlan(plan, model))));
  } else self.postMessage(tourRoute(data.model, data.rooms));
};

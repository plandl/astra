import { tourRoute } from "./route.js";
self.onmessage = ({ data }) =>
  self.postMessage(tourRoute(data.model, data.rooms));

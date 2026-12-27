import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolveSource } from "@plandl/core";
import { catalog, configurations, placedPlot } from "./houses.js";

// Build real PlanDL sites before bundling. Only the garden differs between
// variants, so the browser can share a single copy of the two linked plans.
export async function galleryPlots(output) {
  const plans = {};
  for (const { id } of catalog) {
    const file = await readFile(
      new URL("./houses/" + id + ".plandl.json", import.meta.url),
      "utf8",
    );
    const site = JSON.parse(file),
      { plan } = resolveSource(file);
    const house = plan.plans.find((p) => p.name === "House");
    const plots = configurations.map((state) =>
      placedPlot(site["plot:Garden"], house, state),
    );
    plans[id] = plots;
    if (output) {
      const dir = output + "/" + id;
      await mkdir(dir, { recursive: true });
      for (const [i, garden] of plots.entries()) {
        const { rotate, mirror } = configurations[i];
        const name = rotate + (mirror ? "-mirrored" : "") + ".plandl.json";
        await writeFile(
          dir + "/" + name,
          JSON.stringify({ ...site, "plot:Garden": garden }, null, 2) + "\n",
        );
      }
    }
  }
  return plans;
}

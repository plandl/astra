import { reviews } from "./review.js";
import { designs } from "./engine/styles.js";
for (const [key, [example]] of Object.entries(reviews)) {
  console.log("\n" + key);
  for (const name of ["Standard", ...Object.keys(designs)]) {
    const params = new URLSearchParams({ example, review: key });
    if (name === "Standard") params.set("original", "1");
    else params.set("style", name);
    console.log(name.padEnd(10), "http://127.0.0.1:4317/?" + params);
  }
}

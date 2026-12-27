import { resolve } from "node:path";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const bundle = await build({
  entryPoints: ["app.js"],
  bundle: true,
  write: false,
  platform: "browser",
  minify: true,
  plugins: [
    {
      name: "resolved-plan",
      setup(b) {
        b.onResolve({ filter: /^@plandl\/3d$/ }, (args) =>
          args.importer.endsWith("/@plandl/viewer/dist/stage.js")
            ? { path: resolve("engine/scene.js") }
            : undefined,
        );
      },
    },
  ],
});
const routeWorker = await build({
  entryPoints: ["engine/route-worker.js"],
  bundle: true,
  write: false,
  platform: "browser",
  minify: true,
});
const routes = new Map([
  ["/plandl.svg", ["image/svg+xml", await readFile("plandl.svg")]],
  [
    "/route-worker.js",
    ["text/javascript", routeWorker.outputFiles[0].contents],
  ],
  ["/", ["text/html; charset=utf-8", await readFile("index.html")]],
  [
    "/viewer.css",
    ["text/css", await readFile("node_modules/@plandl/viewer/dist/viewer.css")],
  ],
  ["/app.js", ["text/javascript", bundle.outputFiles[0].contents]],
]);
const port = Number(process.env.PORT ?? 4317);
createServer((req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  if (req.method !== "GET" || !routes.has(path))
    return res.writeHead(404).end();
  const [type, data] = routes.get(path);
  res.writeHead(200, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
  });
  res.end(data);
}).listen(port, "127.0.0.1", () =>
  console.log("PlanDL  http://127.0.0.1:" + port),
);

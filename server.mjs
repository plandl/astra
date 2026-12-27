import { dirname, resolve } from "node:path";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const bundle = await build({
  entryPoints: ["app.js"],
  define: {
    __GALLERY__: String(
      process.argv.includes("--gallery") && !process.argv.includes("--build"),
    ),
  },
  bundle: true,
  write: false,
  platform: "browser",
  minify: true,
  plugins: [
    {
      name: "resolved-plan",
      setup(b) {
        // Extend only the viewer's 2D site integration, not the compiler.
        b.onResolve(
          { filter: /^(?:@plandl\/svg|\.\/(?:storey-picker|walk-press|walk-choices)\.js)$/ },
          (args) =>
            /\/@plandl\/viewer\/dist\/(?:mount|stage)\.js$/.test(args.importer)
              ? { path: resolve("engine/plot-storeys.js") }
              : undefined,
        );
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
for (const dir of ["css", "fonts"]) {
  for (const file of await readdir(dir)) {
    const type = file.endsWith(".css")
      ? "text/css"
      : file.endsWith(".woff2")
        ? "font/woff2"
        : file.startsWith("LICENSE-")
          ? "text/plain"
          : null;
    if (type)
      routes.set("/" + dir + "/" + file, [
        type,
        await readFile(dir + "/" + file),
      ]);
  }
}
if (process.argv.includes("--build")) {
  for (const [path, [, data]] of routes) {
    const file = resolve(
      "dist/astra",
      path === "/" ? "index.html" : path.slice(1),
    );
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
  }
  console.log("Built dist/astra/");
  process.exit(0);
}
const port = Number(process.env.PORT ?? 4317);
createServer((req, res) => {
  const { pathname, search } = new URL(req.url, "http://127.0.0.1");
  if (pathname === "/astra")
    return res.writeHead(308, { Location: "/astra/" + search }).end();
  const path = pathname.replace(/^\/astra\//, "/");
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

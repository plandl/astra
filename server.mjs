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
        // The packaged panel has no playback-rate option. Give its own
        // Play/Pause loop an optional clock, retaining native controls,
        // slider events and sub-minute precision. Fail on an incompatible
        // viewer update rather than silently playing the wrong sequence.
        b.onLoad(
          { filter: /\/@plandl\/viewer\/dist\/sun-panel\.js$/ },
          async ({ path }) => {
            let contents = await readFile(path, "utf8");
            function extend(before, after) {
              if (!contents.includes(before))
                throw Error("Sun panel playback changed: " + before);
              contents = contents.replace(before, after);
            }
            extend(
              "const start = () => {",
              "const start = (continuing = false) => {",
            );
            extend(
              "const from = year ? 1 : span.start;",
              `
            const track = !year && element.astraDay?.(state().settings, paused, continuing);
            const from = track ? track.elapsed : year ? 1 : span.start;`,
            );
            extend(
              "const end = year ? 365 : span.end;",
              "const end = track ? track.duration : year ? 365 : span.end;",
            );
            extend(
              "if (!paused || at < from",
              "if (track || !paused || at < from",
            );
            extend(
              "Math.max(0, now - last) * rate",
              "(track ? Math.min(200, Math.max(0, now - last)) / 1000 : Math.max(0, now - last) * rate)",
            );
            extend(
              "minutes = at;",
              `
            if (track) {
              const sample = track.sample(at);
              minutes = sample.minutes;
              if (day !== sample.dayOfYear) {
                day = sample.dayOfYear;
                findLight();
              }
            } else minutes = at;`,
            );
            extend(
              "apply();\n            if (!playing)",
              `apply();
            if (!playing && element.astraLoop === (year ? "date" : "time")) return start(true);
            if (!playing)`,
            );
            extend(
              " : dayTitle;",
              ' : element.astraDay ? "Loop from dawn to dawn" : dayTitle;',
            );
            return { contents, loader: "js" };
          },
        );
        // Keep the native clock, compass and redraw scheduling. An unchanged
        // 2D sheet only needs its sunlight layers refreshed on a clock tick.
        b.onLoad(
          { filter: /\/@plandl\/viewer\/dist\/stage\.js$/ },
          async ({ path }) => {
            const source = await readFile(path, "utf8");
            const hook = /this\.redrawing = 0;\s*this\.parts\.redraw\(\);/;
            if (!hook.test(source)) throw Error("Viewer sun redraw changed");
            const contents =
              'import { updateStudy } from "@plandl/svg";\n' +
              source.replace(
                hook,
                `this.redrawing = 0;
                if (this.mode === "2d" && this.sun && this.plan &&
                    updateStudy(this.drawing, this.plan, this.panel.state())) return;
                this.parts.redraw();`,
              );
            return { contents, loader: "js" };
          },
        );
        // Extend only the viewer's 2D site integration, not the compiler.
        b.onResolve(
          {
            filter:
              /^(?:@plandl\/svg|\.\/(?:storey-picker|walk-press|walk-choices)\.js)$/,
          },
          (args) =>
            /\/@plandl\/viewer\/dist\/(?:mount|stage)\.js$/.test(args.importer)
              ? { path: resolve("engine/plot-storeys.js") }
              : undefined,
        );
        b.onResolve({ filter: /^@plandl\/3d$/ }, (args) =>
          args.importer.endsWith("/@plandl/viewer/dist/stage.js")
            ? { path: resolve("engine/drawing-scene.js") }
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

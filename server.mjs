import { dirname, resolve } from "node:path";
import { build } from "esbuild";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";

// Keep the tour worker, controller and responsive controls in sync with
// the markup when a returning browser already has the old assets cached.
const versioned = (path, contents) =>
  path +
  "?v=" +
  createHash("sha256").update(contents).digest("hex").slice(0, 10);
const routeWorker = await build({
  entryPoints: ["engine/route-worker.js"],
  bundle: true,
  write: false,
  platform: "browser",
  minify: true,
});
const bundle = await build({
  entryPoints: ["app.js"],
  define: {
    __ROUTE_WORKER__: JSON.stringify(
      versioned("./route-worker.js", routeWorker.outputFiles[0].contents),
    ),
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
            // The standard sliders repeat the selected day or the calendar.
            // Include 31 December for a full day before wrapping to 1 January.
            extend(
              "const end = year ? 365 : span.end;",
              "const end = track ? track.duration : year ? 366 : span.end;",
            );
            extend(
              "if (!paused || at < from || at >= end - 1)",
              "if (track || !paused || at < from || at >= end)",
            );
            extend(
              "at = Math.min(end, at + Math.max(0, now - last) * rate);",
              `const dt = Math.max(0, now - last);
            at = track
                ? Math.min(end, at + Math.min(200, dt) / 1000)
                : from + (at - from + dt * rate) % (end - from);`,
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
            // Only the cinematic clock needs a fresh sunrise and departure
            // time per lap. Keep the button pressed through the handover.
            extend(
              `playing = at >= end ? 0 : requestAnimationFrame(frame);
            apply();
            if (!playing)
                show();`,
              `if (track && at >= end) {
                apply();
                return start(true);
            }
            playing = requestAnimationFrame(frame);
            apply();`,
            );
            extend(
              " : dayTitle;",
              ' : element.astraDay ? "Loop from dawn to dawn" : dayTitle + " (loops)";',
            );
            extend("Play the year at ", "Loop the year at ");
            // Read and restore the actual clock, including a paused minute
            // between slider ticks. Leave place and plot north alone.
            extend(
              "const fixNorth = (degrees) => {",
              `element.astraClock = {
                read: () => ({ dayOfYear: day, minutes }),
                set(value) {
                  stop();
                  minutes = value.minutes;
                  timeChosen = true;
                  setDay(value.dayOfYear);
                },
              };
              const fixNorth = (degrees) => {`,
            );
            return { contents, loader: "js" };
          },
        );
        // Rotate the view, not the source: orientPlan intentionally rejects
        // surveyed plots. Keep the native state, menus and redraw path.
        b.onLoad(
          { filter: /\/@plandl\/viewer\/dist\/mount\.js$/ },
          async ({ path }) => {
            const source = await readFile(path, "utf8");
            const contents = source
              .replace(
                "const stage = viewer.stage;",
                "const stage = viewer.stage; options.presentation.connect(viewer);",
              )
              .replace(
                /let source;\s*try \{[\s\S]*?(?=showTurnedSource\(element, source, source !== written\);)/,
                "const source = written; ",
              )
              .replace(
                "renderSvg(plan, {",
                "renderSvg(plan, { roomLabel: options.presentation.roomLabel,",
              )
              .replace(
                /    rotateButton\?\.addEventListener[\s\S]*?(?=    function state\(\))/,
                `
    rotateButton?.addEventListener("click", () => options.presentation.change("rotate"));
    mirrorButton?.addEventListener("click", () => options.presentation.change("mirror"));
`,
              );
            if (
              (contents.match(/options\.presentation/g) ?? []).length !== 4 ||
              !contents.includes("const source = written;")
            )
              throw Error("Viewer orientation hooks changed");
            return { contents, loader: "js" };
          },
        );
        // Retain PlanDL's own line wrapping and furniture avoidance, but
        // let the sheet supply the orientation used to measure free space.
        b.onLoad(
          { filter: /\/@plandl\/svg\/dist\/index\.js$/ },
          async ({ path }) => {
            const source = await readFile(path, "utf8");
            const contents = source.replace(
              "const label = placeLabel({ value: room.",
              "const fit = options.roomLabel ? request => options.roomLabel(request, placeLabel) : placeLabel; const label = fit({ value: room.",
            );
            if (contents === source) throw Error("SVG room label hook changed");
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
            // The Sun study overlay still closes in 2D. In 3D, folding the
            // controls must not turn a chosen winter night back into summer.
            const light =
              /if \(this\.sun\)(?= \{\s*const \{ position, north, settings \} = this\.panel\.state\(\);)/;
            if (!light.test(source)) throw Error("Viewer 3D lighting changed");
            const contents =
              'import { updateStudy } from "@plandl/svg";\n' +
              source
                .replace(
                  "controls.issues, controls.rotate, controls.mirror, ...controls.units",
                  "controls.issues, ...controls.units",
                )
                .replace(
                  "this.plan = plan;",
                  "this.plan = plan; this.presentation.draw();",
                )
                .replace(
                  'this.mode === "2d" || !this.viewer ? bearing : bearing - this.viewer.northOnScreen(0)',
                  "this.presentation.northAt(bearing)",
                )
                .replace(
                  "(three ? this.viewer.northOnScreen(north) : north).toFixed(1)",
                  "this.presentation.bearing(north).toFixed(1)",
                )
                .replace(
                  light,
                  "if (this.sun || this.panel.element.astraClock.selected)",
                )
                .replace(
                  hook,
                  `this.redrawing = 0;
                if (this.mode === "2d" && this.sun && this.plan &&
                    updateStudy(this.drawing, this.plan, this.panel.state())) return;
                this.parts.redraw();`,
                );
            if (
              !contents.includes("this.presentation.draw()") ||
              !contents.includes("this.presentation.bearing(") ||
              !contents.includes("this.presentation.northAt(") ||
              contents.includes("controls.rotate, controls.mirror")
            )
              throw Error("Viewer stage orientation hooks changed");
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
const routes = new Map([
  ["/plandl.svg", ["image/svg+xml", await readFile("plandl.svg")]],
  [
    "/route-worker.js",
    ["text/javascript", routeWorker.outputFiles[0].contents],
  ],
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
let html = (await readFile("index.html", "utf8")).replace(
  /(?:href|src)="\.(\/[^"]+\.(?:css|js))"/g,
  (attr, path) => attr.replace(path, versioned(path, routes.get(path)[1])),
);
// Use the same first-party counter as the documentation site only when
// building its release. Never count local development or gallery checks.
const website = process.env.UMAMI_WEBSITE_ID;
if (process.argv.includes("--build") && website) {
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(website))
    throw new Error("UMAMI_WEBSITE_ID must be a website UUID");
  html = html.replace(
    "</title>",
    `</title>\n  <script defer src="/u/script.js" data-website-id="${website}" data-host-url="/u" data-domains="plandl.org" data-do-not-track="true"></script>`,
  );
}
routes.set("/", ["text/html; charset=utf-8", html]);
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

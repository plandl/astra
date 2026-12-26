import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { generate } from "./generate.mjs";

const port = 4317,
  host = "127.0.0.1:" + port;
const routes = new Map([["/", await readFile("index.html")]]);
for (const file of ["app.js", "worker.js"]) {
  const bundle = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    external: ["fs"],
    platform: "browser",
    minify: true,
  });
  routes.set("/" + file, bundle.outputFiles[0].contents);
}
routes.set(
  "/viewer.css",
  await readFile("node_modules/@plandl/viewer/dist/viewer.css"),
);
routes.set("/?original", routes.get("/"));
let busy = false;
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; img-src 'self' data:",
  );
  if (req.headers.host !== host) return res.writeHead(403).end();
  if (req.method === "GET" && routes.has(req.url)) {
    res.setHeader(
      "Content-Type",
      req.url === "/viewer.css"
        ? "text/css"
        : req.url.startsWith("/?") || req.url === "/"
          ? "text/html; charset=utf-8"
          : "text/javascript",
    );
    return res.end(routes.get(req.url));
  }
  if (
    req.url === "/speech" &&
    req.method === "POST" &&
    req.headers.origin === "http://" + host &&
    req.headers["content-type"] === "application/octet-stream"
  ) {
    if (busy)
      return res.writeHead(429).end("Please wait for the last command.");
    busy = true;
    try {
      const buffers = [];
      let bytes = 0;
      for await (const part of req) {
        bytes += part.length;
        if (bytes > 16 * 16000 * 4)
          return res.writeHead(413).end("Keep requests under 15 seconds.");
        buffers.push(part);
      }
      if (bytes < 20000 || bytes % 4)
        return res.writeHead(400).end("No speech detected.");
      const { transcribe } = await import("./speech.mjs");
      const audio = new Float32Array(
        Uint8Array.from(Buffer.concat(buffers)).buffer,
      );
      res.end(await transcribe(audio));
    } catch (e) {
      console.error(e.message);
      res
        .writeHead(503)
        .end("Local speech model unavailable. Type your request.");
    } finally {
      busy = false;
    }
    return;
  }
  if (
    req.method !== "POST" ||
    req.url !== "/generate" ||
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"] !== "application/json"
  )
    return res.writeHead(403).end();
  let body = "";
  try {
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 50000) throw Error();
    }
    const data = JSON.parse(body);
    if (!data.request || Object.values(data).some((v) => typeof v !== "string"))
      throw Error();
    if (busy)
      return res.writeHead(429).end("Astra is busy. Try again shortly.");
    busy = true;
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    try {
      if (data.error)
        console.log("Repair:", JSON.stringify(data.error.slice(0, 300)));
      res.end(await generate(data, controller.signal));
    } catch (e) {
      res.writeHead(502).end(e.message);
    } finally {
      busy = false;
    }
  } catch {
    res.writeHead(400).end("Invalid request");
  }
}).listen(port, "127.0.0.1", () => console.log("Skin Lab   http://" + host));

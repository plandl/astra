# PlanDL Skin Lab

Describe a material, watch Astra write a JavaScript texture generator, and see it on a 3D house. Drag to orbit and scroll to zoom. Try “Blue and white ceramic tiles with a different star on each tile.”

## Run locally

Use Node.js 26, a WebGL2 browser, and a signed-in Codex CLI with access to `gpt-6.3-astra`. Tested with Codex CLI 0.180.0-alpha.5.1.

```sh
git clone https://github.com/plandl/skin-lab.git
cd skin-lab
npm ci
codex login status
npm start
```

Open [Skin Lab](http://127.0.0.1:4317/). Restart the server after editing source files. Run `npm test` for the offline checks.

## Try it

1. Select **Walls** and click **Red brick**. Each suggestion submits a live request. For a follow-up, try “Make every fifth course dark brown.”
2. Select **Roof** or **Frames** to change another surface. **Original** switches to the stock PlanDL setting and light while keeping your generated finishes and camera. **Skin Lab** restores the landscaped view.
3. **Test repair** runs a broken striped material on the selected surface. Open **Code & log** to see the error and the fixed JavaScript. The previous material stays visible until a candidate passes.
4. **Undo** and **Redo** navigate up to 16 snapshots without calling the model. Reloading clears the session.

## How it works

- A loopback Node server bundles the browser app with esbuild. It passes the description, surface, and previous generator to an ephemeral read-only Codex CLI session. The full model instructions are in [generate.mjs](generate.mjs). Each generation and repair uses the signed-in account's allowance.
- A fresh Web Worker runs the returned JavaScript inside QuickJS compiled to WebAssembly. It has a seeded random source and drawing helpers for rectangles, dots and lines. The interpreter has a 12 MiB heap limit and a 400 ms interrupt deadline. The page terminates the worker after 3.5 seconds.
- The worker validates up to 6,000 drawing operations. The page paints a 512 × 512 tile and maps it in metres. The landscaped view also uses the texture for bump detail on walls and roofing.
- Syntax, execution, validation and preview errors keep or restore the previous snapshot. The client sends the error and failing source back for up to two repairs. A completed frame commits the change. Visual taste, seams and silent GPU failures still need human review.

## Scope

This is a local single-user experiment. Keep the server on loopback. It has no account system or spending controls. Only submit trusted design requests. The generated skin runs in QuickJS, and the local Codex CLI runs separately with your account.

The demo extends the Three.js viewer from [PlanDL](https://github.com/plandl/plandl). It reuses the compiler, geometry and camera controls and accesses viewer internals, so use the locked dependencies. [landscape.js](landscape.js) adds instanced planting, a path, atmospheric perspective, lighting and material changes for the included house. The garden is specific to this plot. The two-storey example is adapted from PlanDL under the MIT license.

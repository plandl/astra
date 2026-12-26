# PlanDL Skin Lab

Speak a finish into existence on a walkable PlanDL house. The browser runs a Three.js renderer with a material library, the local server transcribes English speech, and Astra writes procedural JavaScript through Codex CLI.

## Run locally

Use Node.js 26, a WebGL2 browser, and Codex CLI signed in with ChatGPT with access to `gpt-6.3-astra`. Tested on macOS with Codex CLI 0.180.0-alpha.5.1.

```sh
git clone https://github.com/plandl/skin-lab.git
cd skin-lab
npm ci
codex login status
npm start
```

Open [the local demo](http://127.0.0.1:4317/). The server builds the browser bundles on startup. Run `npm test` for offline checks.

## Speak or type

Tap the microphone, say “Make the exterior walls red brick”, and tap again. Recording stops after 15 seconds. Each recognized request runs automatically. You can also type in the small input underneath. Ask for one surface per turn.

- **Materials** · “Make the roof weathered copper”, “Change the frames to forest green”, “Make the interior walls warm ochre”. Select the surface manually for follow-ups like “Make it darker”.
- **Navigation** · “Walk inside”, “Go outside”, “Floor plan”, “Top view”, “Reset view”.
- **Light** · “Sunset”, “Night”, “Noon”, “Turn off the sun”.
- **History** · “Undo”, “Redo”. The session holds 16 snapshots. Use **Studio → Save skin** to keep the current finishes as a JSON file. **Load skin** validates the whole file before committing it. Reloading clears the session.
- **Views** opens PlanDL's controls for the drawing, 3D cutaway, exterior, walkthrough, sun study, storeys, options and fullscreen. Try changing the living room seating. Walk with WASD, drag to look, click a floor to move and press Escape to leave. The More menu includes shading and collision preferences.
- **Studio → Original renderer** opens the stock viewer at the current view with its original materials. **Test repair** sends an intentionally broken striped finish through the repair loop. **Code & log** shows the current source and diagnostic history.

Navigation uses a small English command vocabulary. Other requests go to material generation. This demo edits the appearance of the supplied house. Spoken construction and structural edits are still future work.

## Local processing and usage

The browser sends a short 16 kHz mono clip to the loopback server. [Whisper Tiny English](https://huggingface.co/Xenova/whisper-tiny.en) runs on the CPU through Transformers.js. The first use downloads the model (about 40 MiB) into `~/.cache/plandl-skin-lab`. The app keeps audio in memory for transcription. It sends text, the surface, previous skin source and any repair diagnostics to Codex. Model generation requires network access and uses the signed-in ChatGPT account's Codex allowance.

[generate.mjs](generate.mjs) checks for a ChatGPT login before every generation, removes API key settings from the subprocess environment and requests ChatGPT-only authentication. There is no OpenAI API key fallback. Each request can trigger up to two repair calls.

This is a single-user development server. It binds to 127.0.0.1 and checks Host and Origin. Keep it local. There is no public authentication, budget enforcement or multi-user isolation.

## Renderer

[Studio](engine/renderer.js) implements the 3D interface that `mountViewer` loads. It builds a WebGL scene from PlanDL's resolved 3D model, batches triangles by finish and storey, and handles cut planes, lighting, seasonal materials and shadows. On supported devices the [film pass](engine/film.js) adds contact shading, color grading and night bloom. The example has its own planting, porch light and window surrounds. Decorative planting stops casting shadows during a sun study.

The [skin library](engine/skins.js) maps nine surface groups to the model's materials. A fresh browser worker runs each generator inside QuickJS WebAssembly. The interpreter has a 12 MiB heap limit and a 400 ms interrupt deadline. The page terminates the worker after 3.5 seconds. Only validated drawing operations reach the canvas. A 512 × 512 tile repeats in metres with roughness and bump detail. A completed frame commits a candidate. Syntax, execution, validation and preview errors keep or restore the previous snapshot. The checks cannot judge visual quality or catch every silent GPU failure.

The compiler, 2D drawing, toolbar, geometry primitives, sky and seasonal helpers come from [PlanDL](https://github.com/plandl/plandl). [Interaction](engine/interaction.js) and the base [material catalogue](engine/catalog.js) adapt MIT-licensed PlanDL 0.15.3 code for camera movement, picking, collisions, doors, mirrors, lamps and fireplaces. The two-storey example is adapted from PlanDL. Use the locked dependencies because the engine imports some internal helpers. The stock 3D viewer is used for the comparison page.

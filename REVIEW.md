# Renderer review loop

1. Check the nested repository status and choose a single problem from the queue. Keep local edits by others intact. Use the resolved PlanDL plan and published specification for placement, dimensions and behaviour. Compare Basic visually and correct its omissions in Astra. Inferred decoration must respect declared geometry and options.
2. Run `npm test` for the baseline. The survey compiles each bundled drawing, resolves the three-house references and builds all three style variants. It checks finite geometry, normals, UVs, trim, lamps, gate collision, tree counts, kitchen finishes, lounger hinges and entrance movement. This is a geometry check. Visual approval requires the browser.
3. Run `npm start` on loopback. Run `npm run review` for matched Standard, Modern, Art Deco and Country camera links. Inspect the relevant views in a temporary browser tab. Compare them at the same size. Check a close-up and an overview, at least one oblique angle and a night view. Look for unsupported parts, gaps, clipping, implausible scale, repeated textures and incorrect shadows. Use the live Walk and gate controls to check movement.
4. Fix one observed problem in the smallest applicable renderer module. Preserve the compiler, the examples, the public API and the native 2D placement gesture. Add a regression test or a repeatable camera view.
5. Restart the local server after source changes. Revisit the same camera and check all styles. Run `npm test` and `git diff --check`. Only retain an improvement if the checks pass and the visual result is better. Document any remaining issues. Avoid changing working geometry to make a test pass.

## House gallery checks

Run `npm test` for the gallery constraints, compiler diagnostics, vehicle and pedestrian entrances, cladding, wall art, close-ups, building layers and animated geometry in each style. Run `npm run test:routes` to plan the complete walk in every house with and without its plot. The latter uses the same reduced solids as the browser worker and samples the camera on each leg.

For an automated WebGL pass, run `PORT=4451 npm run gallery` and open [the gallery check](http://127.0.0.1:4451/astra/?house=fern-cottage&plot=0&check=1). Keep the tab active. It advances through ten homes, both plot settings, the ordinary Outside view, eight demos and three styles. It checks representative frames, room counts, cameras, shader compilation and WebGL errors. It runs at a reduced pixel ratio with ambient occlusion off. An uninterrupted pass ends at 540 cases. [The plot tour check](http://127.0.0.1:4451/astra/?house=fern-cottage&plot=1&check=tours) runs just the 30 plotted tour cases. Review screenshots separately at full quality. The development checks are excluded from the static build.

## Review queue

- Full screen. Start with [Fern Cottage in Basic](http://127.0.0.1:4317/astra/?house=fern-cottage&plot=1&style=Modern&view=outside&original=1) at 1512 × 945. Enter full screen and move the pointer down slowly from the top edge. Click Walk, return to Outside, open the More menu, then try Walk from 3D. Repeat with Astra and at 390 × 844 and 844 × 390. Check that hints sit below the controls and exiting full screen restores their position. To simulate a browser overlay on desktop, insert a transparent fixed element across the top 64 px with pointer events enabled and a high z-index after entering full screen.
- Room tour. At 320 × 568 and 390 × 844, use the room title to change stops, then pause, change style and advance. Drag the canvas and verify Continue and Exit. At 844 × 390, check that styles and playback share one row. Return to 2D and check that the zoom buttons are hidden on phones and present on desktop.
- Fireplace. Take the Library Lodge tour to the living room, look up above the mantel and toggle Plot. The shaft must cross the cornice without an open seam. Check the same join in Timber Hearth.
- Showers. Use the shower, quadrant, pentagon and walkin review cameras in all three styles. Check for glass seams through the curve, a clear walk-in entry and no panels against solid walls. Check the Atrium House downstairs bathroom where the window sill meets the shower.

- Pool and loungers. Inspect the inner rim, steps, water scale, cushion seams, headrest supports and ground contact.
- Garden and boundaries. Inspect branching, palm attachment, close foliage, density, winter appearance, gates and foreground visibility.
- Movement. Verify 2D arming, chosen heading, 3D entrance approach, door and gate clearance, camera roll and interrupted transitions.
- Interiors. Inspect kitchen floor joins, wall panels, furniture proportions, light leakage and bathroom fixtures across the examples.

All tasks use local fixtures. No OpenAI API key, generated scripts, uploaded plans or external rendering service are needed.

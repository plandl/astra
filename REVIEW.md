# Renderer review loop

1. Check the nested repository status and choose a single problem from the queue. Keep local edits by others intact. Use the resolved PlanDL plan and published specification for placement, dimensions and behaviour. Compare Basic visually and correct its omissions in Astra. Inferred decoration must respect declared geometry and options.
2. Run `npm test` for the baseline. The survey compiles each bundled drawing, resolves the three-house references and builds all three style variants. It checks finite geometry, normals, UVs, trim, lamps, gate collision, tree counts, kitchen finishes, lounger hinges and entrance movement. This is a geometry check. Visual approval requires the browser.
3. Run `npm start` on loopback. Run `npm run review` for matched Standard, Modern, Art Deco and Country camera links. Inspect the relevant views in a temporary browser tab. Compare them at the same size. Check a close-up and an overview, at least one oblique angle and a night view. Look for unsupported parts, gaps, clipping, implausible scale, repeated textures and incorrect shadows. Use the live Walk and gate controls to check movement.
4. Fix one observed problem in the smallest applicable renderer module. Preserve the compiler, the examples, the public API and the native 2D placement gesture. Add a regression test or a repeatable camera view.
5. Restart the local server after source changes. Revisit the same camera and check all styles. Run `npm test` and `git diff --check`. Only retain an improvement if the checks pass and the visual result is better. Document any remaining issues. Avoid changing working geometry to make a test pass.

## Review queue

- Pool and loungers. Inspect the inner rim, steps, water scale, cushion seams, headrest supports and ground contact.
- Garden and boundaries. Inspect branching, palm attachment, close foliage, density, winter appearance, gates and foreground visibility.
- Movement. Verify 2D arming, chosen heading, 3D entrance approach, door and gate clearance, camera roll and interrupted transitions.
- Interiors. Inspect kitchen floor joins, wall panels, furniture proportions, light leakage and bathroom fixtures across the examples.

All tasks use local fixtures. No OpenAI API key, generated scripts, uploaded plans or external rendering service are needed.

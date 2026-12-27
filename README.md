# Astra · PlanDL

Watch a two-storey floor plan assemble into a furnished house. Switch architectural styles while exploring the same layout.

## Run locally

Use Node.js 26 and a browser with WebGL 2.

```sh
git clone https://github.com/plandl/skin-lab.git
cd skin-lab
npm ci
npm start
```

Open [the local viewer](http://127.0.0.1:4317/astra/). Restart the server after changing source files because it bundles the app on startup. Run `npm test` for offline checks.

Run `npm run build` for a static `dist/astra/` directory. Serve it at `/astra/` with a trailing slash redirect from `/astra` preserving the query string. The logo, design tokens and licensed fonts come from the plandl.org site.

The server listens on loopback. Voice input and live code generation are inactive. The viewer needs no Codex login, API key or model credits.

## Explore the house

Click **3D Build** on the drawing for an outside flyover followed by a guided walkthrough. Pause, advance to the next room or stop to take control. Use **Outside** for an ordinary exterior view or **3D** for a cutaway. Style controls appear in 3D. Standalone houses without plots get a decorative garden sized to the building. The drawing fades as the walls rise, the upper floor moves into place and the camera tilts. **Floor plan** returns to the drawing. **Replay** runs the assembly again. The viewer respects reduced motion preferences.

- **Modern** pairs vertical timber with a dark metal roof and slim awnings.
- **Art Deco** uses limestone, slate, stepped trim and brass accents.
- **Country** combines brick, terracotta roof tiles, divided windows and green shutters.

Use the plan selector for the published examples or a self-contained local JSON file. The file stays in session storage in this tab. The bundled three-house site includes its hash references. Custom files must include their building plans.

**Basic** and **Astra** reload the same tab with the current viewer state. Compare the camera, floor, options and sun settings. Astra remembers the selected finish and light switches. In **2D**, **Walk** arms placement. Click a floor or drag to set the heading. In **3D** and **Outside**, **Walk** approaches the entrance, then proceeds through the door or gate if the route is clear. Steering cancels automatic movement. Click a gate individually or use **Gates** for all of them.

The tour worker uses the solid walking model to find an entrance, doorways and stairs. Disconnected rooms with standing space get a separate camera cut. Spaces too tight to stand in are reported at the end. With reduced motion enabled, advance through the stops manually.

Astra assembles each plan from its drawing when motion is enabled. See the [style guide](STYLE-GUIDE.md) for the mapping between language constructs and finishes and the [review guide](REVIEW.md) for the test and visual review workflow.

## Night and lights

Select **Night** in 3D to preview the house under moonlight. Open **Sun** for a particular date and time. Clicking **Night** again while the sun study is open closes it and switches to the opposite lighting preset.

Click a pendant, ceiling light or bedside lamp in the cutaway or while walking. **Lights** lists every indoor switch by storey, including fixtures hidden by the roof. **All on** and **All off** affect the interior. **Auto** clears overrides and lets the lamps follow the sun again. Choices persist through style changes and replay until the page reloads.

[Lighting](engine/lighting.js) uses room bounds, types and nightstand geometry from the compiled plan. The example has 24 fixtures. The shader supports 32 and approximates light containment with rectangular room bounds. [Floor shadows](engine/shadows.js) project furniture parts from each light into a texture atlas when the model or style changes. These shadows are static between rebuilds. Sun and moon shadows use the live directional shadow map.

[Furniture](engine/furniture.js) reshapes the sofa, beds and dining set using the compiled parts. PlanDL determines the dining table shape and supports. The viewer changes their finishes and styles the bouquet when the table has `"flowers": true`. The original walk collision shapes stay in place.

## Renderer

[Studio](engine/renderer.js) implements the 3D interface loaded by PlanDL's viewer. It batches geometry by finish, storey and assembly phase. The [animation](engine/assembly.js) uses the positions of storeys on the SVG drawing and transforms the 3D groups. [Styles](engine/styles.js) provide procedural surface textures and [ornaments](engine/ornaments.js) add instanced architectural details. Window treatments, entrance canopies, dining rugs and prints adapt to the resolved geometry. Plans without plots get a planted garden and approach paving.

The compiler, 2D drawing, toolbar, geometry primitives, sky and seasonal helpers come from [PlanDL](https://github.com/plandl/plandl). [Interaction](engine/interaction.js) and the base [material catalogue](engine/catalog.js) adapt MIT-licensed PlanDL 0.15.3 code for camera movement, picking, collisions, doors, mirrors, lamps and fireplaces. The two-storey example is adapted from PlanDL. Use the locked dependencies because the engine imports some internal helpers. The stock 3D viewer is used for the comparison page.

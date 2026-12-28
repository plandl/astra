# PlanDL Astra

[![Barn Loft’s Art Deco dining room at dusk in PlanDL Astra](art-deco-dining.jpg)](https://plandl.org/astra/?demo=build&style=Art+Deco)

[Watch a house take shape and start the guided tour](https://plandl.org/astra/?demo=build&style=Art+Deco) · [Open the floor plan](https://plandl.org/astra/)

Explore ten PlanDL houses, from a 56 m² cottage to a 243 m² home with three wings. Start with the floor plan, watch the house take shape and walk through it in Modern, Art Deco or Country style.

## Run locally

Use Node.js 26 and a browser with WebGL 2.

```sh
git clone https://github.com/plandl/astra.git
cd astra
npm ci
npm start
```

Open [the local viewer](http://127.0.0.1:4317/astra/). Restart the server after changing source files because it bundles the app on startup. Run `npm test` for offline checks.

Run `npm run build` for a static `dist/astra/` directory. Serve it at `/astra/` with a trailing slash redirect from `/astra` preserving the query string. The logo, design tokens and licensed fonts come from the plandl.org site.

For a plandl.org release, set `UMAMI_WEBSITE_ID` to the site's public `params.umami.websiteID` when running `npm run build`. The counter loads from `/u/script.js` on plandl.org and respects Do Not Track. Local previews and builds without the ID omit it.

The server listens on loopback. Voice input and live code generation are inactive. The viewer needs no Codex login, API key or model credits.

## House gallery

Choose a house in the upper left. **Plot** adds a landscaped site with a pool, loungers, a pavilion, a carport, a driveway and a pedestrian entrance. Every carport has 1.2 m paved walks to the front door and the ground-floor terrace steps. PlanDL routes the walks and can combine sections where they meet. Clear the checkbox to see the same building with illustrative planting. The gallery starts at Barn Loft. The [catalogue](houses/index.json) records the original IDs from the PlanDL 100 Houses collection. Each [site file](houses/) contains its house and pavilion plans.

| House | Area | Floors | Architectural feature |
| --- | ---: | ---: | --- |
| Fern Cottage | 55.82 m² | 1 | Compact plan with a covered end terrace |
| Glassfront House | 76.79 m² | 1 | Vaulted living room with garden-facing gable windows |
| Barn Loft | 104.85 m² | 2 | Loft bedroom, study gallery and sauna |
| T House | 126.3 m² | 1 | T-shaped plan with a separate kitchen wing |
| Sky Terrace | 127.24 m² | 2 | Roof terrace wrapping around the corner |
| Atrium House | 134.49 m² | 2 | Double-height living room with an open upper landing |
| Court House | 143.16 m² | 1 | Recessed entrance court and corner living room |
| Library Lodge | 168.97 m² | 2 | Library gallery with an upstairs studio |
| Timber Hearth | 221.74 m² | 2 | Side porch and double-height hearth |
| Three Wings | 242.53 m² | 1 | Three wings with an office and a self-contained guest flat |

## Rotate and mirror

Open **More (…)** in Astra or Basic. **Rotate 90°** turns the house clockwise. **Mirror** reflects the house left to right on the plan. The house keeps its orientation when you change floor, switch renderer or toggle **Plot**. In Walk, a person indoors moves with the room. The animations respect reduced motion.

Each gallery house has eight prebuilt placements on one fixed site. The gates, road, north, carport, pool, pavilion and planting stay in place. PlanDL routes paths to the new door and terrace and calculates sunlight for the new orientation. The build bundles the plot definitions with the viewer and writes all 80 complete PlanDL documents to `dist/plots/<house>/`. For an imported site the viewer tries the same turn on its main house and keeps the previous placement if PlanDL reports an error.

## Demos

The [Demos menu](showcase.js) opens one presentation at a time. Use the close button or Escape to return to exploration. Style controls remain available in 3D. During assembly, finish changes appear immediately and style-specific furniture geometry updates at the end of the animation.

- **Paper to house** plays straight through as the walls fold up, furniture arrives, storeys stack and the garden grows. **3D Build** follows the same sequence and automatically starts the room tour. Playback controls appear only when the tour begins.
- **Guided tour** flies over the roof, approaches the entrance and visits the rooms. Steer to explore freely. **Continue** returns to the point where you interrupted the tour. **Exit** leaves you in control at your current position. Switching **Plot** keeps the tour in its current room and preserves pause or playback.
- **Exploded view** separates the foundation, walls, furnishings and roof. From a single layer, **Back** shows all layers. Press it again to reassemble the house and return to the previous view.
- **Scale model** orbits a tabletop miniature. Drag to take over the camera. Use **Back** or Escape to leave.
- **Four seasons** circles the house as the calendar advances in **Time & Weather**. The date and location determine daylight, blossoms, leaves and snow.
- **Day to night** follows the clock from dawn through the morning departure, daylight, dusk and night to the next sunrise. The departure needs a gallery plot with its original driveway orientation. Both calendar demos loop until paused or closed. Pause or scrub the slider to inspect shadows and room lighting.
- Under **Weather**, choose **Fog**, **Rain**, **Storm** or **Snow** for an orbit around the house. Drag to take over the camera.
  **Snow** sets **Storm** in midwinter for windblown flakes, snowbanks and tyre tracks. Paths and entry steps stay clear. With reduced motion enabled the snow settles without falling flakes. Leaving Snow restores the previous date unless you chose another one.
- Under **At home**, choose **Cat**, **Coffee** or **TV** for a close-up. The seven shortcuts also work as direct links using `?demo=fog`, `rain`, `storm`, `snow`, `cat`, `coffee` or `tv`.

**Day to night**, **Four seasons** and **Weather** open **Time & Weather** on desktop. On phones, tap **Time & Weather** to show or hide the controls and compass while playback continues. Choose **Outside** to leave a demo.

Choose **Walk** during Fog, Rain, Storm or Snow to enter the house in the same weather. **Back** restores your saved weather without moving the walker.

The browser remembers your chosen date, time and weather across houses and visits. Adjust a slider or pause playback to keep that moment. Automatic demo playback and weather previews leave saved choices alone. **Reset** (the circular arrow on phones) restores 21 March at 14:00 and clear skies, keeping the location and north direction. On mobile the 3D view follows the space between the toolbar and the bottom controls as the panel opens or closes.

Try [Barn Loft in Art Deco on its plot](http://127.0.0.1:4317/astra/?house=barn-loft&plot=1&style=Art+Deco&view=outside) or [the Three Wings scale model](http://127.0.0.1:4317/astra/?house=three-wings&style=Country&demo=miniature).

## Explore the house

Click **3D Build** on the drawing for an outside flyover followed by a guided walkthrough. Pause, advance to the next room or stop to take control. On phones, tap the room name to jump to another room. Drag to look around, then choose **Continue** or **Exit**. Pinch to zoom the plan or the orbit view.

Use **Outside** for an ordinary exterior view or **3D** for a cutaway. Style controls appear in 3D. Standalone houses without plots get a decorative garden sized to the building. The drawing fades as the walls rise, the upper floor moves into place and the camera tilts. From **Walk**, **2D** and **Floor plan** lift the camera above the current floor and fade into the drawing. Choose **Paper to house** to replay the assembly. The viewer respects reduced motion preferences.

- **Modern** pairs vertical timber with a dark metal roof and slim awnings.
- **Art Deco** uses limestone, slate, stepped trim and brass accents.
- **Country** combines brick, terracotta roof tiles, divided windows and green shutters.

In the house selector, choose **Open plan file…** or **Paste PlanDL code…**. Paste the complete JSON and click **Open plan** or press Ctrl/⌘ + Enter. Compiler errors appear below the text area so you can correct them in place. The plan stays in session storage in this tab. The bundled three-house site includes its hash references. Custom files must include their building plans.

**Basic** and **Astra** share the same plan, camera or walking position, doors, floor, options and sun settings. Switching renderers ends the current demo. The first comparison builds the second view. Later switches reuse both renderers and crossfade in place unless you prefer reduced motion. Astra remembers the selected finish and light switches. In **2D**, plots open on the ground floor. The storey menu shows each available basement and upper floor, plus **All storeys** for side-by-side drawings. **Walk** arms placement on the selected floor. Click a floor or drag to set the heading. In **3D** and **Outside**, **Walk** approaches the entrance, then proceeds through the door or gate if the route is clear. Steering cancels automatic movement. Click a gate to open or close it.

Astra loads the route planner at startup and prepares the selected 3D scene and walk after drawing the floor plan. A changed plan replaces the prepared scene. Traffic, pedestrians and birds appear in ordinary exterior views with suitable roads, paths and perches. Removing **Plot** in 2D shows all storeys together.

The tour worker uses the solid walking model to find an entrance, doorways and stairs. Disconnected rooms with standing space get a separate camera cut. For a niche without standing space, the camera looks in from a nearby position. Any rooms with no usable viewpoint are reported at the end. With reduced motion enabled, advance through the stops manually.

Astra assembles each plan from its drawing when motion is enabled. Switching between **3D** and **Outside** replays the roof folds from **Paper to house** in the corresponding direction. Switching **Plot** in Walk keeps your position relative to the house, using a nearby clear point if the new landscaping blocks it. See the [style guide](STYLE-GUIDE.md) for the mapping between language constructs and finishes and the [review guide](REVIEW.md) for the test and visual review workflow.

On a single-storey plan with a gable above the living space, Astra follows the actual roof slopes over that room and its merged spaces. It adds raked panes above the windows where the gable has room for them. Try **Glassfront House** and look up from the dining area. The upper panes and sloped ceiling are visualization choices. They leave the PlanDL document and the Basic renderer unchanged.

The guided tour looks for a clear view of the gable, a gallery, a large window or a fireplace from a reachable spot. It can tilt up to show a high ceiling. The shared **3D Build** link starts at T House when no house is specified and uses a quicker approach to the front door. **Paper to house** keeps the full assembly sequence.

## Night and lights

Open **Time & Weather** in Astra 3D to set the date, time and location, or choose **Clear**, **Fog**, **Rain** or **Storm**. Move the clock past sunset to see the house at night. Choosing weather in a cutaway takes you outside. In 2D and Basic the daylight controls are called **Sun study**.

**Play** repeats the selected day when the time slider is active. Select the date to loop through the year at a fixed time. **Pause** holds the current position. Moving the slider or closing the panel stops playback.

In 2D, **Sun study** shows light through windows and approximate outdoor shadows from the declared buildings, trees and fences on a level plot. When the plot specifies `north`, the compass shows the bearing and **Fixed by plot**. Turn off **Plot** in a gallery house to try another orientation. For plans without a fixed bearing, drag the compass or use its arrow keys while a tour runs.

Click a pendant, ceiling light or bedside lamp while walking. The 3D cutaway hides overhead fixtures and keeps their illumination. Bedside lamps remain visible and clickable. Manual switches persist through style and plot changes until the page reloads. From outside at night, the glass shows the lit furniture and the light spilling from each room.

Switch from **Rain** to **Clear** to see reflections linger in the low spots as the paving dries. Roof tiles also lose their wet sheen. Drying is faster in sunlight and slower in fog. With reduced motion the water clears immediately.

[Lighting](engine/lighting.js) uses room bounds, types and nightstand geometry from the compiled plan. The shader supports 32 and approximates light containment with rectangular room bounds. [Floor shadows](engine/shadows.js) project furniture parts from each light into a texture atlas when the model or style changes. These shadows are static between rebuilds. Sun and moon shadows use the live directional shadow map.

[Furniture](engine/furniture.js) reshapes the sofa, beds and dining set using the compiled parts. PlanDL determines the dining table shape and supports. The viewer changes their finishes and styles the bouquet when the table has `"flowers": true`. The original walk collision shapes stay in place.

## Renderer

[Studio](engine/renderer.js) implements the 3D interface loaded by PlanDL's viewer. It batches geometry by finish, storey and assembly phase. The [animation](engine/assembly.js) uses the positions of storeys on the SVG drawing and transforms the 3D groups. [Styles](engine/styles.js) provide procedural surface textures and [ornaments](engine/ornaments.js) add instanced architectural details. Window treatments, entrance canopies, dining rugs and prints adapt to the resolved geometry. Plans without plots get a planted garden and approach paving.

The compiler, 2D drawing, toolbar, geometry primitives, sky and seasonal helpers come from [PlanDL](https://github.com/plandl/plandl). [Interaction](engine/interaction.js) and the base [material catalogue](engine/catalog.js) adapt MIT-licensed PlanDL 0.15.3 code for camera movement, picking, collisions, doors, mirrors, lamps and fireplaces. Use the locked dependencies because the engine imports some internal helpers. The stock 3D viewer is used for the comparison page.

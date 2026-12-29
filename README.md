# PlanDL Astra

[![Barn Loft’s Art Deco dining room at dusk in PlanDL Astra](art-deco-dining.jpg)](https://plandl.org/astra/?demo=build&style=Art+Deco)

[Watch a house take shape and start the guided tour](https://plandl.org/astra/?demo=build&style=Art+Deco) · [Open the floor plan](https://plandl.org/astra/)

PlanDL Astra turns a [PlanDL floor plan](https://plandl.org/docs/language/) into a furnished house you can walk through in your browser. PlanDL describes rooms, openings, furniture and the plot in a JSON file. Open your own file or explore ten houses, from a 56 m² cottage to a 243 m² home with three wings.

Choose **Basic** or **Astra** in the upper right to compare the same view. In Astra, switch between Modern, Art Deco and Country. Try the [Library Lodge terrace](https://plandl.org/astra/?review=lodge-terrace) to see how the finishes and upholstery change while the two armchairs stay facing each other across the coffee table.

[Explore Turret House](https://plandl.org/astra/?review=turret-house&style=Country) or open its [PlanDL file](examples/turret-house.plandl.json). Its two floors, bay, porch, stairs and gables use standard PlanDL geometry. The square corner is part of the upper landing. The reference photo’s raised tower and round windows are omitted.

## Run locally

Use Node.js 26.13 or later in the 26.x series and a browser with WebGL 2. The viewer runs locally without a Codex login, API key or model credits.

```sh
git clone https://github.com/plandl/astra.git
cd astra
npm ci
npm start
```

Open [the local viewer](http://127.0.0.1:4317/astra/). The server listens on loopback and bundles the app on startup. Restart it after changing source files.

Run `npm test` for offline checks. The lockfile pins the PlanDL packages to 0.15.4. That setup runs the ten gallery houses and skips the attic checks. The [install script](cliff-compat.mjs) adds support for beach and cliff boundaries to the installed compiler, SVG and 3D packages. If you disabled install scripts, run `node cliff-compat.mjs` before building.

### Include the attic and exterior spiral stairs

The hosted viewer includes the [attic studio](https://plandl.org/astra/?review=attic-stairs) and its [PlanDL file](examples/attic-stairs.plandl.json). To reproduce that build and run the full test suite, use the compiler and renderer revisions below. Astra uses internal viewer hooks that changed in PlanDL 0.16.0.

Run these commands from `astra` after `npm ci`. They create two sibling directories, `../astra-core` and `../astra-render`.

```sh
git clone https://github.com/plandl/plandl.git ../astra-core
git -C ../astra-core checkout --detach dd9afec2bffc2426185bdbf8ecc3199d8e9ffe47
npm --prefix ../astra-core ci
npm --prefix ../astra-core run build

git clone https://github.com/plandl/plandl-render.git ../astra-render
git -C ../astra-render checkout --detach a5c74b2c7a68aaa941462480ec765a45f716dfb3
npm --prefix ../astra-render ci
(cd ../astra-render && npm run try -- ../astra-core && npm run build)
npm run try -- ../astra-core ../astra-render
npm test
npm start
```

The last `npm run try` copies the compiled packages into Astra's `node_modules`. Run `npm ci` in Astra to restore the locked versions.

Switch Basic and Astra in the [garden view](http://127.0.0.1:4317/astra/?review=attic-stairs). The [office window](http://127.0.0.1:4317/astra/?review=attic-office) spans the ridge. The [landing side](http://127.0.0.1:4317/astra/?review=attic-landing) has two trapezoidal windows. The [floor plan](http://127.0.0.1:4317/astra/?example=attic-stairs) marks 2 m of clear height with dashed lines.

For angled windows with `"curtains":true`, Astra fits rotating vertical blinds in Modern and tied curtains in Art Deco and Country. Click the glass, slats or cloth to open or close each window's treatment. Changing style preserves the current position.

### Build the static viewer

Run `npm run build` for a static `dist/astra/` directory. Serve it at `/astra/` with a trailing slash redirect from `/astra` preserving the query string. The logo, design tokens and licensed fonts come from the plandl.org site.

For a plandl.org release, set `UMAMI_WEBSITE_ID` to the site's public `params.umami.websiteID` when running `npm run build`. The counter loads from `/u/script.js` on plandl.org and respects Do Not Track. Local previews and builds without the ID omit it.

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

## Details to explore

Compare the [entrance hall in Modern](https://plandl.org/astra/?review=entryway&style=Modern), [Art Deco](https://plandl.org/astra/?review=entryway&style=Art+Deco) and [Country](https://plandl.org/astra/?review=entryway&style=Country). The coat hooks, hanging clothes, seat cushions and shoes follow the hall furniture in the plan. Try opening a [panelled door](https://plandl.org/astra/?review=entry-doors&style=Art+Deco) and changing style while it swings. Modern uses one interior paint finish for its doors, linings, casings and skirting.

Choose an autumn date in **Time & Weather**. In Walk and Outside, leaves drift from deciduous trees even with the calendar paused. In Four Seasons the demo controls their motion, so you can pause or replay it. Reduced motion leaves the fallen foliage on the ground.

## Rotate and mirror

Open **More (…)** in Astra or Basic. **Rotate 90°** turns the house clockwise. **Mirror** reflects the house left to right on the plan. The house keeps its orientation when you change floor, switch renderer or toggle **Plot**. In Walk, a person indoors moves with the room. The animations respect reduced motion.

Each gallery house has eight prebuilt placements on one fixed site. The gates, road, north, carport, pool, pavilion and planting stay in place. PlanDL routes paths to the new door and terrace and calculates sunlight for the new orientation. The build bundles the plot definitions with the viewer and writes all 80 complete PlanDL documents to `dist/plots/<house>/`. For an imported site the viewer tries the same turn on its main house and keeps the previous placement if PlanDL reports an error.

## Demos

The **Demos** menu opens one presentation at a time. Use **Back**, **Exit** or Escape to return to exploration. Style controls remain available in 3D. During assembly, finish changes appear immediately and style-specific furniture geometry updates at the end of the animation.

- **Paper to house** plays straight through as the walls fold up, furniture arrives, storeys stack and the garden grows. **3D Build** follows the same sequence and automatically starts the room tour. Playback controls appear only when the tour begins.
- **Guided tour** flies over the roof and enters through the front door. It shows the main living room, kitchen, terrace and bedrooms when available. Halls can connect the stops. Bathrooms, storage and utility spaces stay off the itinerary. Steer to explore freely. **Continue** returns to the point where you interrupted the tour. **Exit** leaves you in control at your current position. Switching **Plot** keeps the tour in its current room and preserves pause or playback.
- **Exploded view** separates the foundation, walls, furnishings and roof. From a single layer, **Back** shows all layers. Press it again to reassemble the house and return to the previous view.
- **Scale model** orbits a tabletop miniature. Drag to take over the camera. Use **Back** or Escape to leave.
- **Four seasons** circles the house as the calendar advances in **Time & Weather**. The date and location determine daylight, blossoms, leaves and snow.
- **Day to night** follows the clock from dawn through the morning departure, daylight, dusk and night to the next sunrise. The departure needs a gallery plot with its original driveway orientation. Both calendar demos loop until paused or closed. Pause or scrub the slider to inspect shadows and room lighting.
- Under **Weather**, choose **Fog**, **Rain**, **Storm** or **Snow** for an orbit around the house. Drag to take over the camera.
  **Snow** sets **Storm** in midwinter for windblown flakes, snowbanks and tyre tracks. Paths and entry steps stay clear. With reduced motion enabled the snow settles without falling flakes. Leaving Snow restores the previous date unless you chose another one.
- Under **At home**, choose **Cat**, **Coffee** or **TV** for a close-up. The TV starts in standby. Click the screen to turn it on. The seven shortcuts also work as direct links using `?demo=fog`, `rain`, `storm`, `snow`, `cat`, `coffee` or `tv`.

**Day to night**, **Four seasons** and **Weather** open **Time & Weather** on desktop. On phones, tap **Time & Weather** to show or hide the controls and compass while playback continues. Choose **Outside** to leave a demo.

Choose **Walk** during Fog, Rain, Storm or Snow to enter the house in the same weather. **Back** restores your saved weather without moving the walker.

The browser remembers your chosen date, time and weather across houses and visits. Adjust a slider or pause playback to keep that moment. Automatic demo playback and weather previews leave saved choices alone. **Reset** (the circular arrow on phones) restores 21 March at 14:00 and clear skies, keeping the location and north direction. On mobile the 3D view follows the space between the toolbar and the bottom controls as the panel opens or closes.

Try [Barn Loft in Art Deco on its plot](https://plandl.org/astra/?house=barn-loft&plot=1&style=Art+Deco&view=outside) or [the Three Wings scale model](https://plandl.org/astra/?house=three-wings&style=Country&demo=miniature).

## Explore the house

In **Outside**, the camera frames the house and its nearest planting. Switch to the overhead **3D** view to see the whole plot. Click **3D Build** on the drawing for an outside flyover followed by a guided walkthrough. Pause, advance to the next room or stop to take control. On phones, tap the room name to jump to another room. Drag to look around, then choose **Continue** or **Exit**. Pinch to zoom the plan or the orbit view.

Use **Outside** for an ordinary exterior view or **3D** for a cutaway. Style controls appear in 3D. Standalone houses without plots get a decorative garden sized to the building. The drawing fades as the walls rise, the upper floor moves into place and the camera tilts. From **Walk**, **2D** and **Floor plan** lift the camera above the current floor and fade into the drawing. Choose **Paper to house** to replay the assembly. The viewer respects reduced motion preferences.

- **Modern** pairs vertical timber with a dark metal roof and slim awnings.
- **Art Deco** uses limestone, slate, stepped trim and brass accents.
- **Country** combines limewashed brick, terracotta roof tiles, divided windows and green shutters.

Click a chair at a desk or table to pull it out, then click again to tuck it in. The chair stops short of the nearest obstruction. This is a visual check. It does not certify accessibility or update the compiled walking model. Click individual kitchen cupboard doors to look inside, draw a pair of curtains by clicking either panel, switch the TV on or off, turn the coffee cup or pet the cat.

Click the coloured strip outside a fence in 2D or click the scenery in Astra’s 3D or Outside view. Choose **Neighbour**, **Forest**, **Field**, **Mountains**, **Beach**, **Road** or **Footpath**. A driveway keeps its road access. **Reset this side** restores the original setting. All plot trees stay visible as you orbit. Each flower bed keeps its planting positions, with cupped Modern flowers, layered Art Deco petals or mixed Country daisies. Turn off **Plot** to remove the surrounding property. Changes follow the drawing between views, rotations and plot toggles until you reload. Each neighbouring garden with enough space gets one two-storey house from the gallery, with real-time shadows. The forest floor follows the canopy and fades into the lawn. The [mountain view](https://plandl.org/astra/?review=mountains) uses three ridges shaped after the Almaty skyline. [Spring shrubs](https://plandl.org/astra/?review=shrubs) show flowering and evergreen species together. Run `npm run test:surroundings` to exercise the 343 combinations per house.

Astra fits the surroundings to each side of a polygonal plot, including angled boundaries, narrow recesses and courtyards. Roads and footpaths reserve space first. The remaining land is divided at equal distances from the competing edges. A garden too narrow for a full gallery house keeps its planting. A cliff facing another wing keeps the ground under that wing intact. Pedestrians and traffic use only continuous stretches of pavement and roadway.

**Beach** uses `"beyond":"beach"` on the plot or a single fence. [Preview the shoreline at Sky Terrace](https://plandl.org/astra/?review=beach&plot=1). The tide line moves gently across wet sand. Selecting adjacent sides creates a continuous shore. The property and its access paths stay in place.

Glassfront House, Atrium House and Three Wings have a beach behind the garden. [Watch the sunset at Atrium House](https://plandl.org/astra/?review=sunset) and move the clock in **Time & Weather** to follow the reflections across the waves. A clear sky brings out the colours at sunrise and sunset. Barn Loft, Sky Terrace and Timber Hearth face mountains across the back fence.

**Mountains** uses the PlanDL fence setting `"beyond": "cliff"`. Try [the mountain view at Sky Terrace](https://plandl.org/astra/?review=mountains&plot=1&style=Country). Outside the fence the land slopes down about three metres into a wooded hollow. The house, paths and garden stay level. **Basic** and 2D use a stone strip.

For a projecting living room, open the [three-gable example](https://plandl.org/astra/?review=house-plan-541&style=Country). The [roof notes](CROSS-GABLES.md) explain how to choose the end walls. Gutters follow the low eaves, with outlets where a post or uninterrupted exterior wall supports the downpipe.

In the house selector, choose **Open plan file…** or **Paste PlanDL code…**. Paste the complete JSON and click **Open plan** or press Ctrl/⌘ + Enter. Compiler errors appear below the text area so you can correct them in place. The plan stays in session storage in this tab. The bundled three-house site includes its hash references. Custom files must include their building plans.

**Basic** and **Astra** share the same plan, camera or walking position, doors, floor, options and sun settings. Switching renderers ends the current demo. The first comparison builds the second view. Later switches reuse both renderers and crossfade in place unless you prefer reduced motion. Astra remembers the selected finish and light switches. In **2D**, plots open on the ground floor. The storey menu shows each available basement and upper floor, plus **All storeys** for side-by-side drawings. **Walk** arms placement on the selected floor. Click a floor or drag to set the heading. In **3D** and **Outside**, **Walk** approaches the entrance, then proceeds through the door or gate if the route is clear. Steering cancels automatic movement. Click a gate to open or close it.

Astra loads the route planner at startup and prepares the selected 3D scene and walk after drawing the floor plan. A changed plan replaces the prepared scene. Traffic, pedestrians and birds appear in ordinary exterior views with suitable roads, paths and perches. Removing **Plot** in 2D shows all storeys together.

The status indicator shows when Astra is preparing the scene, changing the plot or calculating the tour. The tour worker starts at the entrance and searches the house and terrace first. It expands the search to the whole plot if a room needs a longer approach. If the worker fails, the browser calculates the route in small batches between frames.

Disconnected rooms with standing space get a separate camera cut. For a niche without standing space, the camera looks in from a nearby position. Any rooms with no usable viewpoint are reported at the end. With reduced motion enabled, advance through the stops manually.

Astra assembles each plan from its drawing when motion is enabled. Switching between **3D** and **Outside** replays the roof folds from **Paper to house** in the corresponding direction. Switching **Plot** in Walk keeps your position relative to the house, using a nearby clear point if the new landscaping blocks it. See the [style guide](STYLE-GUIDE.md) for the mapping between language constructs and finishes and the [review guide](REVIEW.md) for the test and visual review workflow.

On a single-storey plan with a gable above the living space, Astra follows the actual roof slopes over that room and its merged spaces. It adds raked panes above the windows where the gable has room for them. Try **Glassfront House** and look up from the dining area. The upper panes and sloped ceiling are visualization choices. They leave the PlanDL document and the Basic renderer unchanged.

The guided tour looks for a clear view of the gable, a gallery, a large window or a fireplace from a reachable spot. It can tilt up to show a high ceiling. The shared **3D Build** link starts at T House when no house is specified and uses a quicker approach to the front door. **Paper to house** keeps the full assembly sequence.

## Night and lights

Open **Time & Weather** in Astra 3D to set the date, time and location, or choose **Clear**, **Fog**, **Rain** or **Storm**. Move the clock past sunset to see the house at night. Choosing weather in a cutaway takes you outside. In 2D and Basic the daylight controls are called **Sun study**.

**Play** repeats the selected day when the time slider is active. Select the date to loop through the year at a fixed time. **Pause** holds the current position. Moving the slider or closing the panel stops playback.

Change the city in **Time & Weather** to see the surrounding trees change. Six planting palettes distinguish gardens and woodland, including fruit trees in Almaty gardens, birches and conifers in Helsinki, and palms and broadleaf evergreens in Singapore. Custom coordinates use nearby cities or a regional approximation. The trees specified by the plan keep their original species.

In 2D, **Sun study** shows light through windows and approximate outdoor shadows from the declared buildings, trees and fences on a level plot. A plot’s `north` sets the initial bearing. Drag the compass, use its arrow keys or enter degrees in the location picker to study a different orientation, even during a tour. This changes the sunlight without moving the site or editing the plan.

Click a pendant, ceiling light or bedside lamp while walking. The 3D cutaway hides overhead fixtures and keeps their illumination. Bedside lamps remain visible and clickable. Manual switches persist through style and plot changes until the page reloads. From outside at night, the glass shows the lit furniture and the light spilling from each room.

Switch from **Rain** to **Clear** to see reflections linger in the low spots as the paving dries. Roof tiles also lose their wet sheen. Drying is faster in sunlight and slower in fog. With reduced motion the water clears immediately.

[Lighting](engine/lighting.js) uses room bounds, types and nightstand geometry from the compiled plan. The shader supports up to 32 lights. A wall mask approximates contact shadows and light spill through openings. Opaque doors change that mask as they pass 45% open. [Floor shadows](engine/shadows.js) project furniture parts from each light into a texture atlas when the model or style changes. The floor shadows update after a chair or cupboard finishes moving. Sun and moon shadows use the live directional shadow map.

[Furniture](engine/furniture.js) reshapes the sofa, beds and dining set using the compiled parts. PlanDL determines the dining table shape and supports. The viewer changes their finishes and styles the bouquet when the table has `"flowers": true`. The original walk collision shapes stay in place.

## Renderer

[Astra](engine/renderer.js) implements the 3D interface loaded by PlanDL's viewer. It batches geometry by finish, storey and assembly phase. The [animation](engine/assembly.js) uses the positions of storeys on the SVG drawing and transforms the 3D groups. [Styles](engine/styles.js) provide procedural surface textures and [ornaments](engine/ornaments.js) add instanced architectural details. Window treatments, entrance canopies, dining rugs and prints adapt to the resolved geometry. Plans without plots get a planted garden and approach paving.

The [PlanDL compiler](https://github.com/plandl/plandl) resolves the plan. [PlanDL Render](https://github.com/plandl/plandl-render) provides the 2D drawing, toolbar, Basic renderer, geometry primitives, sky and seasonal helpers. [Interaction](engine/interaction.js) and the base [material catalogue](engine/catalog.js) adapt MIT-licensed PlanDL 0.15.3 code for camera movement, picking, collisions, doors, mirrors, lamps and fireplaces.

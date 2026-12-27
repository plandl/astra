# PlanDL rendering guide

The [language](https://plandl.org/spec.txt) and [add-ons](https://plandl.org/addons.txt) define the geometry. The [examples](https://plandl.org/examples/) exercise it. Astra and Basic share a PlanDL 0.15.4 scene. Rotation, floor heights, table shapes, clearances, stairs, window openings, garden placements and routes belong to the plan. A finish may change the shape of visible upholstery or trim without moving an object.

| Element | Basic scene | Modern | Art Deco | Country |
| --- | --- | --- | --- | --- |
| Exterior wall and roof | Wall faces, pitches and tiled slopes | Vertical cedar and standing seam | Limestone and slate | Brick and clay tile |
| Doors and windows | Openings, frames, leaves and glazing | Slim dark frames | Deep green and gold trim | Cream trim and green doors |
| Room trim | Wall solids and openings | Light baseboard and plain walls | Stepped cornice and framed living room panels | Beadboard in living rooms and circulation spaces |
| Kitchen floor | Can share a continuous floor slab | Ceramic tile | Geometric ceramic tile | Ceramic tile |
| Floors and stairs | Slabs, steps and landings | Pale timber | Dark wood | Honey wood |
| Dining table | Shape, supports and optional flowers | Dark accents | Brass accents | Timber |
| Dining chairs | Seat, legs and back | Rounded upholstered shell | Fluted reclined back | Framed back |
| Beds and seating | Mattress, linen and cushions | Slim profile | Fluted upholstery | Slatted headboard and softer edges |
| Bathroom | Fixture-specific parts | Clean rounded profiles | Stepped details | Traditional profiles |
| Showers | Compiled tray, entry and screen shapes | Square rain head, slim dark frame and linear drain | Stepped octagonal head, brass rails and teal tiles | Bell-shaped rose, porcelain controls and cream subway tiles |
| Terrace loungers | Raised block at head | Continuous pad | Three seat sections and brass frame | Five sections and wood frame |
| Pool | Recess, water, stone rim and steps | Pale paving and blue water | Green coping and turquoise water | Warm paving and sand coping |
| Fences | Segments, posts and gate gaps | Horizontal rails | Accented balusters | Close pickets |
| Trees | Trunk and seasonal crown parts | Cool greens | Deep greens | Warm greens |
| Fireplaces | Stone mantel surround, dark lining and grate | Honed stone, graphite insert and oak shelf | Fluted green pilasters, stepped mantel and brass fan | Red brick, stone arch and timber beam on corbels |
| Freestanding stoves | Metal case, glass door and flue | Cast iron on a pedestal | Emerald case and graduated brass vents | Enamel case, copper trim and rounded feet |
| Chimneys | Stack, cap and flue dimensions | Graphite jacket and metal hood | Limestone, stepped green crown and bronze bands | Corbelled brick and clay pot |
| Bushes, flowers and paths | Native forms and routes | Cool paving, pale blooms | Warm stone, pink blooms | Clay paving, purple blooms |
| Plot edges | Material strips | Flat-roof neighbours | Deep green pitched roofs | Red pitched roofs |
| Garage, car and carport | Vehicle and roof parts | Blue-grey X7-inspired SUV | Green Range Rover-inspired SUV | Red pickup with an open bed |
| Porch bench | Plan seat and supports | Cedar slats on steel sleds | Channel upholstery and brass | Plank seat on turned legs |
| Wardrobes | Cases and hinged doors | Flush front and edge pull | Stepped inlay and brass discs | Framed panel and vertical boards |
| Desks and vanities | Worktop and knee space | Slim top and metal supports | Walnut and brass trim | Timber top and turned legs |
| Indoor plants | Pots and foliage | Stoneware and lance leaves | Fluted pot and pleated blades | Terracotta and twisted leaves |
| Entry mat | Mat footprint | Striped coir | Clipped corners and sunburst | Braided oval |
| At home | Sofa and coffee table | Blue-grey cat and stoneware cup | Tuxedo cat and gilt cup | Ginger tabby and clay cup |
| Other furniture, options and sites | Compiler forms and chosen variants | Modern material palette | Deco material palette | Country material palette |

Both viewers use 1.20 m fences and gates along ROAD edges and 1.80 m elsewhere. Posts project 100 mm above the fence and gates clear the ground by 50 mm. These visual defaults do not certify local code compliance. Gates at least 3 m wide have paired inward-opening leaves. Narrower gates have a single leaf. Stair and terrace railings keep their original heights.

Each tree in the plan keeps its species, location, nominal spread and height. In exterior views, Astra adds trees to spare lawn near the fence, around neighbouring houses and in the distance. The positions stay the same across finishes. The cutaway hides the extra trees inside the plot. Illustrative planting, road markings, paving joints, crops and neighbouring houses leave walking routes and sun studies unchanged. Raised and curved terrain, decorative borders and arbitrary external plan retrieval are outside this viewer's scope.

The sample has a hand-composed garden and façade. Other houses use measured wall spans for exterior trim, entry canopies and dining prints. Dining rugs fit within room bounds. Only standalone houses without plots get generated flower beds and approach paving. Table bouquets follow the flowers flag. Half rooms skip the rectangular trim pass. Unrecognised fixture layouts keep native parts. The matrix describes design intent and the implemented families, not an assertion that every possible variant has a bespoke model.

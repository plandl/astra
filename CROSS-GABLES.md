# A cross gable over the living room

**Use the existing roof syntax for this house.** The living room projects beyond its neighbours, so it already has a separate front edge. The two long slopes of the main roof meet the projecting roof in two valleys. The porch and side terrace can each have a lower lean-to.

Open [the furnished example](examples/projecting-gable.plandl.json) in Astra and look from the entrance. It is a 98.17 m² interpretation of the reference, with three bedrooms, a dressing room, two bathrooms and a utility room. The drawing puts the entrance at the top. From outside, looking back at the front door, the terrace appears on the left.

## 1. Use three named gables today

In the example the bedroom and kitchen fronts end at 8,000 mm. The living room reaches 9,300 mm. Its 1,300 mm projection gives PlanDL an independent eave to turn into a gable.

```json
{
  "roof": {
    "type": "gable",
    "pitch": 30,
    "overhang": 400,
    "gables": ["Bed.left", "Kitchen.right", "Living.top"]
  },
  "roof:2": { "over": "Porch", "type": "shed", "down": "top" },
  "roof:3": { "over": "Terrace", "type": "shed", "down": "right" }
}
```

`Bed.left` and `Kitchen.right` select opposite ends of the main ridge. `Living.top` selects the end of the perpendicular ridge. The compiler calculates the valley intersections. Keep the porch roof separate so its canopy does not extend the living room's front eave.

Each of the three tall windows uses `"tall": "ceiling"`. Astra follows the soffit above living rooms in one-storey homes. A compact opening with a ridge above its middle gets a pentagonal upper pane between two trapezoids. Taller and wider openings retain a centre mullion.

[View House 541 from the front](https://plandl.org/astra/?review=house-plan-541&style=Country) or [inspect the roof valleys](https://plandl.org/astra/?review=roof-541&style=Country).

## 2. Add an explicit window choice if the author needs control

This proposed syntax would let either renderer distinguish ordinary glazing from a window that continues into the gable.

```json
{
  "window:2": { "wall": "top", "offset": 1455, "width": 1340, "tall": "ceiling", "head": "gable" }
}
```

Check that the opening sits under an exposed gable, has a clear vaulted space behind it and leaves room for a frame. Clip the upper glass to the lower of the inner and outer roof profiles. Preserve the existing window footprint in 2D. Keep the whole opening aligned in 3D, including the reveal, frame, glass and shadow cutout.

## 3. Add a local cross gable for a flush façade

Today a named wall selects its **entire straight eave**. If the living room were flush with the bedrooms and kitchen, selecting its wall could turn the whole front into a gable and conflict with the end gables. A proposed extension on the storey's single roof could limit the new gable to a room's frontage.

```json
{
  "roof": {
    "type": "gable",
    "gables": ["Bed.left", "Kitchen.right"],
    "cross_gables": [{ "wall": "Living.top", "pitch": 32 }]
  }
}
```

Use the room's exposed wall span as the width and the inward perpendicular as the ridge direction. Inherit pitch and overhang unless specified. Reject overlapping spans, walls with a storey above them and ridges that cannot meet a main slope. Solve the intersection once in PlanDL so both renderers share the valleys and eaves. Split gutters at valleys and keep downpipes clear of openings. Rotate and mirror the wall reference with the plan.

**Recommendation** — Start with the existing example. Add the third option if a second example needs a gable on a continuous façade or an independent pitch. One roof can span several rooms, so a direction on every room would introduce conflicting instructions.

## Verification

The example passes `plandl check examples/projecting-gable.plandl.json --strict` with PlanDL 0.15.4. All four rotations and their reflections produce three upper panes with finite geometry. These checks cover the generated geometry and route. The photograph does not establish exact heights or pitches.

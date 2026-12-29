// The viewer and its neighbouring exteriors share one copy of each plan.
import fernCottage from "./houses/fern-cottage.plandl.json" with { type: "json" };
import glassfrontHouse from "./houses/glassfront-house.plandl.json" with { type: "json" };
import barnLoft from "./houses/barn-loft.plandl.json" with { type: "json" };
import tHouse from "./houses/t-house.plandl.json" with { type: "json" };
import skyTerrace from "./houses/sky-terrace.plandl.json" with { type: "json" };
import atriumHouse from "./houses/atrium-house.plandl.json" with { type: "json" };
import courtHouse from "./houses/court-house.plandl.json" with { type: "json" };
import libraryLodge from "./houses/library-lodge.plandl.json" with { type: "json" };
import timberHearth from "./houses/timber-hearth.plandl.json" with { type: "json" };
import threeWings from "./houses/three-wings.plandl.json" with { type: "json" };

export const sites = {
  "fern-cottage": fernCottage,
  "glassfront-house": glassfrontHouse,
  "barn-loft": barnLoft,
  "t-house": tHouse,
  "sky-terrace": skyTerrace,
  "atrium-house": atriumHouse,
  "court-house": courtHouse,
  "library-lodge": libraryLodge,
  "timber-hearth": timberHearth,
  "three-wings": threeWings,
};

import { animateWater, poolMap, poolColors } from "./pool.js";
import { gardenColors } from "./garden.js";
import { designs, finishes, finishRelief } from "./styles.js";
import * as T from "three";
import { textureFor } from "../node_modules/@plandl/3d/dist/textures.js";
import { addSnow } from "../node_modules/@plandl/3d/dist/season-look.js";
import {
  LOOKS,
  PLANT_ROLES,
  NO_SNOW,
  FACETED,
  SEE_THROUGH,
} from "./catalog.js";

export const surfaces = {
  Walls: ["outer-wall"],
  Roof: ["roof-tile", "roof"],
  Frames: ["frame"],
  Doors: ["door"],
  Interior: ["inner-wall"],
  Floor: ["floor"],
  Tile: ["tile"],
  Shower: ["shower-tile"],
  Fabric: ["soft", "linen"],
  Timber: ["wood", "panel"],
};
const trim = {
  frame: "#253233",
  soffit: "#855b3b",
  fascia: "#2b3030",
  door: "#8c4727",
  pane: "#4c7186",
  glass: "#8eb9c9",
  "inner-wall": "#fff4df",
  ceiling: "#fff9ed",
  soft: "#778e84",
};

// A tile of fine soil and overlapping bark chips, at garden scale.
function mulch() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d");
  let seed = 611;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  g.fillStyle = "#402a21";
  g.fillRect(0, 0, 512, 512);
  const chips = [
    "#281b18",
    "#4d3425",
    "#39221a",
    "#654834",
    "#75533b",
    "#563622",
  ];
  for (let i = 0; i < 6500; i++) {
    const length = 2 + rand() ** 3 * 19;
    g.setTransform(1, 0, 0, 1, 512 * rand(), 512 * rand());
    g.rotate(rand() * Math.PI);
    g.fillStyle = chips[Math.floor(rand() * chips.length)];
    g.fillRect(-length * 0.5, 0, length, 1 + length * 0.26);
    g.fillStyle = "#daa86848";
    g.fillRect(-length * 0.38, 0, length * 0.74, 0.94);
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(1 / 0.74);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function boards(metal) {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d");
  let seed = 109;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const step = metal ? 256 : 64;
  for (let x = 0; x < 1024; x += step) {
    g.fillStyle = metal
      ? "#364148"
      : ["#b57142", "#b67849", "#c18152", "#aa6a42", "#ca925e"][
          Math.floor(random() * 5)
        ];
    g.fillRect(x, 0, step, 1024);
    for (let j = 0; j < (metal ? 120 : 740); j++) {
      g.fillStyle = random() < 0.55 ? "#180a0412" : "#ffebbd14";
      g.fillRect(
        x + random() * step,
        random() * 1230 - 210,
        random() * 1.8,
        random() * 240,
      );
    }
    g.fillStyle = metal ? "#192126" : "#58321f";
    g.fillRect(x, 0, metal ? 7 : 3, 1024);
    g.fillStyle = metal ? "#7d8588" : "#d59766";
    g.fillRect(x + (metal ? 7 : 3), 0, metal ? 4 : 2, 1024);
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(1 / 1.92);
  map.anisotropy = 8;
  return map;
}

// The renderer owns the default maps. The caller owns generated maps, which
// can be shared by snapshots, plans and multiple materials in a surface.
export class SkinLibrary {
  relief = new Map();
  styles = new Map();
  materials = new Map();
  defaults = new Map();
  constructor(season) {
    for (const [key, spec] of Object.entries(LOOKS)) {
      const map =
        key === "water" || key === "deck"
          ? poolMap(key === "water")
          : key === "soil"
            ? mulch()
            : key === "outer-wall"
              ? boards(false)
              : key === "roof-tile"
                ? boards(true)
                : (textureFor(key === "path" ? "terrace" : key) ?? null);
      const transparent = SEE_THROUGH.has(key);
      const mat = new T.MeshStandardMaterial({
        name: key,
        map,
        transparent,
        depthWrite: !transparent,
        opacity: spec.opacity ?? 1,
        color:
          trim[key] ??
          (map || (PLANT_ROLES[key] && PLANT_ROLES[key] !== "bloom")
            ? "white"
            : spec.colour),
        roughness: key === "roof-tile" ? 0.5 : spec.roughness,
        metalness: key === "roof-tile" ? 0.32 : (spec.metalness ?? 0),
        flatShading: FACETED.has(key),
        side: FACETED.has(key) ? T.DoubleSide : T.FrontSide,
        vertexColors: !!PLANT_ROLES[key],
      });
      if (key === "soil") {
        mat.bumpMap = map;
        mat.bumpScale = 0.005;
      }
      if (!NO_SNOW.has(key)) addSnow(mat, season, { grass: key === "lawn" });
      if (key === "water") {
        animateWater(mat);
        mat.bumpMap = map;
        mat.bumpScale = 0.024;
        mat.roughness = 0.17;
        mat.metalness = 0.09;
        mat.opacity = 0.93;
      }
      if (key === "pane") mat.emissive.set("#ffbc72");
      if (key === "shower-glass") {
        // A clear face and a stronger reflection at grazing angles. Stay
        // independent of the window darkening used by Outside at dusk.
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <opaque_fragment>",
            `float rim = pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.), 4.);
             diffuseColor.a += 0.42 * rim;
             outgoingLight += vec3(.16,.23,.25)*rim;
             #include <opaque_fragment>`,
          );
        };
        mat.customProgramCacheKey = () => "shower-glass";
      }
      if (key === "lens") mat.emissive.set("#eef4ff");
      this.materials.set(key, mat);
      this.defaults.set(key, {
        color: mat.color.clone(),
        map,
        roughness: mat.roughness,
        metalness: mat.metalness,
      });
    }
    this.style("Modern");
  }
  style(name) {
    const design = designs[name];
    if (!this.styles.has(name)) {
      this.styles.set(name, finishes(name));
      this.relief.set(name, {
        Walls: finishRelief(name, false),
        Roof: finishRelief(name, true),
      });
    }
    this.apply(this.styles.get(name), this.relief.get(name));
    // Keep the Rover's narrow LED strips red under the night exposure and
    // leave headroom for the brighter brake pulse during departure.
    this.materials
      .get("brake")
      .emissive.set(name === "Art Deco" ? "#960019" : "#ff2a12");
    for (const [key, color] of Object.entries({
      ...gardenColors(name),
      ...poolColors(name),
      ...design.colors,
      "door-lining":
        name === "Modern" ? design.colors.lacquer : design.colors.frame,
    }))
      this.materials.get(key).color.set(color);
    for (const key of ["metal", "dark", "floor"]) {
      const mat = this.materials.get(key);
      if (!design.colors[key]) mat.color.copy(this.defaults.get(key).color);
    }
    if (name === "Country") this.materials.get("floor").color.set("#b78961");
  }
  apply(snapshot, relief = {}) {
    for (const [name, keys] of Object.entries(surfaces)) {
      const skin = snapshot[name];
      for (const key of keys) {
        const mat = this.materials.get(key),
          spec = skin ?? this.defaults.get(key);
        mat.map = spec.map;
        const detail = spec.map && relief[name];
        mat.bumpMap = detail ?? spec.map;
        mat.roughnessMap = detail ?? null;
        mat.bumpScale =
          name === "Roof" ? 0.018 : name === "Walls" ? 0.009 : 0.002;
        mat.color.set(spec.color ?? 0xffffff);
        mat.roughness = spec.roughness;
        mat.metalness = spec.metalness ?? 0;
        mat.needsUpdate = true;
      }
    }
  }
  dispose() {
    for (const pack of this.relief.values())
      for (const texture of Object.values(pack)) texture.dispose();
    for (const pack of this.styles.values())
      for (const item of Object.values(pack)) item.map.dispose();
    for (const { map } of this.defaults.values()) map?.dispose();
    for (const mat of this.materials.values()) mat.dispose();
  }
}

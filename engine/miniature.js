import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { addSnow } from "../node_modules/@plandl/3d/dist/season-look.js";
import { miniatureGarden } from "./miniature-garden.js";

// Board dimensions in metres. Only the supplied house has an invented garden.
// The frame follows the entrance when the sample is turned or mirrored.
export function boardFrame(model, site, demo) {
  const { min, max } = model.bounds;
  const ground = model.ground / 1000;
  const w = (max.x - min.x) / 1000,
    d = (max.y - min.y) / 1000;
  const margin = Math.max(0.4, Math.min(w, d) * 0.07);
  const width = demo ? 16.5 : w + margin * 2;
  const depth = demo ? 18 : d + margin * 2;
  const center = demo
    ? new T.Vector3(4.65, 4.9, ground).applyMatrix4(site.matrix)
    : new T.Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, ground);
  return { width, depth, center, height: max.z / 1000 - ground };
}

export function miniatureCamera({ model, site, demoGarden, camera, canvas }) {
  const { width, depth, center, height } = boardFrame(model, site, demoGarden);
  const span = Math.hypot(width, depth);
  const target = center.clone();
  target.z += height * (demoGarden ? 0.18 : 0.27);
  // Leave space for the caption and the two rows of tools on tablets.
  const { clientHeight: h, clientWidth: w } = canvas;
  const inset = h <= 580 ? 78 : w >= 1150 ? 101 : w > 700 ? 132 : 175;
  const available = T.MathUtils.clamp(1 - (2 * inset) / h, 0.44, 0.79);
  const fov = 26;
  const size = Math.max(
    (span * (demoGarden ? 0.55 : 0.64) + height * 0.58) / available,
    (span * 1.12) / camera.aspect,
    (height * 1.38) / available,
  );
  const distance = size / (2 * Math.tan(T.MathUtils.degToRad(fov / 2)));
  const offset = new T.Vector3(0.57, -0.86, 0.54).normalize();
  if (demoGarden) offset.transformDirection(site.matrix);
  return {
    position: target.clone().addScaledVector(offset, distance),
    target,
    fov,
  };
}

// A seamless photographic sweep. Two soft contact shadows, one displaced away
// from the key, keep the plinth grounded even outside the sun's shadow frustum.
function tabletop(width, depth, unit) {
  const material = new T.ShaderMaterial({
    uniforms: {
      edge: { value: new T.Vector2(width / 2, depth / 2) },
      unit: { value: unit },
      paper: { value: new T.Color() },
      shadow: { value: new T.Vector2() },
    },
    vertexShader: `
      varying vec2 p;
      void main(){
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec2 edge, shadow;
      uniform vec3 paper;
      uniform float unit;
      float dist(vec2 q){
        return length(max(abs(q) - edge, vec2(0.))) / unit;
      }
      void main(){
        float contact = .79 * exp(-dist(p) * 2.95);
        float penumbra = .48 * exp(-dist(p - shadow * unit) * .55);
        float falloff = exp(-pow(length(p / unit + vec2(9., 4.)) * .044, 2.));
        vec3 tint = mix(vec3(.68,.76,.84), vec3(1.37,1.25,1.11), falloff);
        gl_FragColor = vec4(paper * tint * (1. - contact) * (1. - penumbra), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const plane = new T.Mesh(new T.PlaneGeometry(1000, 1000), material);
  plane.userData.noAO = true;
  return plane;
}

// A fine mottled felt surface for the turf and a long, close grain on the ply.
function grain(wood) {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  let seed = 171;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  for (let y = 0; y < n; y++) {
    const row = wood ? rand() * 0.18 : 0;
    for (let x = 0; x < n; x++) {
      const i = (x + y * n) * 4;
      const v = 1 - row - rand() * (wood ? 0.09 : 0.46);
      data[i] = data[i + 1] = data[i + 2] = v * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new T.DataTexture(data, n, n);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.repeat.set(wood ? 3 : 7, wood ? 0.3 : 7);
  texture.needsUpdate = true;
  return texture;
}

function buildBoard(viewer) {
  const { model, site, demoGarden } = viewer;
  const { center, width, depth } = boardFrame(model, site, demoGarden);
  const unit = Math.min(width, depth) / 16.5;
  const board = new T.Group();
  if (demoGarden) board.applyMatrix4(site.matrix);
  board.position.copy(center);
  function layer(top, bottom, inset, color, finish) {
    const h = (top - bottom) * unit;
    const mesh = new T.Mesh(
      new RoundedBoxGeometry(
        width - 2 * inset * unit,
        depth - 2 * inset * unit,
        h,
        2,
        Math.min(h * 0.42, unit * 0.067),
      ),
      new T.MeshStandardMaterial({ color, roughness: 0.77, ...finish }),
    );
    mesh.position.z = (top + bottom) * 0.5 * unit;
    mesh.receiveShadow = true;
    board.add(mesh);
    return mesh;
  }
  const felt = layer(0, -0.16, 0, 0x84974a, { map: grain(false) });
  felt.position.z -= 0.002;
  addSnow(felt.material, viewer.masks, { grass: true });
  layer(-0.16, -0.26, -0.13, 0xb58a53, { metalness: 0.42, roughness: 0.35 });
  layer(-0.26, -0.8, -0.13, 0xd7a976, { map: grain(true) });
  layer(-0.8, -0.86, -0.09, 0x71452c);
  layer(-0.86, -0.99, 0.04, 0xb08254);
  const sweep = tabletop(width, depth, unit);
  sweep.position.z = -0.99 * unit;
  board.add(sweep);
  const garden = demoGarden && miniatureGarden();
  if (garden) {
    garden.position.set(-4.65, -4.9, 0);
    board.add(garden);
  }
  const uniforms = sweep.material.uniforms;
  board.update = (v) => {
    const dir = v.key.position.clone().sub(v.key.target.position);
    dir.transformDirection(board.matrixWorld.clone().invert());
    uniforms.shadow.value.set(-dir.x, -dir.y).multiplyScalar(1.68);
    uniforms.paper.value.set(0xe1d8c8).lerp(new T.Color(0x2a394d), v.dusk);
    v.scene.background.copy(uniforms.paper.value).multiplyScalar(0.84);
    if (garden) garden.update(v.season, v.dusk, !!v.options.sun);
  };
  viewer.scene.add(board);
  board.updateMatrixWorld();
  return board;
}

// Studio.set has just restored its normal garden, lights and fog. Only replace
// the surroundings for a complete exterior. Leave excavations open and keep
// all authored plot objects, picking and walk geometry under PlanDL's control.
export function stageMiniature(v) {
  const active = v.inMiniature;
  const mounted = !!active && !v.model.groundHoles?.length && v.cutKey === -1;
  if (mounted) v.board ??= buildBoard(v);
  if (v.board) v.board.visible = mounted;
  v.ground.visible = v.sky.mesh.visible = !mounted;
  if (v.context) v.context.visible = !mounted;
  if (mounted) {
    if (v.garden) v.garden.visible = v.near.visible = false;
    for (const b of v.buckets)
      if (b.phase === "backdrop") b.mesh.visible = false;
    v.scene.fog = null;
    v.board.update(v);
  }
  const studio = active && !v.options.sun;
  v.key.shadow.radius = studio ? 7.5 : 3.8;
  if (!studio) return;
  v.key.color.set(v.dusk ? 0xa8caff : 0xffe4bf);
  v.key.intensity = v.dusk ? 1.12 : 4.25;
  v.fill.color.set(v.dusk ? 0x92baff : 0xd8eaff);
  v.fill.groundColor.set(v.dusk ? 0x9e8583 : 0xffdbb7);
  v.fill.intensity = 0.43;
  v.scene.environmentIntensity = v.dusk ? 0.065 : 0.32;
  v.renderer.toneMappingExposure = v.dusk ? 1.25 : 0.84;
}

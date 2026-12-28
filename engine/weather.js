import * as T from "three";
import { wetPaving } from "./weather-paving.js";
import { snowBanks } from "./snow.js";

// Day and night stay independent of the weather. Leave explicit Sun study
// positions alone, and keep the cutaway as clear as the original drawing.
export function weatherSun(mode, night) {
  if (mode === "fog" && !night) return { azimuth: 9, altitude: 12, north: 0 };
  return { azimuth: 230, altitude: night ? -15 : 23, north: 0 };
}

export function weatherLight(mode, dusk) {
  return Math.max(dusk, mode === "storm" ? 0.84 : mode === "rain" ? 0.34 : 0);
}

// Use the dome's existing fractal noise. The low cloud ceiling approaches
// precisely the scene fog colour at the horizon, even at night.
function cloudCover(dome, uniforms) {
  Object.assign(dome.uniforms, uniforms);
  dome.fragmentShader =
    `uniform float rainfall, mist, seconds, sheetLight, darkness;
     uniform vec3 horizon;
    ` +
    dome.fragmentShader.replace(
      "#include <tonemapping_fragment>",
      `
      if (rainfall > 0.) {
        float height = max(0., direction.y);
        vec2 p = direction.xz / (.2 + height) * 1.94;
        p += vec2(seconds * .013, 0.);
        float clouds = fbm(p, seconds * .003) + .23*fbm(p*4.2, seconds*.006);
        float billow = smoothstep(-.9, .85, clouds);
        vec3 light = mix(vec3(.14,.21,.32), vec3(1.18,1.26,1.32), billow);
        light *= 1. - .46 * rainfall;
        light += vec3(.62,.75,1.) * sheetLight * pow(billow, 2.);
        gl_FragColor.rgb = horizon * mix(vec3(1.), light,
          smoothstep(0., .16, height) * .94);
      } else if (mist > 0.) {
        float angle = clamp(dot(direction,vSunDirection),0.,1.);
        float halo = pow(angle, 42.)*(1.-darkness);
        vec3 dawn = horizon * (1. + halo * vec3(1.6,1.04,.47));
        dawn += horizon * vec3(4.,3.1,1.7)*(1.-darkness)*smoothstep(.99976,.99985,angle);
        gl_FragColor.rgb = mix(dawn, gl_FragColor.rgb,
          smoothstep(.0,.72,direction.y) * .68);
      }
      #include <tonemapping_fragment>`,
    );
}

// Add a shallow layer of uneven ground mist to the usual distance fog.
// vViewPosition also works for the instanced foliage and rotated plots.
function groundMist(material, uniforms) {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|morning";
  material.onBeforeCompile = (s, renderer) => {
    previous(s, renderer);
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader =
      "uniform float mist, rainGround;\n" +
      s.fragmentShader.replace(
        "#include <fog_fragment>",
        `#include <fog_fragment>
        #ifdef FOG_EXP2
          if (mist > 0.) {
            vec3 point = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
            float bank = .65 * sin(dot(point.xy, vec2(.4,.17))) +
                         .35 * sin(dot(point.xy, vec2(-.13,.79)));
            float density = 1. - smoothstep(.0, 4.8 + bank*2., point.z - rainGround);
            float veil = smoothstep(.21,.95, vFogDepth*fogDensity);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor,
                                    density * veil * (.53 + .22 * bank));
          }
        #endif`,
      );
  };
  material.needsUpdate = true;
}

// One instanced field for both flakes and rain, wrapped around the eye in
// world metres. Test each fragment against the same roofs and slabs that
// mask settled snow so the weather stays outside, even seen through glass.
function shower(uniforms) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3),
  );
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float seconds, rainfall, rainGround, snowfall;
      varying vec3 location;
      varying vec2 drop;
      varying float opacity;
      float randomDrop(float x) {
        vec3 p = fract(vec3(x) * vec3(.1031,.1030,.0973));
        p += dot(p,p.yzx + 33.33);
        return fract((p.x+p.y)*p.z);
      }
      void main() {
        float id = float(gl_InstanceID);
        float r = randomDrop(id + 9.);
        if (snowfall > 0.) {
          // World-anchored drift and a slower flutter for the larger flakes.
          // Wrap only at the invisible edges of the field, even in orbit.
          float phase = randomDrop(id + 13.) * 6.283;
          float blizzard = smoothstep(.6,1.,rainfall);
          float gust = blizzard * (1. + .42 * sin(seconds*1.17) + .17 * sin(seconds*2.8));
          float fall = .55 + .85 * randomDrop(id + 23.) + .4 * rainfall + .72*blizzard;
          // A denser near field keeps the gusts visible at eye level.
          float reach = blizzard > 0. && id > 61000. ? 9. : 28.;
          float base = max(rainGround, cameraPosition.z - reach);
          float z = mod(randomDrop(id+41.)*2.*reach - seconds*fall - base, 2.*reach) + base;
          float swing = phase + seconds * (2.1 - r);
          vec2 p = vec2(randomDrop(id+1.), randomDrop(id+3.)) * 2.*reach;
          p += vec2(.28 + 1.7*rainfall*rainfall, -.12) * seconds;
          p += blizzard * vec2((2.15+r)*seconds - 1.7*cos(seconds*1.17), .73*sin(seconds*.91 + phase));
          p += vec2(sin(swing), cos(.78*swing)) * (.09 + .18*r);
          p = mod(p - cameraPosition.xy + reach, 2.*reach) - reach;
          vec3 center = vec3(cameraPosition.xy + p, z);
          float d = distance(cameraPosition, center);
          float radius = (.006 + .019*r*r + .0011*min(d,24.)) * (1.+.16*blizzard);
          drop = vec2(position.x, position.y*2.-1.);
          // Orient the long axis along the projected velocity without
          // collapsing the flake when viewed across the wind.
          vec2 wind = (mat3(viewMatrix)*vec3(1.,-.1,-.52)).xy;
          float speed = length(wind);
          vec2 axis = speed < .001 ? vec2(0.,1.) : wind/speed;
          vec2 offset = vec2(axis.y,-axis.x)*drop.x + axis*drop.y*(1.+speed*gust*.78);
          location = center + vec3(offset*radius, 0.) * mat3(viewMatrix);
          opacity = snowfall * (.58 + .4*r) * smoothstep(.6, 3., d) *
                    (1.-smoothstep(reach*.5,reach,d));
          gl_Position = projectionMatrix * viewMatrix * vec4(location,1.);
          return;
        }
        float speed = 6.5 + 4.8 * r;
        float h = 20.;
        float base = max(rainGround,cameraPosition.z-12.);
        float z = mod(randomDrop(id+41.)*h - seconds*speed - base,h) + base;
        vec2 wind = vec2(.035+.23*rainfall*rainfall,-.055);
        vec2 p = vec2(randomDrop(id+1.),randomDrop(id+3.))*48. - wind * z;
        p = mod(p - cameraPosition.xy + 24.,48.) - 24.;
        vec3 tip = vec3(cameraPosition.xy + p,z);
        float d = distance(tip,cameraPosition);
        vec3 fall = vec3(wind,-1.);
        vec3 across = normalize(cross(fall,tip-cameraPosition));
        float width = (.0013 + min(d,18.)*.00062) * (.55 + .6*r);
        location = tip + across * position.x * width -
                   fall * position.y * speed * (.013+.011*rainfall);
        drop = position.xy;
        opacity = (.12+.34*r*r) * smoothstep(.45,2.8,d) *
                  (1.-smoothstep(9.,24.,d));
        gl_Position = projectionMatrix * viewMatrix * vec4(location,1.);
      }`,
    fragmentShader: `
      uniform sampler2D shelter;
      uniform vec4 extent;
      uniform float darkness, snowfall;
      varying vec3 location;
      varying vec2 drop;
      varying float opacity;
      void main() {
        vec2 uv = (location.xy-extent.xy)*extent.zw;
        if (all(equal(clamp(uv,0.,1.),uv)) && texture2D(shelter,uv).r > location.z)
          discard;
        if (snowfall > 0.) {
          float flake = 1. - smoothstep(.16, 1., length(drop));
          gl_FragColor = vec4(mix(vec3(1.4,1.5,1.6),vec3(.43,.59,.84),darkness),
                             flake * opacity);
        } else {
          float fade = (1.-abs(drop.x)) * (1.-drop.y) * smoothstep(0.,.09,drop.y);
          gl_FragColor = vec4(mix(vec3(.76,.89,1.),vec3(.27,.42,.62),darkness),
                             fade * opacity);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  material.forceSinglePass = true;
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

// Water persists after a shower. Elapsed seconds, not frame counts, drive
// evaporation, so a phone and a desktop show the same drying pattern.
export function surfaceMoisture(previous, rain, seconds, sun, fog) {
  if (rain > 0) return Math.max(previous, 0.48 + 0.52 * rain);
  const rate = fog ? 0.009 : 0.012 + 0.018 * Math.max(0, Math.min(1, sun));
  return Math.max(0, previous - seconds * rate);
}

// Rain darkens the roof and softens the roughness of its raised tiles.
// Preserve the relief, snow and lighting hooks when switching styles.
function wetRoof(material, moisture) {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => key() + "|rain-film";
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.roofMoisture = moisture;
    shader.fragmentShader =
      "uniform float roofMoisture;\n" +
      shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
       diffuseColor.rgb *= 1. - .24 * roofMoisture;
       roughnessFactor *= 1. - .52 * roofMoisture;`,
      );
  };
}

export class Weather {
  mode = "clear";
  misted = new WeakSet();
  constructor(viewer) {
    this.uniforms = {
      shelter: viewer.masks.coverMap,
      extent: viewer.masks.coverBounds,
      rainGround: { value: 0 },
      seconds: { value: 0 },
      sheetLight: { value: 0 },
      rainfall: { value: 0 },
      moisture: { value: 0 },
      snowfall: { value: 0 },
      darkness: { value: 0 },
      mist: { value: 0 },
      horizon: { value: new T.Color() },
    };
    cloudCover(viewer.sky.mesh.material, this.uniforms);
    const tiles = viewer.materials?.get("roof-tile");
    if (tiles) wetRoof(tiles, this.uniforms.moisture);
    this.drops = shower(this.uniforms);
    viewer.scene.add(this.drops);
  }

  // Wet paving benefits from bloom. Sunlit snow reflects enough light on
  // its own, and full-screen bloom on a white lawn washes out the house.
  get wet() {
    return this.drops.visible && this.uniforms.snowfall.value === 0;
  }

  // Style changes rebuild trees and scenery with new materials.
  refreshMist(scene) {
    if (!this.uniforms.mist.value) return;
    scene.traverse(({ material }) => {
      if (material?.isMeshStandardMaterial && !this.misted.has(material)) {
        this.misted.add(material);
        groundMist(material, this.uniforms);
      }
    });
  }

  light(viewer, outdoors) {
    const { scene, key, fill, ground, model, dusk } = viewer;
    const u = this.uniforms;
    const mode = outdoors ? this.mode : "clear";
    this.outdoors = outdoors;
    if (this.paving) this.paving.forceUpdate = true;
    const fog = mode === "fog",
      storm = mode === "storm";
    u.mist.value = Number(fog);
    u.rainfall.value = storm ? 1 : mode === "rain" ? 0.55 : 0;
    if (!storm) u.sheetLight.value = 0;
    // PlanDL's snow depth already accounts for latitude and hemisphere.
    // Clear and fog get flurries. A shower becomes a heavier fall of snow.
    const snow = outdoors ? viewer.season.snow : 0;
    this.blizzard = storm && snow > 0;
    if (this.blizzard && model.bounds && !this.banks) {
      this.banks = snowBanks(viewer);
      if (this.banks) scene.add(this.banks);
    }
    if (this.banks) {
      this.banks.visible = this.blizzard && !viewer.assembly;
      this.banks.scale.z = Math.max(0.001, Math.sqrt(snow));
    }
    viewer.context?.traverse((o) => o.snowstorm?.(this.blizzard));
    u.snowfall.value =
      snow > 0 ? Math.max(Math.sqrt(snow), u.rainfall.value) : 0;
    if (snow > 0)
      this.drops.geometry.instanceCount = storm
        ? 72000
        : mode === "rain"
          ? 23000
          : 14000;
    u.darkness.value = dusk;
    u.rainGround.value = model.ground / 1000;
    if (mode === "clear") return;
    const horizon = u.horizon.value
      .set(fog ? 0xf8e8d4 : storm ? 0x738da4 : 0xb3c5d3)
      .lerp(new T.Color(fog ? 0x455878 : 0x2b405d), dusk);
    scene.fog.color.copy(horizon);
    scene.background.copy(horizon);
    ground.material.setHaze(horizon);
    if (fog) {
      this.refreshMist(scene);
      key.intensity *= 0.87;
      fill.color.lerp(new T.Color(0xffe7cf), 0.38 * (1 - dusk));
      fill.intensity *= 1.32;
    } else {
      key.color.set(storm ? 0xaccbff : 0xd4e6ff);
      key.intensity *= storm ? 0.16 : 0.28;
      fill.color.set(storm ? 0xa6caff : 0xd4e3f5);
      fill.groundColor.set(0x81939b);
      fill.intensity *= storm ? 1.12 : 1.54;
      scene.environmentIntensity *= storm ? 0.44 : 0.78;
      if (!snow) {
        this.drops.geometry.instanceCount = storm ? 48000 : 31000;
        if (this.paving === undefined) this.paving = wetPaving(viewer, u);
        if (this.paving) this.paving.forceUpdate = true;
      }
    }
    this.keyLevel = key.intensity;
  }

  frame(viewer, time) {
    const u = this.uniforms;
    const overcast = u.rainfall.value > 0;
    const snow = u.snowfall.value > 0;
    const reduced = viewer.motion.matches;
    const seconds = Math.max(0, time - (this.lastTime ?? time));
    this.lastTime = time;
    const sun = viewer.key.intensity / (viewer.key.intensity + 1);
    if (snow || (!overcast && reduced)) u.moisture.value = 0;
    else if (this.outdoors)
      u.moisture.value = surfaceMoisture(
        u.moisture.value,
        u.rainfall.value,
        seconds,
        sun,
        u.mist.value,
      );
    const active =
      !viewer.assembly && (snow ? !viewer.motion.matches : overcast);
    this.drops.visible = active;
    if (this.banks) this.banks.visible = this.blizzard && !viewer.assembly;
    if (this.paving) {
      this.paving.visible =
        this.outdoors &&
        !viewer.assembly &&
        u.moisture.value > 0 &&
        viewer.camera.position.z > this.paving.position.z;
      if (this.paving.userData.spray)
        this.paving.userData.spray.visible = this.wet;
    }
    if (overcast || u.mist.value) {
      // Keep the subject legible in wide shots and on very large sites.
      const distance = viewer.camera.position.distanceTo(
        viewer.key.target.position,
      );
      const fog = u.mist.value;
      viewer.scene.fog.density = Math.min(
        this.blizzard ? 0.042 : fog ? 0.034 : 0.019,
        (this.blizzard ? 0.52 : fog ? 0.42 : 0.28) / Math.max(distance, 1),
      );
    }
    if (!overcast && !snow) {
      u.seconds.value = time;
      return this.outdoors && u.moisture.value > 0 && !reduced;
    }
    // The demo owns its clock, so seeking and pausing freeze the very same
    // flakes that fall continuously for a date picked in the Sun controls.
    const preview = viewer.showcase?.season ? viewer.showcase : null;
    u.seconds.value = viewer.motion.matches ? 0 : (preview?.seconds ?? time);
    const animate = active && !preview && !viewer.motion.matches;
    if (!overcast) return animate;
    // Distant sheet lighting builds and decays over several seconds.
    const glow =
      this.mode === "storm" && !viewer.motion.matches
        ? Math.pow(0.5 + 0.5 * Math.sin(u.seconds.value * 0.46), 5)
        : 0;
    u.sheetLight.value = glow;
    viewer.key.intensity = this.keyLevel * (1 + 0.62 * glow);
    return animate;
  }

  clearModel() {
    this.uniforms.moisture.value = 0;
    this.lastTime = undefined;
    this.banks?.removeFromParent();
    this.banks?.geometry.dispose();
    this.banks?.material.dispose();
    this.banks = undefined;
    this.paving?.removeFromParent();
    this.paving?.dispose();
    this.paving = undefined;
  }

  dispose() {
    this.clearModel();
    this.drops.removeFromParent();
    this.drops.geometry.dispose();
    this.drops.material.dispose();
  }
}

import { inhabited, isDrape } from "./inhabited/index.js";
import { neighbourhood } from "./neighbourhood/index.js";
import { frontage } from "./neighbourhood/street.js";
import { weather as seasonalEffects } from "./phenology.js";
import { Weather, weatherLight, weatherSun } from "./weather.js";
import { coastLight, sunsetSky } from "./coastal-sunset.js";
import { shelterVaults } from "./vaults.js";
import { prepareLens } from "./miniature-lens.js";
import { miniatureCamera, stageMiniature } from "./miniature.js";
import { isCarport } from "./roof-joinery.js";
import { treeRegion } from "./tree-regions.js";
import { grove } from "./trees.js";
import { ravines } from "./terrain.js";
import { surroundings, disposeScenery } from "./surroundings.js";
import { siteFeatures } from "./site-features.js";
import { sitePlan } from "./site-plan.js";
import { interior } from "./interior.js";
import { bathroomModel } from "./bathroom.js";
import { diningDecor, diningModel } from "./dining.js";
import { furnitureMotion } from "./furniture-motion.js";
import { bakeShadows } from "./shadows.js";
import {
  skyLight,
  sunColour,
  sunStrength,
  lampsOn,
} from "../node_modules/@plandl/3d/dist/daylight.js";
import {
  lightingUniforms,
  buildFixtures,
  styleFixtures,
  updateGlazing,
  updateLights,
} from "./lighting.js";
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  cutStorey,
  solidShown,
  coverGrid,
  SUMMER,
  occlusionFor,
  sunVector,
} from "@plandl/3d";
import { SkyDome } from "../node_modules/@plandl/3d/dist/sky.js";
import {
  GroundMaterial,
  GROUND_REACH,
  groundGeometry,
} from "../node_modules/@plandl/3d/dist/ground.js";
import {
  SeasonUniforms,
  PlantMesh,
  addSnow,
} from "../node_modules/@plandl/3d/dist/season-look.js";
import { SpruceLights } from "./festive.js";
import { textureFor } from "../node_modules/@plandl/3d/dist/textures.js";
import { Interaction, glowTexture } from "./interaction.js";
import { SkinLibrary } from "./skins.js";
import { LOOKS, PLANT_ROLES, NO_SHADOW } from "./catalog.js";
import { meshFor, batches, houseNames, isSiteObject } from "./geometry.js";
import { film } from "./film.js";
import { ornaments } from "./ornaments.js";
import { elevations, exteriorWindows, reveals } from "./details.js";
import { landscape } from "../landscape.js";
import { isStack } from "./chimney.js";

export class Studio extends Interaction {
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(40, 1, 0.05, 500);
  sky = new SkyDome();

  fill = new T.HemisphereLight();
  key = new T.DirectionalLight();
  masks = new SeasonUniforms();
  library = new SkinLibrary(this.masks);
  materials = this.library.materials;
  lighting = lightingUniforms(this.materials);
  ghost = new T.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    shadowSide: T.FrontSide,
  });
  buckets = [];
  shaded = occlusionFor("auto");
  motion = matchMedia("(prefers-reduced-motion: reduce)");
  resumeWaves = () => this.render();
  constructor(host) {
    super();
    this.canvas = document.createElement("canvas");
    this.canvas.className = "plandl-3d-canvas";
    host.append(this.canvas);
    const gpu = (this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    }));
    gpu.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    gpu.toneMapping = T.ACESFilmicToneMapping;
    gpu.shadowMap.enabled = true;
    gpu.shadowMap.type = T.PCFShadowMap;
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(
      Math.min(4096, gpu.capabilities.maxTextureSize),
    );
    Object.assign(this.key.shadow, {
      bias: -0.00012,
      normalBias: 0.012,
      radius: 3.8,
    });
    const env = new T.PMREMGenerator(gpu),
      studio = new RoomEnvironment();
    this.probe = env.fromScene(studio, 0.035);
    this.scene.environment = this.probe.texture;
    this.scene.environmentRotation.x = Math.PI / 2;
    env.dispose();
    studio.dispose();
    this.ground = new T.Mesh(
      new T.PlaneGeometry(),
      new GroundMaterial(textureFor("ground")),
    );
    this.ground.scale.set(2 * GROUND_REACH, 2 * GROUND_REACH, 1);
    addSnow(this.ground.material, this.masks, { ground: true });
    this.sky.mesh.userData.noAO = true;
    // Compress solar scattering before bloom, preserving a blue horizon.
    const dome = this.sky.mesh.material;
    dome.uniforms.midnightMix = { value: 0 };
    dome.uniforms.coastSun = { value: new T.Vector4(0, 0, 1, 0) };
    dome.fragmentShader =
      "uniform float midnightMix; uniform vec4 coastSun;\n" +
      dome.fragmentShader.replace(
        "gl_FragColor = vec4( sky, 1.0 );",
        `
      vec3 skyDay=sky/(1.0+sky)*vec3(.48,.79,1.22);
      vec2 cell=direction.xz/max(.01,direction.y+.35)*330.;
      vec2 id=floor(cell);
      float star=fract(sin(dot(id,vec2(41.13,73.72)))*43758.54);
      float spark=smoothstep(.993,1.,star)*(1.-smoothstep(.0,.32,length(fract(cell)-.5)));
      vec3 midnight=mix(vec3(.026,.055,.132),vec3(.002,.006,.032),smoothstep(.0,.55,direction.y));
      midnight+=spark*smoothstep(.02,.26,direction.y)*.85;
      sky=mix(sky,midnight,midnightMix);
      gl_FragColor=vec4(mix(skyDay,sky,nightFade),1.0);
      ${sunsetSky}`,
      );
    this.porches = [];
    this.weather = new Weather(this);
    this.glowMaterial = new T.MeshBasicMaterial({
      color: 0xffbf79,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      map: glowTexture(),
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.beamMaterial = this.glowMaterial.clone();
    this.beamMaterial.side = T.DoubleSide;
    this.beamMaterial.color.set(0xeefaff);
    this.festive = new SpruceLights(this.materials.get("evergreen"));
    this.scene.add(
      this.fill,
      this.key,
      this.key.target,
      this.sky.mesh,
      this.ground,
      this.festive.group,
    );
    this.motion.addEventListener("change", this.resumeWaves);
    document.addEventListener("visibilitychange", this.resumeWaves);
    this.bindControls();
    this.fit();
  }
  meshOf(key, sink) {
    return meshFor(this.materials, key, sink);
  }
  addBatches(model) {
    const solids = this.plan
      ? model.solids.filter((s) => !isDrape(s))
      : model.solids;
    const buildings = houseNames(this.plan);
    for (const batch of batches(
      {
        solids,
        rainwaterOnly: model.rainwaterOnly,
        context: this.model.solids,
      },
      this.styleName,
      true,
      buildings,
    )) {
      const { storey, ceiling, material, plants } = batch;
      const mesh = this.meshOf(material, batch);
      if (material === "water")
        mesh.onAfterRender = (_renderer, _scene, camera) => {
          if (
            camera === this.camera &&
            mesh.material === this.materials.get("water")
          )
            this.waterVisible = true;
        };
      const plant = plants.length
        ? new PlantMesh(
            mesh,
            new Float32Array(plants),
            PLANT_ROLES[material],
            new T.Color(LOOKS[material].colour),
          )
        : null;
      this.buckets.push({
        mesh,
        rainwater: batch.rainwater,
        phase: batch.phase,
        stack: batch.stack,
        site: batch.site,
        pieces: batch.pieces,
        vehicle: batch.vehicle,
        plant,
        material,
        storey,
        ceiling,
      });
      this.scene.add(mesh);
    }
  }
  styleName = "Modern";
  get displaySeason() {
    return (
      this.showcase?.season ??
      this.weather.previewSeason?.() ??
      this.options?.season ??
      SUMMER
    );
  }
  setStyle(name) {
    const changed = this.styleName !== name;
    if (changed) this.roofTransition?.dispose();
    this.styleName = name;
    if (changed && this.model) {
      const rest = [];
      for (const b of this.buckets) {
        if (
          !b.rainwater &&
          !b.stack &&
          b.phase !== "furnish" &&
          b.phase !== "fence"
        ) {
          rest.push(b);
          continue;
        }
        b.mesh.removeFromParent();
        b.mesh.geometry.dispose();
      }
      this.buckets = rest;
      this.restyleDoors();
      this.addBatches({
        rainwaterOnly: true,
        solids: this.model.solids.filter(
          (s) =>
            ["furniture", "curtain", "mat"].includes(s.kind) ||
            (s.kind === "roof" && s.surfaces) ||
            isCarport(s) ||
            s.id.startsWith("fence:") ||
            isStack(s),
        ),
      });
      this.season = null;
      this.furnitureMotion = furnitureMotion(this, this.furnitureMotion);
      bakeShadows(this);
    }
    this.library.style(name);
    this.festive.style(name);
    this.life?.style(name);
    styleFixtures(this.lamps, name);
    for (const l of this.lamps)
      l.trim.color.set(
        name === "Art Deco"
          ? 0xd7aa53
          : name === "Country"
            ? 0x8a5030
            : 0x303536,
      );
    if (this.model && this.plan) {
      this.clearOrnaments();
      this.context = surroundings(
        this.plan,
        name,
        this.model,
        this.region,
        this.materials.get("water").userData.waveTime,
      );
      const coast = this.context.beach;
      if (coast)
        coast.onAfterRender = (
          _renderer,
          _scene,
          camera,
          _geometry,
          material,
        ) => {
          if (
            camera === this.camera &&
            material === coast.material &&
            coast.surfVisible(camera)
          )
            this.waterVisible = true;
        };
      this.trees = grove(this.model.trees ?? [], name);
      this.plantNear();
      this.scene.add(this.trees, this.context);
      this.changeSeason(this.displaySeason);
      this.dining = diningDecor(
        name,
        this.lighting,
        this.model.decor,
        this.model.artwork,
      );
      this.trim = interior(
        this.plan,
        this.model,
        new T.Matrix4(),
        name,
        this.lighting,
      );
      this.scene.add(this.trim);
      this.showDecor();
      this.scene.add(this.dining);
      this.ornaments = ornaments(this.windows, name, this.elevation);
      this.scene.add(this.ornaments);
      this.ornaments.visible = this.detail.visible;
      for (const m of this.ornaments.children)
        m.castShadow = !this.options?.sun;
    }
    if (changed && this.model) this.set(this.options);
    else this.render();
  }
  showDecor() {
    if (!this.dining) return;
    const cut = cutStorey(
      this.model.storeys.length,
      this.options?.storey,
      this.isWalking,
    );
    const roof = this.isWalking || !!this.options?.roof;
    for (const mesh of this.trim.children)
      mesh.visible =
        (roof || !mesh.userData.fixture) &&
        solidShown(mesh.userData, cut, roof);
    for (const group of this.dining.children)
      group.visible = group.userData.storey <= cut;
  }
  plantNear() {
    if (!this.garden) return;
    this.near = grove(this.garden.userData.near, this.styleName, "near");
    this.near.visible = this.garden.visible;
    this.scene.add(this.near);
  }
  changeSeason(season) {
    this.trees?.season(season);
    this.near?.season(season);
    this.context?.traverse((o) => o.season?.(season));
  }
  clearOrnaments() {
    disposeScenery(this.falling);
    this.falling = null;
    for (const group of [this.context, this.trees, this.near])
      disposeScenery(group);
    this.context = this.near = this.trees = null;
    this.trim?.dispose();
    this.trim = null;
    this.dining?.dispose();
    this.dining = null;
    if (!this.ornaments) return;
    this.ornaments.removeFromParent();
    for (const mesh of this.ornaments.children) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.ornaments = null;
  }
  get inMiniature() {
    return this.miniature && this.options?.roof && !this.isWalking;
  }
  homeCamera() {
    return this.miniature ? miniatureCamera(this) : super.homeCamera();
  }
  clearModel() {
    this.roofTransition?.dispose();
    this.departure?.dispose();
    this.exploded?.close();
    this.life?.dispose();
    this.life = null;
    for (const item of [this.board, this.neighbourhood]) disposeScenery(item);
    this.board = this.neighbourhood = null;
    this.weather.clearModel();
    for (const l of this.lamps) {
      l.group.removeFromParent();
      l.group.traverse((o) => o.geometry?.dispose());
      l.trim.dispose();
      l.shade.dispose();
    }
    this.lamps = [];
    this.lighting.floorShadow.value?.dispose();
    this.lighting.floorShadow.value = null;
    this.lighting.wallShadow.value?.dispose();
    this.lighting.wallShadow.value = null;
    for (const { mesh } of this.spills) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.spills = [];
    this.beams?.removeFromParent();
    this.beams?.geometry.dispose();
    this.clearOrnaments();
    for (const { mesh } of this.buckets) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.buckets = [];
    this.furnitureMotion = undefined;
    if (this.detail) {
      this.detail.removeFromParent();
      this.detail.dispose();
      this.detail.geometry.dispose();
      this.detail = null;
    }
    if (this.garden) {
      this.garden.removeFromParent();
      for (const mesh of this.garden.children) {
        mesh.dispose();
        mesh.material.dispose();
        mesh.geometry.dispose();
      }
      this.garden = null;
    }
  }
  show(model, options = this.options, reset = false) {
    const first = !this.model;
    this.clearModel();
    this.region = treeRegion(this.getPlace?.());
    if (model.resolvedPlan) this.plan = sitePlan(model.resolvedPlan, model);
    if (this.plan)
      model = siteFeatures(
        diningModel(bathroomModel(model, this.plan), this.plan),
        this.plan,
      );
    this.model = model;
    this.covers = coverGrid(
      model.solids.filter((s) =>
        ["slab", "roof", "carport-roof"].includes(s.kind),
      ),
      model.bounds,
    );
    shelterVaults(this.covers, model.vaults);
    this.masks.setCovers(this.covers);
    this.addBatches(model);
    this.furnitureMotion = furnitureMotion(this);
    this.buildDoors(model);
    const buildings = houseNames(this.plan);
    for (const door of this.doors)
      door.site = isSiteObject(door.solid, buildings);
    this.buildFires(model);
    if (this.plan) {
      this.life = inhabited(this.plan, model, this.lighting, this.fires);
      this.neighbourhood = neighbourhood(
        frontage(this.plan, model),
        model,
        this.fires,
      );
      this.scene.add(this.life.root, this.neighbourhood);
    }
    this.beams = this.patches(model.beams, this.beamMaterial);
    this.buildMirrors(model);
    this.aimDoors(this.isWalking, true);
    const { min, max } = model.bounds;
    this.ground.position.set((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
    this.cutKey = null;
    this.season = null;
    if (this.plan) {
      buildFixtures(this, this.plan);
      bakeShadows(this);
      this.elevation = elevations(this.plan, model);
      for (const light of this.porches) light.removeFromParent();
      this.porches = this.elevation.entries.map((entry) => {
        const light = new T.PointLight(0xffc474, 0, 6, 2);
        const p = entry.point(entry.face + 0.5);
        light.position.set(p.x, p.y, entry.head + 0.065);
        this.scene.add(light);
        return light;
      });
      if (this.plan.plot || !this.plan.plans?.length)
        this.garden = landscape(this);
      this.windows = exteriorWindows(this.plan, model);
      this.detail = reveals(this.windows, this.materials.get("frame"));
      this.scene.add(this.detail);
      this.setStyle(this.styleName);
    }
    // The compiler's garden lights follow a spherical crown. Astra's
    // branch positions are deterministic and shared across styles.
    const lights = this.trees?.userData.gardenLights;
    this.festive.build(
      lights?.length
        ? model.festive.filter((s) => s.kind !== "garden").concat(lights)
        : model.festive,
      this.styleName,
    );
    if (this.walking) {
      const world = this.walkWorld(model),
        p = this.walking.walker;
      if (
        world.clear(p.x, p.y, p.z) &&
        Math.abs(world.floorAt(p.x, p.y, p.z) - p.z) < 1
      )
        this.walking.world = world;
      else if (!this.startWalk()) this.stopWalk();
    } else if (first || reset) this.fly(this.restAt("home"), 0);
    this.set(options);
  }
  set(options) {
    this.options = options;
    const model = this.model;
    if (!model) return;
    const region = treeRegion(this.getPlace?.());
    if (region !== this.region) {
      this.region = region;
      disposeScenery(this.falling);
      this.falling = null;
      disposeScenery(this.near);
      this.context?.plant(region);
      this.garden?.plant(region);
      this.plantNear();
      this.season = null;
    }
    this.sunDemo?.(options);
    if (this.isWalking || !options.roof) this.exploded?.close();
    const walking = this.isWalking && !this.walking.arriving;
    const roof = walking || !!options.roof,
      cut = cutStorey(model.storeys.length, options.storey, walking);
    const excavation = model.groundCuts?.[cut],
      key = excavation ? cut : -1;
    if (key !== this.cutKey) {
      this.cutKey = key;
      this.ground.position.z =
        (excavation?.level ?? model.ground) / 1000 - 0.002;
      this.ground.geometry.dispose();
      this.ground.geometry = groundGeometry(
        [
          ...(excavation?.holes ?? model.groundHoles ?? []),
          ...ravines(this.plan?.plot),
        ],
        this.ground.position,
      );
    }
    this.ground.receiveShadow = cut >= (model.groundStorey ?? 0);
    const season = this.displaySeason;
    if (
      this.showcase?.season ||
      (season.snow < 1 &&
        (season.fallen > 0 || season.turn * season.leaves > 0))
    ) {
      if (!this.falling) {
        this.falling = seasonalEffects(
          model,
          this.garden,
          this.covers,
          this.context?.leafSources,
        );
        this.scene.add(this.falling);
      }
      if (this.showcase?.season)
        this.falling.update(this.showcase, this.motion.matches);
    } else if (this.falling) {
      disposeScenery(this.falling);
      this.falling = null;
    }
    this.masks.setSeason(season);
    for (const b of this.buckets) {
      const visible = solidShown(b, cut, roof);
      b.mesh.material = visible ? this.materials.get(b.material) : this.ghost;
      b.mesh.visible = visible || !NO_SHADOW.has(b.material);
      if (this.season !== season) b.plant?.apply(season);
    }
    if (this.season !== season) this.changeSeason(season);
    this.season = season;
    if (this.trees) this.trees.visible = cut >= (model.groundStorey ?? 0);
    this.showDecor();
    for (const door of this.doors) {
      door.shown = door.solid.storey <= cut;
      for (const m of door.meshes)
        m.material = door.shown
          ? this.materials.get(m.userData.material)
          : this.ghost;
    }
    this.aimDoors(walking, false);
    for (const fire of this.fires) fire.shown = fire.solid.storey <= cut;
    this.showFires();
    this.life?.show(cut);
    const whole = roof && cut >= model.storeys.length - 1;
    if (this.detail) {
      this.detail.visible = whole;
      this.detail.castShadow = !options.sun;
    }
    if (this.ornaments) {
      this.ornaments.visible = whole;
      for (const m of this.ornaments.children) m.castShadow = !options.sun;
    }
    if (this.garden) {
      const showGarden =
        whole || (!!this.plan?.plot && cut >= (model.groundStorey ?? 0));
      this.garden.visible = showGarden;
      this.near.visible = showGarden;
      for (const m of this.garden.children) {
        m.castShadow = !this.plan.plot && !options.sun;
        if (m.userData.grass) {
          m.scale.z = Math.max(0.01, 1 - season.snow);
          if (this.plan?.plot)
            m.position.z = -this.garden.position.z * (1 - m.scale.z);
        }
        if (m.userData.flower)
          m.scale.z = Math.max(0.01, season.bloom * (1 - season.snow));
        m.visible = m.scale.z > 0.01;
        m.material.color
          .setRGB(1, 1, 1)
          .lerp(new T.Color(0xffbb72), season.turn * 0.5);
      }
    }
    const outdoors = whole && !this.inMiniature && !this.exploded;
    const weather = outdoors ? this.weather.mode : "clear";
    const sun =
      this.showcase?.sun ?? options.sun ?? weatherSun(weather, this.night);
    this.dusk = lampsOn(sun.altitude);
    const dusk = weatherLight(weather, this.dusk);
    for (const light of this.porches) light.intensity = roof ? dusk * 7 : 0;
    this.festive.show(season.festive, dusk, cut, roof);
    this.carLights(dusk);
    this.context?.setTreeShadows(!options.sun);
    this.context?.traverse((o) => o.evening?.(dusk));
    updateLights(this, dusk, cut, walking);
    this.windowDusk = dusk;
    this.light(sun, walking, roof);
    this.weather.light(this, outdoors);
    stageMiniature(this);
    this.departure?.show(this.dayMinutes);
    this.render();
  }
  light(sun, walking, roof) {
    const sky = skyLight(sun.altitude),
      v = sunVector(sun, sun.north);
    const cold = this.season.cold;
    this.sky.setHaze(cold);
    this.sky.update(v, sun.altitude, sky.background);
    const beach = this.context?.beach;
    const coastalSun = this.sky.mesh.material.uniforms.coastSun.value;
    coastalSun.set(
      v.x,
      v.y,
      v.z,
      roof && beach ? coastLight(sun.altitude, this.weather.mode) : 0,
    );
    if (beach) beach.material.userData.coastSun.value.copy(coastalSun);
    this.sky.mesh.material.uniforms.midnightMix.value = T.MathUtils.smoothstep(
      -sun.altitude,
      4,
      12,
    );
    this.scene.background = new T.Color(sky.background);
    this.ground.material.setHaze(sky.background);
    this.scene.fog = roof
      ? new T.FogExp2(
          sky.background,
          Math.min(
            0.0065,
            140 /
              Math.max(
                1,
                this.model.bounds.max.x - this.model.bounds.min.x,
                this.model.bounds.max.y - this.model.bounds.min.y,
              ),
          ),
        )
      : null;
    this.renderer.toneMappingExposure = walking ? 1.21 : roof ? 0.91 : 1.07;
    this.scene.environmentIntensity = sky.environment * (walking ? 1.45 : 1.07);
    this.fill.color.set(sky.sky).lerp(new T.Color(0xc8dcff), cold * 0.15);
    this.fill.groundColor.set(sky.ground);
    this.fill.intensity = sky.hemisphere * (roof ? 0.83 : 1.14);
    if (this.dusk > 0) {
      this.fill.color.lerp(new T.Color(0x91b8ff), this.dusk);
      this.fill.intensity += 0.26 * this.dusk;
      this.renderer.toneMappingExposure += (walking ? 0.23 : 0.32) * this.dusk;
    }
    const key = this.key;
    key.visible = true;
    const { r, g, b } = sunColour(sun.altitude);
    key.color
      .setRGB(r, g, b, T.SRGBColorSpace)
      .lerp(new T.Color(0xcadeff), cold * 0.28);
    key.intensity = (1.4 + 2.8 * sunStrength(sun.altitude)) * (1 - cold * 0.22);
    if (sun.altitude <= 0) {
      key.color.set(0x89b6ff);
      key.intensity = 0.86 * T.MathUtils.smoothstep(-sun.altitude, 0, 10);
      Object.assign(v, sunVector({ azimuth: 131, altitude: 36 }, 0));
    }
    const { min, max } = this.model.bounds;
    const radius = Math.max(
      5,
      Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2000,
    );
    const span =
      radius +
      (this.plan?.plot?.edges.some((e) => e.beyond === "NEIGHBOUR") ? 20 : 0) +
      Math.min(24, (max.z - this.model.ground) / 2000 / Math.max(0.05, v.z)) *
        0.62;
    const focus = key.target.position.set(
      (min.x + max.x) / 2000,
      (min.y + max.y) / 2000,
      (min.z + max.z) / 2000,
    );
    key.position
      .set(v.x, v.y, v.z)
      .multiplyScalar(span * 2)
      .add(focus);
    const cam = key.shadow.camera;
    Object.assign(cam, {
      left: -span,
      right: span,
      bottom: -span,
      top: span,
      near: 0.05,
      far: span * 4,
    });
    cam.updateProjectionMatrix();
  }
  setSkins(snapshot) {
    this.library.apply(snapshot);
    this.render();
  }
  setShading(mode) {
    const shaded = occlusionFor(
      mode,
      matchMedia("(min-width: 680px) and (pointer: fine)").matches,
    );
    if (shaded !== this.shaded) this.releaseFilm();
    this.shaded = shaded;
    this.render();
  }
  releaseFilm() {
    for (const pass of this.composer?.passes ?? []) pass.dispose();
    this.composer?.dispose();
    this.composer = null;
  }
  drawScene() {
    updateGlazing(this);
    this.sky.follow(this.camera.position);
    this.aimMirrors();
    const miniature = this.inMiniature && !this.assembly;
    const span = prepareLens(this, miniature);
    if (this.exploded) this.exploded.draw();
    else if ((this.shaded || miniature) && !this.assembly) {
      const fx = (this.composer ??= film(
        this.renderer,
        this.scene,
        this.camera,
        this.shaded,
      ));
      if (fx.glow) fx.glow.enabled = this.dusk > 0.02 || this.weather.wet;
      fx.lens.enabled = !!miniature;
      if (miniature) fx.lens.aim(this.camera, this.controls.target, span);
      fx.render();
    } else this.renderer.render(this.scene, this.camera);
  }
  render() {
    if (this.frame || this.closed) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.waterVisible = false;
      const time = this.materials.get("water").userData.waveTime;
      if (!this.motion.matches) time.value = now / 1000;
      if (!this.assembly && !this.exploded && this.movingFurniture) {
        this.movingFurniture = this.furnitureMotion?.animate(now);
        if (this.movingFurniture) this.render();
        else if (this.plan) bakeShadows(this);
      }
      this.assembly?.();
      this.camera.updateMatrixWorld();
      const animate =
        !this.motion.matches &&
        !document.hidden &&
        !this.assembly &&
        !this.exploded;
      const active = this.life?.frame(this.camera, animate, now);
      const street = this.neighbourhood?.update(this.camera, now, {
        outside:
          !this.departure?.onRoad &&
          !this.assembly &&
          !this.exploded &&
          !this.inMiniature &&
          (this.isWalking || !!this.options?.roof),
        playing: animate,
        dusk: this.dusk,
        weather: this.weather.mode,
        sun: !!this.options?.sun,
      });
      const rain = this.model && this.weather.frame(this, time.value);
      let drifting = false;
      if (this.falling) {
        this.falling.visible =
          !this.assembly &&
          !this.exploded &&
          !this.inMiniature &&
          (this.isWalking || !!this.options?.roof);
        if (this.falling.visible && !this.showcase?.season)
          drifting = this.falling.live(
            this.displaySeason,
            time.value,
            this.motion.matches,
          );
      }
      const twinkle = this.festive.frame(time.value, animate);
      if (this.roofTransition) this.roofTransition.draw(now);
      else this.drawScene();
      this.onRender?.();
      this.afterFrame?.();
      if (
        animate &&
        (rain ||
          drifting ||
          twinkle ||
          this.waterVisible ||
          active ||
          street) &&
        !this.waveTimer
      ) {
        this.waveTimer = setTimeout(
          () => {
            this.waveTimer = undefined;
            if (this.canvas.getClientRects().length) this.render();
          },
          rain ? 16 : 35,
        );
      }
    });
  }
  dispose() {
    this.closed = true;
    clearTimeout(this.waveTimer);
    document.removeEventListener("visibilitychange", this.resumeWaves);
    this.motion.removeEventListener("change", this.resumeWaves);
    for (const id of [
      this.frame,
      this.walking?.loop,
      this.hoverFrame,
      this.swinging,
    ])
      cancelAnimationFrame(id);
    this.cancelFlight();
    this.stopSpin();
    this.resize.disconnect();
    this.controls.dispose();
    this.clearModel();
    this.weather.dispose();
    this.dropFires();
    this.dropMirrors();
    this.releaseFilm();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      o.dispose?.();
    });
    this.glowMaterial.map.dispose();
    this.ground.material.map?.dispose();
    for (const resource of [
      this.library,
      this.gripMaterial,
      this.festive,

      this.ghost,
      this.ground.material,
      this.beamMaterial,
      this.glowMaterial,
      this.masks,
      this.sky,
      this.probe,
      this.renderer,
    ])
      resource.dispose();
    this.canvas.remove();
  }
}

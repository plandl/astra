import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { spill, wallShadows } from "./wall-shadow.js";
import { spaceContains } from "@plandl/core/geometry";
import { roomLight } from "./day.js";
import { vaultHeight, vaultPatch } from "./vaults.js";

// Colour, luminous strength, drop below ceiling and diffuser radius in metres.
const profiles = {
  DINING: [0xffc887, 3.7, 0.56, 0.27],
  WC: [0xffe1be, 1.8, 0.12, 0.16],
  OFFICE: [0xffecd5, 3.8, 0.18, 0.23],
  SAUNA: [0xffb776, 1.45, 0.095, 0.15],
  GARAGE: [0xfff0d6, 4.2, 0.11, 0.22],
  BEDROOM: [0xffb56d, 2.7, 0.34, 0.24],
  LIVING: [0xffc080, 4.4, 0.56, 0.31],
  KITCHEN: [0xffe3bc, 3.6, 0.19, 0.19],
  BATHROOM: [0xffecd3, 2.3, 0.11, 0.17],
  CIRCULATION: [0xffcc91, 2.1, 0.14, 0.17],
  UTILITY: [0xffe7c5, 2.5, 0.12, 0.18],
  STORAGE: [0xffd8a7, 1.65, 0.1, 0.14],
  BEDSIDE: [0xff9940, 1.05, 0, 0.125],
};
const limit = 32;
export function layoutLights(plan, model, matrix) {
  const lights = [];
  const local = matrix.clone().invert();
  for (const room of plan.rooms) {
    const storey =
      room.levelIndex ?? model.storeys.findIndex((s) => s.name === room.storey);
    if (storey < 0 || !model.storeys[storey] || !profiles[room.roomType])
      continue;
    const level = model.storeys[storey],
      floor = (room.floor ?? level.elevation) / 1000;
    const { minX, maxX, minY, maxY } = room.bounds;
    const bounds = new T.Vector4(minX, maxX, minY, maxY).multiplyScalar(0.001);
    const ceiling = floor + (room.roomHeight ?? level.height) / 1000 - 0.25;
    function add(type, point, suffix = "") {
      const [color, power, drop, radius] = profiles[type];
      // A pendant in an open-to-below area hangs from the ceiling
      // above the void. Keep the diffuser at the room's working height.
      const at = { x: point.x * 1000, y: point.y * 1000 };
      const slope =
        type !== "BEDSIDE" && vaultPatch(model.vaults, room.name, at);
      const ridge = slope && vaultHeight(model.vaults, room.name, at);
      let mount = slope?.attic ? ridge / 1000 : ridge ? Math.max(ceiling, ridge / 1000) : ceiling;
      if (slope?.attic) point.z = Math.min(point.z, mount - drop);
      if (type !== "BEDSIDE") {
        for (let i = storey + 1; i < model.storeys.length; i++) {
          const level = model.storeys[i];
          const opening = plan.voids?.find(
            (v) =>
              (v.levelIndex ??
                model.storeys.findIndex((s) => s.name === v.storey)) === i &&
              spaceContains(v, { x: point.x * 1000, y: point.y * 1000 }),
          );
          if (!opening) break;
          mount += (opening.roomHeight ?? level.height) / 1000;
        }
      }
      // Placing the gallery house on a plot prefixes its rooms and replaces
      // named storeys with indices. Keep the same manual switches in both.
      const key = storey + "/" + room.name.replace(/^House\//, "") + suffix;
      lights.push({
        key,
        label: (room.label || room.name) + suffix,
        storey,
        room: room.name,
        type,
        bounds,
        floor,
        ceiling: mount,
        vaulted: !!ridge,
        slope,
        point,
        color,
        power,
        radius,
        drop: drop + Math.max(0, mount - ceiling),
      });
    }
    const count = room.roomType === "LIVING" && maxX - minX > 6500 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const x = (minX + ((maxX - minX) * (i + 0.5)) / count) / 1000;
      const y = (minY + maxY) / 2000;
      add(
        room.roomType,
        new T.Vector3(x, y, ceiling - profiles[room.roomType][2]),
        count > 1 ? " " + (i + 1) : "",
      );
    }
    if (room.roomType === "BEDROOM") {
      let n = 0;
      for (const s of model.solids) {
        if (s.storey !== storey || !s.id?.includes(":nightstand:")) continue;
        const shade = s.parts?.find((p) => p.material === "linen");
        if (!shade) continue;
        const pt = new T.Vector3(0, 0, (shade.top + shade.bottom) / 2000);
        for (const p of shade.footprint) {
          pt.x += p.x / (1000 * shade.footprint.length);
          pt.y += p.y / (1000 * shade.footprint.length);
        }
        pt.applyMatrix4(local);
        if (
          pt.x > bounds.x &&
          pt.x < bounds.y &&
          pt.y > bounds.z &&
          pt.y < bounds.w
        )
          add("BEDSIDE", pt, " · bedside " + ++n);
      }
    }
  }
  return lights;
}

// Evaluate diffuse light in plan coordinates. The room rectangle bounds
// the work while the visibility mask defines the actual illuminated area.
export function lightingUniforms(materials) {
  const vectors = () => ({
    value: Array.from({ length: limit }, () => new T.Vector4()),
  });
  const u = {
    lampLocal: { value: new T.Matrix4() },
    lampCount: { value: 0 },
    lampPos: vectors(),
    lampTint: vectors(),
    lampBox: vectors(),
    floorShadow: { value: null },
    wallShadow: { value: null },
    windowGain: { value: 0 },
  };
  lightMaterials(materials, u);
  return u;
}
export function lightMaterials(materials, u) {
  for (const [name, m] of materials) {
    const before = m.onBeforeCompile.bind(m),
      cache = m.customProgramCacheKey.bind(m);
    const pane = name === "pane" || name === "glass";
    const floor = name === "floor" || name === "tile";
    m.customProgramCacheKey = () => cache() + "|room" + pane + floor;
    m.onBeforeCompile = (s, r) => {
      before(s, r);
      Object.assign(s.uniforms, u);
      if (pane) {
        // Keep real surfaces behind the window visible. A lamp lights the
        // furniture and reveal, never the full area of a sheet of glass.
        // Fresnel adds the sky reflection only at a grazing angle.
        s.fragmentShader =
          "uniform float windowGain;\n" +
          s.fragmentShader.replace(
            "#include <opaque_fragment>",
            `float incidence=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
          float rim=pow(1.-incidence,4.);
          diffuseColor.a=clamp(diffuseColor.a+.62*rim,0.,.89);
          outgoingLight+=vec3(.15,.23,.31)*rim*windowGain;
          #include <opaque_fragment>`,
          );
        return;
      }
      s.vertexShader =
        "uniform mat4 lampLocal; varying vec3 roomPoint;\n" +
        s.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
        vec4 rp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          rp=instanceMatrix*rp;
        #endif
        roomPoint=(lampLocal*modelMatrix*rp).xyz;`,
        );
      s.fragmentShader =
        `varying vec3 roomPoint;
      uniform int lampCount;
      uniform mat4 lampLocal;
      uniform vec4 lampPos[${limit}], lampTint[${limit}], lampBox[${limit}];
      uniform sampler2D floorShadow,wallShadow;
      ` +
        s.fragmentShader.replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
      vec3 rn=mat3(lampLocal)*inverseTransformDirection(normal,viewMatrix);
      float cornerShade=0.;
      const float spill=${spill.toFixed(2)};
      for(int i=0;i<lampCount;i++){
        vec4 p=lampPos[i], c=lampTint[i], b=lampBox[i];
        if(roomPoint.z<p.w-.015 || roomPoint.z>c.w+.02) continue;
        vec2 edge=min(roomPoint.xy-b.xz,b.yw-roomPoint.xy);
        float outsideRoom=max(-edge.x,-edge.y);
        if(outsideRoom>=spill)continue;
        vec2 cell=vec2(float(i%8),float(i/8));
        // Offset the sample towards the visible side of a wall. This keeps
        // the face itself lit without shining through to the opposite side.
        vec2 atRoom=(roomPoint.xy+.04*rn.xy-b.xz+spill)/(b.yw-b.xz+2.*spill);
        vec2 mask=texture2D(wallShadow,(cell+clamp(atRoom,.005,.995))/vec2(8.,4.)).rg;
        float fade=1.-smoothstep(.06,spill,outsideRoom);
        float floorEdge=1.-smoothstep(.02,.28,roomPoint.z-p.w);
        float ceilingEdge=1.-smoothstep(.02,.18,c.w-roomPoint.z);
        cornerShade=max(cornerShade,mask.y*fade*(.16+.44*floorEdge+.30*ceilingEdge));
        if(mask.x<.001 || dot(c.rgb,c.rgb)<.00001)continue;
        vec3 d=p.xyz-roomPoint;
        float d2=dot(d,d);
        float nd=max(0.,dot(rn,d)*inversesqrt(d2+.001));
          float falloff=mask.x*fade*(.17+.83*nd)/(1.12+d2);
          falloff*=1.-.62*smoothstep(0.,.55,-d.z);
          ${
            floor
              ? `if(roomPoint.z<p.w+.02){
            vec2 uv=clamp((roomPoint.xy-b.xz)/(b.yw-b.xz),vec2(.005),vec2(.995));
            float shadow=texture2D(floorShadow,(cell+uv)/vec2(8.,4.)).a;
            falloff*=1.-.77*shadow*(1.-smoothstep(-.07,.14,outsideRoom));
          }`
              : ""
          }
          reflectedLight.directDiffuse+=diffuseColor.rgb*c.rgb*falloff;
      }
      reflectedLight.indirectDiffuse*=1.-cornerShade;
      reflectedLight.directDiffuse*=1.-.42*cornerShade;`,
        );
    };
  }
}

export function buildFixtures(v, plan) {
  const frame = new T.Matrix4();
  const u = v.lighting;
  u.lampLocal.value.copy(frame).invert();
  v.lamps = layoutLights(plan, v.model, frame);
  if (v.lamps.length > limit)
    v.lamps = v.lamps.sort((a, b) => b.power - a.power).slice(0, limit);
  u.lampCount.value = v.lamps.length;
  for (const [i, l] of v.lamps.entries()) {
    const { point, radius } = l;
    const group = (l.group = new T.Group());
    group.position.copy(point).applyMatrix4(frame);
    v.scene.add(group);
    const shade = (l.shade = new T.MeshStandardMaterial({
      color: 0xfaf3dc,
      roughness: 0.45,
      emissive: l.color,
    }));
    const trim = (l.trim = new T.MeshStandardMaterial({
      metalness: 0.58,
      roughness: 0.36,
    }));
    const grip = (l.grip = new T.Mesh(
      new T.SphereGeometry(radius + 0.085, 12, 8),
      v.gripMaterial,
    ));
    grip.visible = false;
    group.add(grip);
    u.lampPos.value[i].set(point.x, point.y, point.z, l.floor);
    u.lampBox.value[i].copy(l.bounds);
  }
  styleFixtures(v.lamps, v.styleName ?? "Modern");
  u.wallShadow.value?.dispose();
  u.wallShadow.value = wallShadows(v.model, v.lamps, v.doors);
  for (const patch of v.model.glows) {
    const window = v.model.solids.find((s) => s.id === patch.window);
    if (!window) continue;
    const pt = new T.Vector3();
    for (const p of window.footprint) pt.add(new T.Vector3(p.x, p.y, 0));
    pt.multiplyScalar(0.001 / window.footprint.length).applyMatrix4(
      u.lampLocal.value,
    );
    const lights = v.lamps.filter((l) => {
      const b = l.bounds;
      return (
        l.storey === patch.storey &&
        pt.x > b.x - 0.32 &&
        pt.x < b.y + 0.32 &&
        pt.y > b.z - 0.32 &&
        pt.y < b.w + 0.32
      );
    });
    const mesh = v.patches([patch], v.glowMaterial.clone());
    v.spills.push({ mesh, lights });
  }
}

// Close-ups and flyovers can move indoors while Outside stays selected.
// Check the camera on each draw, even when the weather has not changed.
export function updateGlazing(v) {
  v.lighting.wallShadow?.value?.updateDoors();
  const { x, y, z } = v.camera.position;
  const point = { x: x * 1000, y: y * 1000 };
  // Fade the exterior sky tint near a threshold, including a free camera
  // flying through a door or above the roof. Work in three dimensions so
  // the floor below the camera can't suppress reflections on an upper floor.
  let distance = v.isWalking && !v.walking.arriving ? 0 : 1500;
  for (const room of v.plan?.rooms ?? []) {
    if (!distance) break;
    const level =
      room.levelIndex == null
        ? v.model.storeys.find((s) => s.name === room.storey)
        : v.model.storeys[room.levelIndex];
    if (!level) continue;
    const floor = room.floor ?? level.elevation;
    const top =
      vaultHeight(v.model.vaults, room.name, point) ??
      floor + (room.roomHeight ?? level.height);
    const b = room.bounds;
    distance = Math.min(
      distance,
      Math.hypot(
        Math.max(0, b.minX - point.x, point.x - b.maxX),
        Math.max(0, b.minY - point.y, point.y - b.maxY),
        Math.max(0, floor - z * 1000, z * 1000 - top),
      ),
    );
  }
  const sky =
    T.MathUtils.smoothstep(distance, 0, 1500) *
    (1 - 0.91 * (v.windowDusk ?? 0));
  v.lighting.windowGain.value = sky;
  v.materials.get("pane").emissiveIntensity = 0;
  for (const name of ["pane", "glass"]) {
    const mat = v.materials.get(name);
    mat.opacity = 0.19 + 0.105 * sky;
    mat.metalness = 0.05;
    mat.roughness = 0.12;
  }
}

export function updateLights(v, dusk, cut, walking) {
  const tint = new T.Color();
  for (const [i, l] of v.lamps.entries()) {
    const manual = v.switches.get(l.key);
    const level =
      manual === undefined
        ? v.dayMinutes == null
          ? dusk
          : roomLight(l, v.dayMinutes)
        : Number(manual);
    // Removing a ceiling hides the fitting, but the room still receives light.
    const onFloor = l.storey <= cut;
    l.group.visible =
      onFloor && (l.type === "BEDSIDE" || walking || !!v.options?.roof);
    l.level = level;
    l.shade.emissiveIntensity = level * 1.65;
    tint.set(l.color).multiplyScalar(onFloor ? level * l.power : 0);
    // A pendant mounted halfway up a slope can still light the ridge.
    v.lighting.lampTint.value[i].set(
      tint.r,
      tint.g,
      tint.b,
      l.vaulted ? v.model.bounds.max.z / 1000 : l.ceiling,
    );
  }
  for (const { mesh, lights } of v.spills) {
    // Two pendants behind one window contribute independently, so
    // switching off either also reduces the pool of light outside.
    const flux = lights.reduce(
      (sum, l) => sum + (l.storey <= cut ? l.level * l.power : 0),
      0,
    );
    const level = 1 - Math.exp(-0.27 * flux);
    mesh.visible = level > 0;
    mesh.material.opacity = level * 0.75;
  }
}

// Build separate diffuser and trim meshes so a switch only changes the
// emissive material. The grip, ceiling anchor and lamp key stay in place.
export function styleFixtures(lamps, style) {
  for (const l of lamps) {
    if (l.finish === style) continue;
    l.finish = style;
    const modern = style === "Modern",
      deco = style === "Art Deco";
    const bedside = l.type === "BEDSIDE";
    const r = l.radius;
    const h = bedside
      ? 0.19
      : Math.min(l.drop * 1.2, l.drop > 0.25 ? 0.18 : 0.083);
    const shade = [],
      trim = [];
    function ring(parts, top, bottom, tall, z, n = 32) {
      const geometry = new T.CylinderGeometry(top, bottom, tall, n)
        .rotateX(Math.PI / 2)
        .translate(0, 0, z);
      parts.push(geometry);
    }
    if (modern) {
      const t = h * (bedside ? 0.98 : 0.55);
      ring(trim, r, r, t, 0);
      ring(shade, r * 0.92, r * 0.9, t * 0.31, -t * 0.54);
      ring(shade, r * 0.81, r * 0.83, t * 0.19, t * 0.51);
    } else if (deco) {
      // Stepped opal glass, bronze waist and a pendant finial.
      for (let i = 0; i < 3; i++) {
        const w = r * (1 - 0.19 * i);
        const z = h * (0.26 - i * 0.32);
        ring(shade, w, w * 0.86, h * 0.32, z, 12);
        ring(trim, w * 1.01, w * 1.01, h * 0.058, z + h * 0.15, 12);
      }
      ring(trim, r * 0.24, r * 0.13, h * 0.16, -h * 0.58, 12);
    } else {
      // Flared shade with a rolled hem and a turned cap.
      ring(shade, r * 0.43, r, h * 0.95, 0);
      ring(trim, r * 1.01, r * 0.99, 0.012, -h * 0.46);
      ring(trim, r * 0.48, r * 0.42, 0.017, h * 0.46);
      ring(trim, r * 0.12, r * 0.22, 0.032, h * 0.56);
    }
    if (!bedside) {
      const canopy = new T.CylinderGeometry(0.075, 0.075, 0.042, 24);
      const normal = new T.Vector3(
        -(l.slope?.dx ?? 0),
        -(l.slope?.dy ?? 0),
        1,
      ).normalize();
      canopy.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), normal),
      );
      canopy.translate(
        -normal.x * 0.02,
        -normal.y * 0.02,
        l.drop - normal.z * 0.02,
      );
      trim.push(canopy);
      if (l.drop > 0.04) ring(trim, 0.007, 0.007, l.drop, l.drop / 2, 12);
    }
    for (const [parts, mat] of [
      [shade, l.shade],
      [trim, l.trim],
    ]) {
      const geometry = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      const old = l.group.children.find((m) => m.material === mat);
      if (old) {
        old.geometry.dispose();
        old.geometry = geometry;
      } else {
        const mesh = new T.Mesh(geometry, mat);
        mesh.receiveShadow = true;
        l.group.add(mesh);
      }
    }
  }
}

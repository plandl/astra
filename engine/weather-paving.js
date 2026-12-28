import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

const finishes = new Set([
  "terrace",
  "path",
  "deck",
  "coping",
  "concrete",
  "water",
]);

// One slightly rough reflecting film for the whole site. Use the top
// triangles already compiled by PlanDL, keeping the paving joints, edges,
// pool openings and level changes. Only the reflection camera is shared.
export function pavingGeometry(viewer) {
  const positions = [],
    pool = [];
  const level = viewer.model.ground / 1000;
  for (const { mesh, material, storey } of viewer.buckets) {
    if (!finishes.has(material) || storey !== (viewer.model.groundStorey ?? 0))
      continue;
    const { position, normal } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i += 3) {
      if (normal.getZ(i) < 0.999 || Math.abs(position.getZ(i) - level) > 0.6)
        continue;
      for (let j = i; j < i + 3; j++) {
        positions.push(position.getX(j), position.getY(j), position.getZ(j));
        pool.push(Number(material === "water"));
      }
    }
  }
  for (const garden of [viewer.garden, viewer.context]) {
    if (!garden) continue;
    garden.updateWorldMatrix(true, false);
    const point = new T.Vector3();
    for (const slab of garden.userData.paving ?? []) {
      for (const i of [0, 1, 2, 2, 1, 3]) {
        point
          .set((i & 1) - 0.5, (i >> 1) - 0.5, 0.5)
          .applyMatrix4(slab)
          .applyMatrix4(garden.matrixWorld);
        positions.push(point.x, point.y, point.z);
        pool.push(0);
      }
    }
  }
  if (!positions.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("pool", new T.Float32BufferAttribute(pool, 1));
  return geometry;
}

// Seed a few three-dimensional splash crowns on the actual triangles.
// Each bead follows a short ballistic arc, in metres and seconds.
function spray(geometry, uniforms) {
  const { position } = geometry.attributes;
  const points = [];
  const triangle = new T.Triangle(),
    point = new T.Vector3();
  let seed = 71;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const read = (i) =>
    triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2);
  let area = 0;
  for (let i = 0; i < position.count; i += 3) area += read(i).getArea();
  const density = Math.min(11, 6000 / Math.max(1, area));
  for (let i = 0; i < position.count; i += 3) {
    const n = Math.floor(read(i).getArea() * density + random());
    for (let j = 0; j < n; j++) {
      const a = Math.sqrt(random()),
        b = random();
      point
        .copy(triangle.a)
        .multiplyScalar(1 - a)
        .addScaledVector(triangle.b, a * b)
        .addScaledVector(triangle.c, a * (1 - b));
      for (let k = 0; k < 3; k++) points.push(point.x, point.y, point.z);
    }
  }
  const beads = new T.BufferGeometry();
  beads.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform sampler2D shelter;
      uniform vec4 extent;
      uniform float seconds, rainfall;
      varying float opacity;
      void main() {
        vec3 p = (modelMatrix * vec4(position,1.)).xyz;
        vec2 uv = (p.xy-extent.xy)*extent.zw;
        float id = float(gl_VertexID/3);
        float m = fract(id*.61803);
        float phase = seconds*(.75+rainfall*.56+m*.5)+m*17.;
        float age = fract(phase);
        if (age > .25 || (all(equal(clamp(uv,0.,1.),uv)) && texture2D(shelter,uv).r > p.z+.05)) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 0.;
          return;
        }
        float angle = float(gl_VertexID)*2.39+floor(phase)*4.1;
        float t = age*.83;
        p.xy += vec2(sin(angle),cos(angle))*.29*t;
        p.z += t * (.98+.21*sin(angle*4.)-4.905*t);
        vec4 view = viewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix*view;
        gl_PointSize = clamp(11./max(.1,-view.z),1.4,6.);
        opacity = (1.-smoothstep(.0,.24,age))*(1.-smoothstep(6.,16.,-view.z));
      }`,
    fragmentShader: `
      varying float opacity;
      uniform float darkness;
      void main() {
        float bead = 1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(vec3(.75,.92,1.)*(1.-.66*darkness),bead*opacity*.78);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Points(beads, material);
  mesh.renderOrder = 2;
  return mesh;
}

const shader = {
  name: "Rain on paving",
  uniforms: Reflector.ReflectorShader.uniforms,
  vertexShader: `
    uniform mat4 textureMatrix;
    attribute float pool;
    varying float water;
    varying vec3 world;
    varying vec4 projected;
    void main() {
      water = pool;
      world = (modelMatrix * vec4(position,1.)).xyz;
      projected = textureMatrix * vec4(position,1.);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse, shelter;
    uniform vec4 extent;
    uniform float seconds, rainfall, darkness, moisture;
    varying float water;
    varying vec3 world;
    varying vec4 projected;

    float hash(vec2 cell) {
      vec3 p = fract(cell.xyx * vec3(.1031,.1030,.0973));
      p += dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float noise(vec2 p) {
      vec2 a = floor(p);
      vec2 b = smoothstep(0.,1.,fract(p));
      return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),
                 mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
    }
    // A small crown on contact, then a pair of spreading gravity waves.
    // Neighbouring cells have independent periods and impact locations.
    vec3 impact(vec2 p) {
      vec2 cell = floor(p);
      float seed = hash(cell);
      float phase = seconds * (.85 + rainfall*.69 + seed*.53) + seed*23.;
      float age = fract(phase);
      vec2 id = cell + floor(phase);
      vec2 offset = fract(p) - .5 - (vec2(hash(id),hash(id+41.))-.5)*.42;
      float r = length(offset);
      float dr = min(.08, fwidth(r));
      float wave = r - sqrt(age)*(.22+.104*seed);
      float front = 1. - smoothstep(.0,.018+dr,abs(wave));
      float wake = 1. - smoothstep(.0,.013+dr,abs(wave+.069));
      float rim = (front - .52*wake)*pow(1.-age,1.5);
      float spray = (1.-smoothstep(.0,.11,age))*(1.-smoothstep(.0,.107,r));
      float fade = (1.-smoothstep(.24,.3,r))*(1.-smoothstep(.025,.08,dr));
      vec2 slope = offset / max(r,.001) * rim;
      float crest = max(.0, .33*abs(rim) + .67*dot(slope,vec2(-.6,.8)));
      return vec3(slope, crest*.19 + spray*.52) * fade;
    }
    void main() {
      vec2 uv = (world.xy-extent.xy)*extent.zw;
      if (all(equal(clamp(uv,0.,1.),uv)) && texture2D(shelter,uv).r > world.z+.05)
        discard;
      vec2 p = world.xy;
      // A fixed height field in metres. High spots dry first. Low spots
      // retain sharp reflections while the remaining film becomes matte.
      float stone = noise(p*1.55)*.54 + noise(p*4.7)*.27 + noise(p*15.)*.13 + noise(p*49.)*.06;
      float depth = moisture - stone;
      float wet = max(water, smoothstep(.035,.42,depth));
      float damp = smoothstep(-.36,.16,depth) * smoothstep(0.,.22,moisture);
      vec3 drop = (impact(p*2.9) + .65*impact(p*4.2+19.3)) * (.5+.5*wet)*smoothstep(.0,.45,rainfall);
      float grain = noise(p*53.) - .5;
      vec2 jitter = vec2(noise(p*16.)-.5,grain) * (.02-.015*wet);
      jitter += water*.004*vec2(sin(19.*p.y+seconds), cos(11.*p.x-seconds));
      vec2 sampleAt = projected.xy / projected.w + jitter + drop.xy * .013;
      vec2 blur = (.00025+.003*(1.-wet))*vec2(.75,1.);
      vec3 reflection = (texture2D(tDiffuse,sampleAt+blur).rgb+
        texture2D(tDiffuse,sampleAt-blur).rgb+
        texture2D(tDiffuse,sampleAt+vec2(blur.x,-blur.y)).rgb+
        texture2D(tDiffuse,sampleAt+vec2(-blur.x,blur.y)).rgb)*.25;
      vec3 eye = normalize(cameraPosition - world);
      float fresnel = pow(1.-abs(eye.z),3.);
      float sheen = mix(.13,.61,wet) + .36*fresnel;
      vec3 reflected = reflection * sheen + vec3(.012,.019,.024)*(1.-darkness);
      reflected += vec3(.61,.78,.98) * drop.z * (.84+.48*wet) * (1.-.56*darkness);
      float alpha = mix((.32+.46*wet+.12*fresnel)*damp, (.42+.26*fresnel)*smoothstep(.0,.35,moisture),water);
      gl_FragColor = vec4(reflected, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function wetPaving(viewer, uniforms) {
  const geometry = pavingGeometry(viewer);
  if (!geometry) return null;
  const plane =
    viewer.garden && !viewer.plan?.plot
      ? viewer.model.ground / 1000 + 0.047
      : 0;
  geometry.translate(0, 0, -plane);
  const film = new Reflector(geometry, {
    textureWidth: 768,
    textureHeight: 512,
    multisample: 0,
    shader,
  });
  const beads = spray(geometry, uniforms);
  film.add(beads);
  film.userData.spray = beads;
  const dispose = film.dispose;
  film.dispose = () => {
    beads.geometry.dispose();
    beads.material.dispose();
    film.geometry.dispose();
    dispose();
  };
  film.position.z = plane;
  film.renderOrder = 1;
  Object.assign(film.material.uniforms, uniforms);
  Object.assign(film.material, {
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: T.DoubleSide,
    forceSinglePass: true,
  });

  // A stationary camera can keep its reflection as the rain ripples. Never
  // recurse through indoor mirrors, and skip the shower in the reflected sky.
  const draw = film.onBeforeRender;
  const lastView = new T.Matrix4();
  const view = new T.Matrix4();
  film.onBeforeRender = function (renderer, scene, camera) {
    if (camera !== viewer.camera) return;
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.forceUpdate && !viewer.swinging && lastView.equals(view)) return;
    const hidden = viewer.reflections
      .map(({ mesh }) => mesh)
      .filter((m) => m.visible);
    if (viewer.weather.drops.visible) hidden.push(viewer.weather.drops);
    for (const mesh of hidden) mesh.visible = false;
    try {
      draw.call(this, renderer, scene, camera);
      lastView.copy(view);
    } finally {
      for (const mesh of hidden) mesh.visible = true;
    }
  };
  viewer.scene.add(film);
  return film;
}

import * as T from "three";
import { neighbourhoodLayout } from "./neighbourhood/layout.js";
import { grassTuft } from "./groundcover.js";
import { sunsetWater } from "./coastal-sunset.js";

const { smoothstep, lerp } = T.MathUtils;
const fields = new WeakMap();

// Signed clearance from the half planes of a convex, anticlockwise cell.
// The layout is in millimetres, while all shore sampling is in metres.
function clearance(ring) {
  const planes = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    return [dy / length, -dx / length, (dx * a.y - dy * a.x) / (1000 * length)];
  });
  return (x, y) => {
    let d = -Infinity;
    for (const [a, b, c] of planes) d = Math.max(d, a * x + b * y + c);
    return d;
  };
}

// One distance field for the entire coast. Open edges reach the horizon,
// while an inset edge ends at the first obstruction in its allocated strip.
export function coastField(plot) {
  if (!plot?.edges.some((e) => e.beyond === "BEACH")) return;
  if (fields.has(plot)) return fields.get(plot);
  const shores = [],
    land = [];
  const zones = neighbourhoodLayout(plot);
  for (const zone of zones.values()) {
    const { edge, pieces } = zone;
    if (edge.beyond !== "BEACH") {
      for (const p of pieces) land.push(clearance(p));
      if (zone.hole) land.push(clearance(zone.hole));
      if (zone.cornerBounds && zone.next.beyond !== "BEACH")
        land.push(clearance(zone.cornerBounds));
      continue;
    }
    if (!zone.exposed) {
      for (const piece of pieces) {
        const outside = clearance(piece);
        shores.push((x, y) => -outside(x, y));
      }
      continue;
    }
    const { inward, start, end } = edge;
    const dx = (end.x - start.x) / edge.length;
    const dy = (end.y - start.y) / edge.length;
    const { next } = zone;
    const wraps = next.beyond === "BEACH" && zones.get(next.index).exposed;
    shores.push((x, y) => {
      // A shared headland uses a circular offset in the sector between
      // the normals. This keeps waves curling round the tip of the plot.
      if (wraps) {
        const a = x - end.x / 1000,
          b = y - end.y / 1000;
        if (
          a * dx + b * dy > 0 &&
          a * (next.end.x - end.x) + b * (next.end.y - end.y) < 0 &&
          (a * inward.x + b * inward.y < 0 ||
            a * next.inward.x + b * next.inward.y < 0)
        )
          return Math.hypot(a, b);
      }
      x -= start.x / 1000;
      y -= start.y / 1000;
      const u = x * dx + y * dy;
      const beyond = Math.max(0, -u, u - edge.length / 1000);
      return -inward.x * x - inward.y * y - 0.18 * beyond;
    });
  }
  const field = (x, y) => {
    let d = -Infinity;
    for (const shore of shores) d = Math.max(d, shore(x, y));
    if (d <= 0) return d;
    for (const outside of land) {
      d = Math.min(d, outside(x, y));
      if (d <= 0) return d;
    }
    return d;
  };
  fields.set(plot, field);
  return field;
}

// Keep the detail at the waterline. The ocean beyond it needs only a few
// additional rows, even on a large site.
function axis(low, high, pitch) {
  const values = [];
  const count = Math.ceil((high - low) / pitch);
  for (let i = 0; i <= count; i++) values.push(lerp(low, high, i / count));
  for (let d = pitch; d < 480; d *= 1.38) {
    values.unshift(low - d);
    values.push(high + d);
  }
  return values;
}

function profile(x, y, d) {
  const swell =
    Math.sin(0.27 * x + 0.19 * y) + 0.5 * Math.sin(0.57 * y - 0.44 * x);
  const dune = Math.sin(x * 1.1 - y * 0.6) * Math.cos(y * 0.84 + x * 0.93);
  const reach =
    d +
    smoothstep(d, 0, 5) * (swell + 0.16 * dune) * (1 - smoothstep(d, 15, 32));
  const ridge = 0.36 + 0.14 * swell + 0.11 * dune;
  const z = lerp(-0.06, 0.15 + ridge, smoothstep(d, 0.25, 2.3));
  return [reach, lerp(z, 0.13, smoothstep(reach, 2.3, 8))];
}

function shoreMaterial(clock) {
  const material = new T.MeshStandardMaterial({ roughness: 0.89 });
  const snow = { value: 0 };
  material.userData.snow = snow;
  material.userData.coastSun = { value: new T.Vector4(0, 0, 1, 0) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfTime = clock;
    shader.uniforms.shoreSnow = snow;
    shader.uniforms.coastSun = material.userData.coastSun;
    shader.vertexShader =
      `
      attribute float coast;
      varying vec3 shore;
      uniform float surfTime;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      shore = vec3(position.xy, coast);
      transformed.z += smoothstep(7.,12.,coast) * (.034*sin(coast*1.25 + surfTime*1.6)
                        + .018*cos(dot(position.xy,vec2(.64,.81)) - surfTime));
    `,
      );
    shader.fragmentShader =
      `
      varying vec3 shore;
      uniform float surfTime;
      uniform float shoreSnow;
      uniform vec4 coastSun;
      float grain(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float fleck(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),
                   mix(grain(i+vec2(0,1)),grain(i+1.),f.x),f.y);
      }
    ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      vec2 p = shore.xy;
      float t = surfTime;
      float d = shore.z;
      float patchiness = fleck(p*.45);
      float detail = 1. - smoothstep(.06,.4,length(fwidth(p)));
      float lace = fleck(p*2.2+vec2(t*.27,-t*.22));
      float froth = mix(.5, fleck(p*8.5+lace*1.5), detail);
      float wave = d - 8. + .55*sin(t*1.17+patchiness*2.1) + .42*(lace-.5) + .16*(froth-.5);
      float sea = smoothstep(-.12,.14,wave);
      float wet = smoothstep(6.15,7.9,d+patchiness*.55);
      vec3 sand = mix(vec3(.83,.64,.36),vec3(.49,.343,.19),wet);
      sand *= .92 + .15*patchiness + .14*(fleck(p*32.)-.5)*detail;
      sand = mix(sand,vec3(.87,.92,.95),shoreSnow*(1.-wet));
      float grass = 1.-smoothstep(.8,3.8,d+patchiness*1.3);
      sand = mix(sand,vec3(.29,.34,.14),grass*(1.-shoreSnow));
      float ripple = fleck(p*vec2(.55,1.78)+vec2(-t*.18,t*.32));
      vec3 shallows = mix(vec3(.12,.64,.57),vec3(.012,.35,.41),smoothstep(7.,16.,d+patchiness*2.));
      vec3 ocean = mix(shallows,vec3(.007,.105,.23),smoothstep(14.,42.,d));
      ocean *= .83+.3*ripple+.09*lace;
      float foam = 1.-smoothstep(.02,.42,abs(wave-.09));
      foam += (1.-smoothstep(.08,1.65,wave))*sea*smoothstep(.53,.89,lace*.65+froth*.45);
      float breaker = sin(d*1.32+t*1.55 + patchiness*1.45+.54*lace);
      foam += smoothstep(.89,1.,breaker)*smoothstep(.31,.78,lace+.18*froth)
              *smoothstep(8.,10.,d)*(1.-smoothstep(10.,23.,d));
      vec3 surf = mix(sand,ocean,sea);
      diffuseColor.rgb = mix(surf,vec3(.91,1.,.98),clamp(foam*(.7+.4*froth),0.,1.));
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor,.24,wet);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      vec2 chop = vec2(ripple-.5,lace-.5);
      normal = normalize(normal + mat3(viewMatrix)*vec3(chop*.36*sea,0.));
      float fresnel = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
      diffuseColor.rgb += sea*fresnel*vec3(.19,.24,.31);
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          sunsetWater + "\n#include <opaque_fragment>",
        )
        .replace(
          "#include <fog_fragment>",
          `
      vec3 seaColour = gl_FragColor.rgb;
      #include <fog_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb,seaColour,.91*coastSun.w*sea);
    `,
        );
  };
  return material;
}

// One instanced draw per kind of detail. Both clumps and stones are rooted
// in the same sampled dunes as the sand, without a timer or external assets.
function scatter(mesh, stones, tufts) {
  for (const [items, stone] of [
    [stones, true],
    [tufts, false],
  ]) {
    if (!items.length) continue;
    const batch = new T.InstancedMesh(
      stone ? new T.DodecahedronGeometry(1) : grassTuft(),
      new T.MeshStandardMaterial({ vertexColors: !stone, side: T.DoubleSide }),
      items.length,
    );
    batch.name = stone ? "Shore stones" : "Dune grass";
    const dummy = new T.Object3D();
    items.forEach(([x, y, z, r, a], i) => {
      dummy.position.set(x, y, z + (stone ? 0 : r * 0.36));
      dummy.rotation.set(0.09, stone ? 0.17 : 0.24, a);
      dummy.scale.set(r, r * 0.72, r * 0.62);
      if (!stone) dummy.scale.set(r * 0.16, r * 0.16, r);
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
      batch.setColorAt(
        i,
        new T.Color(stone ? 0x978878 : 0xb4b367).multiplyScalar(
          0.66 + 0.32 * Math.cos(a),
        ),
      );
    });
    batch.castShadow = batch.receiveShadow = true;
    mesh.add(batch);
  }
}

export function beach(plot, ground, clock = { value: 0 }) {
  const field = coastField(plot);
  if (!field) return;
  const { minX, minY, maxX, maxY } = plot.bounds;
  const pitch = Math.max(0.65, (maxX - minX) / 100000, (maxY - minY) / 100000);
  const xs = axis(minX / 1000 - 32, maxX / 1000 + 32, pitch);
  const ys = axis(minY / 1000 - 32, maxY / 1000 + 32, pitch);
  const indices = [],
    positions = [],
    depth = [],
    stones = [],
    tufts = [];
  const nearWater = new T.Box3();
  const point = new T.Vector3();
  const base = ground / 1000;
  let seed = 43;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const samples = new Float32Array(xs.length * ys.length);
  const ids = new Int32Array(samples.length).fill(-1);
  function vertex(index) {
    if (ids[index] !== -1) return ids[index];
    const x = xs[index % xs.length],
      y = ys[Math.floor(index / xs.length)];
    const [reach, z] = profile(x, y, samples[index]);
    ids[index] = depth.length;
    positions.push(x, y, base + z);
    depth.push(Math.max(-1, reach));
    return ids[index];
  }
  for (const [j, y] of ys.entries())
    for (const [i, x] of xs.entries()) {
      const d = field(x, y);
      const k = j * xs.length + i;
      samples[k] = d;
      if (i && j) {
        const a = k - xs.length - 1;
        if (
          Math.max(samples[a], samples[a + 1], samples[k], samples[k - 1]) > 0
        )
          indices.push(
            vertex(a),
            vertex(a + 1),
            vertex(k),
            vertex(a),
            vertex(k),
            vertex(k - 1),
          );
      }
      if (
        x < minX / 1000 - 32 ||
        y < minY / 1000 - 32 ||
        x > maxX / 1000 + 32 ||
        y > maxY / 1000 + 32
      )
        continue;
      if (d > 6 && d < 30)
        nearWater.expandByPoint(point.set(x, y, base + 0.13));
      if (d < 1.15 || d > 6.2) continue;
      const [, z] = profile(x, y, d);
      if (d < 3.3 && rand() < 0.16 && tufts.length < 1200)
        for (let n = 0; n < 7; n++)
          tufts.push([
            x + rand() * 0.38 - 0.19,
            y + rand() * 0.38 - 0.19,
            base + z - 0.03,
            0.21 + rand() * 0.38,
            rand() * 6.28,
          ]);
      else if (rand() < 0.028 && stones.length < 260)
        stones.push([
          x,
          y,
          base + z - 0.05,
          0.07 + rand() ** 3 * 0.4,
          rand() * 6.28,
        ]);
    }
  if (!indices.length) return;
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("coast", new T.Float32BufferAttribute(depth, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, shoreMaterial(clock));
  mesh.name = "Beach";
  mesh.receiveShadow = true;
  // The far ocean surrounds the camera. Only schedule extra animation
  // frames if the nearby surf is in the camera frustum.
  const frustum = new T.Frustum(),
    projection = new T.Matrix4();
  mesh.surfVisible = (camera) => {
    if (nearWater.isEmpty()) return false;
    projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    return frustum.setFromProjectionMatrix(projection).intersectsBox(nearWater);
  };
  mesh.season = ({ snow }) => {
    mesh.material.userData.snow.value = snow;
  };
  scatter(mesh, stones, tufts);
  return mesh;
}

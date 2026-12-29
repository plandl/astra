import { Color, MathUtils, Vector4 } from "three";

// Looking out from the property, left to right. Measure all three profiles
// in the same 473-unit view of Almaty, with y increasing down the picture.
// The third coordinate is depth in metres. Outer stations wrap past the view.
const width = 473,
  horizon = 238,
  span = 1.23;
const centres = [51, 84, 126];
const scale = (centre) => ((centre + 12) * span) / width;
const highScale = scale(centres[2]).toFixed(6);
const ranges = [
  [
    [-500, 216, 54],
    [-281, 198, 51],
    [-93, 222, 50],
    [-35, 203, 54],
    [0, 194, 52],
    [44, 199, 53],
    [82, 197, 50],
    [113, 203, 52],
    [163, 216, 48],
    [198, 218, 55],
    [235, 228, 56],
    [280, 225, 53],
    [308, 219, 54],
    [365, 210, 51],
    [416, 197, 54],
    [459, 193, 51],
    [533, 214, 52],
    [710, 184, 47],
    [973, 218, 51],
  ],
  [
    [-500, 188, 91],
    [-250, 153, 78],
    [-97, 197, 84],
    [-44, 166, 91],
    [0, 171, 81],
    [13, 165, 82],
    [30, 178, 88],
    [43, 170, 87],
    [66, 191, 90],
    [85, 169, 80],
    [110, 179, 84],
    [149, 195, 89],
    [173, 198, 86],
    [202, 178, 85],
    [228, 198, 84],
    [249, 203, 81],
    [268, 216, 82],
    [287, 221, 87],
    [310, 210, 78],
    [332, 213, 82],
    [358, 177, 83],
    [368, 168, 79],
    [399, 175, 87],
    [422, 188, 89],
    [452, 184, 81],
    [473, 173, 85],
    [541, 179, 82],
    [770, 153, 84],
    [973, 199, 87],
  ],
  [
    [-500, 117, 128],
    [-396, 102, 131],
    [-314, 132, 132],
    [-236, 86, 119],
    [-198, 110, 134],
    [-141, 139, 137],
    [-83, 94, 129],
    [-43, 135, 138],
    [-24, 116, 131],
    [0, 105, 133],
    [8, 98, 125],
    [16, 101, 126],
    [25, 89, 126],
    [34, 86, 124],
    [40, 86, 119],
    [45, 82, 118],
    [49, 81, 117],
    [57, 91, 122],
    [64, 93, 124],
    [74, 100, 129],
    [87, 102, 134],
    [96, 104, 139],
    [105, 99, 143],
    [116, 103, 143],
    [126, 102, 141],
    [138, 114, 138],
    [147, 119, 137],
    [159, 104, 137],
    [167, 106, 137],
    [173, 115, 137],
    [188, 107, 133],
    [197, 102, 129],
    [211, 99, 129],
    [215, 102, 131],
    [223, 97, 127],
    [232, 95, 124],
    [239, 90, 119],
    [246, 89, 120],
    [253, 96, 122],
    [264, 109, 121],
    [276, 113, 120],
    [284, 125, 117],
    [301, 136, 120],
    [321, 145, 125],
    [332, 149, 129],
    [345, 154, 139],
    [354, 145, 137],
    [362, 135, 134],
    [376, 130, 131],
    [393, 119, 130],
    [409, 109, 124],
    [421, 100, 121],
    [427, 102, 121],
    [437, 112, 123],
    [450, 117, 124],
    [463, 112, 122],
    [473, 122, 125],
    [509, 138, 119],
    [573, 92, 125],
    [635, 116, 133],
    [716, 88, 127],
    [780, 142, 141],
    [852, 98, 126],
    [973, 138, 132],
  ],
];
const { smoothstep, lerp } = MathUtils;
function station(points, u) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < u) i++;
  const [x, y, d] = points[i - 1],
    [end, top, far] = points[i];
  const t = (u - x) / (end - x);
  return [lerp(y, top, t), lerp(d, far, t)];
}

export function alpine(grid, l, noise, offset, right) {
  for (const [k, points] of ranges.entries()) {
    const dark = new Color([0x132d32, 0x102345, 0x263857][k]);
    const light = new Color([0x3b584c, 0x314c69, 0x7794af][k]);
    const cols = [174, 230, 432][k],
      rows = [32, 46, 72][k];
    const near = [32, 49, 78][k],
      far = [76, 118, 196][k];
    const centre = centres[k];
    const metres = scale(centre);
    // Preserve the changes in slope at the principal summits. The highest
    // detail is near the centre, where the viewer looks across the valley.
    const sections = Array.from({ length: cols + 1 }, (_, i) => {
      const t = right * ((2 * i) / cols - 1);
      const u = t * (301 + 435 * t ** 4);
      const [line, distance] = station(points, u + width / 2);
      const depth = lerp(centre, distance, 0.32);
      const x = u * metres;
      const crest =
        1.6 + ((horizon - line) * metres * (depth + 12)) / (centre + 12);
      return { x, depth, crest };
    });
    const firs = [];
    grid(cols, rows, (t, v, i, j) => {
      const { x, depth, crest } = sections[i];
      const face = 1 - Math.abs(2 * v - 1);
      const y = lerp(v < 0.5 ? near : far, depth, face);
      const u = x * right;
      // Rock spurs diverge as they descend. Keep the relief off the
      // skyline so the two snowy bowls and the deep eastern pass survive.
      const run = depth - y;
      const a =
        x + run * 0.39 * Math.sin(x * 0.09) + 1.4 * noise(x * 0.14, y * 0.12);
      const fold = (f, g) => 1 - Math.abs(2 * noise(f, g) - 1);
      const spine = fold(a * 0.075, y * 0.026);
      const flutes = fold(a * 0.29, y * 0.084);
      const fleck = noise(x * 1.34, y * 0.82);
      const relief = 0.62 * spine + 0.28 * flutes + 0.1 * fleck;
      const cut = (1 - face) * face;
      const slope = face ** [1.14, 1.05, 1.08][k];
      const rise =
        crest * slope +
        (relief - 0.52) * (face * 0.7 + cut * [7, 10, 27][k]) +
        (fleck - 0.5) * face * 0.64;
      const z =
        (rise + 0.55 * face) * smoothstep(Math.min(t, 1 - t), 0, 0.095) - 0.55;
      const c = dark.clone().lerp(light, 0.6 * relief + 0.4 * spine);
      c.multiplyScalar(0.86 + 0.28 * fleck);
      if (
        k === 0 &&
        v < 0.52 &&
        z > 0.03 &&
        noise(i * 3.7, j * 17) < 0.3 + 0.62 * spine
      ) {
        firs.push([
          l / 2 + u,
          offset + y,
          z,
          0.46 + noise(i * 13, j * 7) * 1.38,
        ]);
      }
      return [l / 2 + u, offset + y, z, c];
    });
    // Small firs break up the nearest skyline and connect the valley
    // planting to the tree line. Keep them in the same terrain draw.
    for (const [x, y, z, h] of firs) {
      const tone = new Color(0x132f28).lerp(
        new Color(0x34574a),
        noise(x * 2, y * 2),
      );
      grid(8, 1, (t, v, i) => {
        const a = t * 2 * Math.PI + x,
          r = (1 - v) * (i % 2 ? 0.12 : 0.23) * h;
        return [
          x + Math.cos(a) * r,
          y + Math.sin(a) * r,
          z - 0.38 + v * h,
          tone,
        ];
      });
    }
  }
}

// Fine detail belongs on the rock rather than the camera. Fixed model-space
// coordinates keep the snow, shale and grass stable under a moving viewpoint.
export function rockMaterial(material, edge, offset = 0) {
  const ridgeAxis = new Vector4(
    (edge.start.x + edge.end.x) / 2000 - offset * edge.inward.x,
    (edge.start.y + edge.end.y) / 2000 - offset * edge.inward.y,
    -edge.inward.y,
    edge.inward.x,
  );
  const winter = { value: 0 };
  material.customProgramCacheKey = () => "alpine";
  material.onBeforeCompile = (s) => {
    s.uniforms.winter = winter;
    s.uniforms.ridgeAxis = { value: ridgeAxis };
    s.vertexShader =
      "varying vec3 terrainPoint;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nterrainPoint=position;",
      );
    s.fragmentShader =
      `
      varying vec3 terrainPoint;
      uniform float winter;
      uniform vec4 ridgeAxis;
      float strataHash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1137,.1293));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float strata(vec2 p) {
        vec2 a=floor(p),u=fract(p); u=u*u*(3.-2.*u);
        return mix(mix(strataHash(a),strataHash(a+vec2(1.,0.)),u.x),
                   mix(strataHash(a+vec2(0.,1.)),strataHash(a+vec2(1.)),u.x),u.y);
      }
      ` +
      s.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      float altitude=terrainPoint.z;
      vec2 local=terrainPoint.xy-ridgeAxis.xy;
      float depth=dot(local,vec2(-ridgeAxis.w,ridgeAxis.z));
      if(depth>31.){
        // Keep successive foothills blue in the distance, including below
        // the snow line. Fir colour follows the same seasonal vertex tint.
        vec2 uv=vec2(dot(local,ridgeAxis.zw),depth+.7*altitude);
        float forest=.44*strata(uv*.48)+.32*strata(uv*2.4)+.24*strata(uv*7.4);
        float haze=smoothstep(32.,81.,depth+7.*forest);
        vec3 woods=diffuseColor.rgb*(.36+1.19*forest);
        woods=mix(woods,woods*vec3(.22,.34,.52)+vec3(.004,.022,.064),haze*(1.-winter));
        diffuseColor.rgb=mix(diffuseColor.rgb,woods,smoothstep(32.,52.,depth));
        if(depth>87. && altitude>7.){
          // Diagonal bands of exposed rock part at each crest and
          // converge below the two snow basins. Keep their widths stable.
          float x=uv.x/${highScale}+${(width / 2).toFixed(1)};
          float y=${horizon.toFixed(1)}-(altitude-1.6)/${highScale};
          float hollow=min(abs(x-145.),abs(x-342.));
          float basin=1.-smoothstep(8.,39.,hollow);
          float right=smoothstep(40.,74.,x)-smoothstep(123.,154.,x)
                     +smoothstep(212.,259.,x)-smoothstep(325.,349.,x)
                     +smoothstep(404.,433.,x);
          float warp=6.*strata(vec2(x*.053,y*.066))+1.7*strata(vec2(x,y)*.17);
          vec2 l=vec2(x+warp+.79*y,y), r=vec2(x+warp-.76*y,y);
          float flute=mix(strata(l*vec2(.24,.047)),strata(r*vec2(.26,.056)),right);
          float vein=mix(strata(l*vec2(.55,.13)),strata(r*vec2(.5,.11)),right);
          float grit=.51*strata(vec2(x,y)*.74+vein)+.49*strata(vec2(x,y)*1.84);
          vec3 n=inverseTransformDirection(normal,viewMatrix);
          float slope=max(n.z,0.);
          float side=dot(n.xy,ridgeAxis.zw);
          float spur=1.-smoothstep(4.,31.,abs(x+warp-244.-.27*(y-107.)));
          float gully=1.-smoothstep(2.,11.,abs(x+warp-225.-.31*(y-127.)));
          float snow=(180.+25.*basin-y+58.*winter)*.012 + 1.06*(slope-.66)
                    +1.25*(flute-.5)+.91*(vein-.5)+.84*(grit-.5)-.16*spur+.34*gully;
          float ice=smoothstep(.08,.2,snow);
          vec3 shale=mix(vec3(.008,.024,.06),vec3(.077,.131,.229),grit);
          vec3 rock=mix(shale,vec3(.7,.82,1.04),ice);
          rock*=(.76+.44*grit)*(.65+.58*smoothstep(-.59,.41,side));
          float high=smoothstep(87.,104.,depth)*smoothstep(7.,17.,altitude+4.*flute);
          diffuseColor.rgb=mix(woods,rock,high);
        }
      }
      `,
        )
        .replace(
          "#include <fog_fragment>",
          `
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float mist=fogDensity*mix(.53,1.,smoothstep(.0065,.013,fogDensity))*vFogDepth;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-mist*mist));
        #else
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,smoothstep(fogNear,fogFar,vFogDepth));
        #endif
      #endif`,
        );
  };
  return winter;
}

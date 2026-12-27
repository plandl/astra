import { MathUtils } from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

// At 100 m a 5 cm near plane can quantize two surfaces 12 mm apart to
// the same depth. Spend that precision on glass, frames and road markings
// when flying above the roof, retaining the close range for walkthroughs.
export function prepareLens({ camera, model, key }, active) {
  const clearance = model ? camera.position.z - model.bounds.max.z / 1000 : 0;
  let span = 1,
    near = MathUtils.clamp(clearance * 0.06, 0.05, 3),
    far = 500;
  if (active) {
    const { min, max } = model.bounds;
    span = Math.max(1, Math.hypot(max.x - min.x, max.y - min.y) / 1000);
    const distance = camera.position.distanceTo(key.target.position);
    const radius = Math.max(span, (max.z - min.z) / 1000);
    near = MathUtils.clamp(distance - radius, 0.05, 3);
    far = Math.max(far, distance + radius * 2);
  }
  if (near !== camera.near || far !== camera.far) {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  return span;
}

// Reuse the contact pass's depth buffer. With shading off, read the scene's
// own depth instead. No second draw of the model or time-varying jitter.
export class MiniatureLens extends ShaderPass {
  constructor(camera, depth) {
    super({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        near: { value: camera.near },
        far: { value: camera.far },
        focus: { value: 1 },
        zoom: { value: 1 },
      },
      vertexShader: `
        varying vec2 xy;
        void main(){
          xy = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 xy;
        uniform sampler2D tDiffuse, tDepth;
        uniform float near, far, focus, zoom;
        float distanceAt(vec2 p){
          float d = texture2D(tDepth, p).r;
          return near * far / (far + d * (near - far));
        }
        void main(){
          vec2 size = vec2(textureSize(tDiffuse, 0));
          float z = distanceAt(xy);
          // Tilt the plane of sharp focus across the facade. Keep a generous
          // in-focus zone and progressively close the aperture at close range.
          float tilt = dot(xy - .5, vec2(.075, .69));
          float coc = abs(2.35 * (1. - focus / z) + tilt);
          float radius = min(min(size.y, size.x) * .0085, 13.) * zoom * smoothstep(.145, .72, coc);
          vec3 rgb = texture2D(tDiffuse, xy).rgb;
          if (radius > .5) {
            // Golden-angle disc. Reject foreground samples on the far side
            // of a silhouette, so a sharp roof doesn't bleed into the paper.
            vec2 v = vec2(1., 0.);
            float weight = 1.;
            for (int i = 0; i < 24; ++i) {
              v = mat2(-.73737, .67549, -.67549, -.73737) * v;
              vec2 p = xy + v * sqrt((float(i) + .5) / 24.) * radius / size;
              float tap = distanceAt(p);
              float w = 1. - smoothstep(.015, .075, (z - tap) / z);
              rgb += texture2D(tDiffuse, p).rgb * w;
              weight += w;
            }
            rgb /= weight;
          }
          // Fixed fine grain in the midtones. No animated noise on stills.
          float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
          gl_FragColor = vec4(rgb * (.976 + .048 * grain), 1.);
        }`,
    });
    this.depth = depth;
    this.enabled = false;
  }
  aim(camera, target, span) {
    const distance = camera.position.distanceTo(target);
    this.uniforms.near.value = camera.near;
    this.uniforms.far.value = camera.far;
    this.uniforms.focus.value = Math.max(
      distance * 0.92,
      distance - span * 0.13,
    );
    this.uniforms.zoom.value = Math.min(1, distance / span);
  }
  render(renderer, write, read, ...args) {
    this.uniforms.tDepth.value = this.depth ?? read.depthTexture;
    super.render(renderer, write, read, ...args);
  }
}

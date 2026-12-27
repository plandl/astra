import { MiniatureLens } from "./miniature-lens.js";
import { DepthTexture, WebGLRenderTarget, HalfFloatType, Vector2 } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

// Transparent panes, cut-away storeys and mirror helpers cannot occlude rooms.
class Contact extends GTAOPass {
  render(...args) {
    const hidden = [];
    this.scene.traverseVisible((o) => {
      if (
        o.isMesh &&
        (o.material.transparent ||
          !o.material.colorWrite ||
          o.userData.reflection ||
          o.userData.noAO)
      )
        hidden.push(o);
    });
    for (const o of hidden) o.visible = false;
    try {
      super.render(...args);
    } finally {
      for (const o of hidden) o.visible = true;
    }
  }
}
export function film(renderer, scene, camera, shaded = true) {
  const size = renderer.getSize(new Vector2());
  const target = new WebGLRenderTarget(size.x, size.y, {
    type: HalfFloatType,
    samples: shaded ? 2 : 0,
    depthTexture: shaded ? null : new DepthTexture(size.x, size.y),
  });
  const fx = new EffectComposer(renderer, target);
  fx.setPixelRatio(renderer.getPixelRatio());
  fx.addPass(new RenderPass(scene, camera));
  let depth;
  if (shaded) {
    const ambient = new Contact(scene, camera, size.x, size.y);
    ambient.updateGtaoMaterial({
      radius: 0.48,
      thickness: 0.18,
      samples: 12,
      distanceExponent: 1,
      scale: 1.5,
    });
    ambient.updatePdMaterial({
      radius: 10,
      rings: 3,
      samples: 16,
      normalPhi: 1,
    });
    fx.addPass(ambient);
    fx.glow = new UnrealBloomPass(size, 0.28, 0.34, 0.58);
    fx.addPass(fx.glow);
    depth = ambient.depthTexture;
  }
  fx.lens = new MiniatureLens(camera, depth);
  fx.addPass(fx.lens);
  fx.addPass(
    new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader:
        "varying vec2 xy;void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 xy;
      void main(){
        vec3 rgb=texture2D(tDiffuse,xy).rgb;
        float y=dot(rgb,vec3(.2126,.7152,.0722));
        vec3 bias=mix(vec3(.95,1.,1.06),vec3(1.045,1.,.94),smoothstep(.04,1.25,y));
        vec2 p=xy-.5;
        gl_FragColor=vec4(max(vec3(0.),mix(vec3(y),rgb,1.09)*bias*(1.-.34*dot(p,p))),1.);
      }`,
    }),
  );
  fx.addPass(new OutputPass());
  fx.setSize(size.x, size.y);
  return fx;
}

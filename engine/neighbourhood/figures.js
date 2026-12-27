import * as T from "three";

// Keep joints in a lightweight pose graph. Each primitive, including all
// articulated limbs, costs one instanced draw per shape per street.
export function figures(group) {
  const root = new T.Group(),
    batches = [];
  function joint(parent, x = 0, y = 0, z = 0) {
    const node = new T.Object3D();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }
  function shape(
    geometry,
    material = new T.MeshStandardMaterial({ roughness: 0.78 }),
  ) {
    const batch = { nodes: [], geometry, material };
    batches.push(batch);
    return (parent, color, x, y, z, w, d, h) => {
      const node = joint(parent, x, y, z);
      node.scale.set(w, d, h);
      let actor = node;
      while (actor.parent !== root) actor = actor.parent;
      batch.nodes.push({ node, actor, color: new T.Color(color) });
      return node;
    };
  }
  const box = shape(new T.BoxGeometry());
  const oval = shape(new T.IcosahedronGeometry(0.5, 1));
  const rod = shape(
    new T.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2),
  );
  const zAxis = new T.Vector3(0, 0, 1),
    delta = new T.Vector3();
  function bone(parent, color, width, primitive = rod) {
    const part = primitive(parent, color, 0, 0, 0, width, width, 1);
    return (a, b) => {
      delta.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      part.scale.z = delta.length() + (primitive === oval ? width * 0.75 : 0);
      part.position.fromArray(a).addScaledVector(delta, 0.5);
      part.quaternion.setFromUnitVectors(zAxis, delta.normalize());
    };
  }
  function finish() {
    for (const batch of batches) {
      const { nodes, geometry, material } = batch;
      if (!nodes.length) {
        geometry.dispose();
        material.dispose();
        continue;
      }
      const mesh = new T.InstancedMesh(geometry, material, nodes.length);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false; // The entire street is culled together.
      nodes.forEach(({ color }, i) => mesh.setColorAt(i, color));
      mesh.receiveShadow = !material.transparent;
      group.add(mesh);
      batch.mesh = mesh;
      const fade = new T.InstancedBufferAttribute(
        new Float32Array(nodes.length),
        1,
      );
      geometry.setAttribute("presence", fade.setUsage(T.DynamicDrawUsage));
      // Screen-door fade avoids sorting hundreds of overlapping transparent
      // parts and keeps the physical size constant as a route wraps.
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "attribute float presence; varying float coverage;\n" +
          shader.vertexShader.replace(
            /void main\(\)\s*\{/,
            "$& coverage = presence;",
          );
        shader.fragmentShader =
          "varying float coverage;\n" +
          shader.fragmentShader.replace(
            /void main\(\)\s*\{/,
            `$&
            if (coverage < 1. && coverage <= fract(52.982 *
              fract(dot(gl_FragCoord.xy, vec2(.06711,.005837))))) discard;`,
          );
      };
    }
    return (sun) => {
      root.updateMatrixWorld();
      for (const { mesh, nodes } of batches) {
        if (!mesh) continue;
        mesh.castShadow = !sun && !mesh.material.transparent;
        const fade = mesh.geometry.getAttribute("presence");
        for (let i = 0; i < nodes.length; i++) {
          const { actor, node } = nodes[i];
          fade.setX(i, actor.presence ?? 1);
          mesh.setMatrixAt(i, node.matrixWorld);
        }
        fade.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
  }
  return { root, joint, shape, box, oval, rod, bone, finish };
}

// A soft footprint keeps tyres and paws grounded even in diffuse light.
export function softPatch(rig, opacity, light = false) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: light ? T.AdditiveBlending : T.NormalBlending,
    uniforms: { amount: { value: opacity } },
    vertexShader: `
      varying vec2 p;
      varying vec3 tint;
      void main() {
        p = uv * 2. - 1.;
        tint = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec3 tint;
      uniform float amount;
      void main() {
        gl_FragColor = vec4(tint, amount * pow(max(0.,1.-dot(p,p)), 1.65));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const patch = rig.shape(new T.PlaneGeometry(), material);
  patch.alpha = material.uniforms.amount;
  return patch;
}

import {
  BufferGeometry,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  ShadowMaterial,
  Vector3,
} from "three";
import { ease } from "./origami.js";

// A ruled drawing surface in world space. Fade the paper radially so that
// the garden is revealed from the foundation outwards as the roof closes.
export function blueprint(viewer, storeys, center, bounds) {
  const paper = new Mesh(
    new PlaneGeometry(400, 400),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { progress: { value: 0 } },
      vertexShader: `
      varying vec2 point;
      void main() {
        point = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      varying vec2 point;
      uniform float progress;
      float rule(vec2 p) {
        vec2 d = fwidth(p);
        vec2 line = abs(fract(p - .5) - .5) / max(d, vec2(.0001));
        return (1. - smoothstep(.0, .95, min(line.x, line.y)))
          * (1. - smoothstep(.07, .25, max(d.x, d.y)));
      }
      void main() {
        float radius = length(point);
        float wave = (radius + 3.) / 44. - progress;
        vec3 ink = vec3(.31, .80, 1.);
        vec3 paper = mix(vec3(.018,.095,.204), vec3(.031,.252,.437),
          1. - smoothstep(4., 24., radius));
        paper += ink * (.07 * rule(point * 2.) + .13 * rule(point * .5));
        paper += ink * .24 * (1. - smoothstep(.0,.016,abs(wave)));
        gl_FragColor = vec4(paper, smoothstep(-.065,.065,wave) *
          (1. - smoothstep(.77, 1., progress)));
      }`,
    }),
  );
  paper.position.copy(center);
  paper.position.z = viewer.model.ground / 1000 + 0.045;
  paper.renderOrder = -2;
  // The same sun that lights the panels projects onto the drawing board.
  const shadow = new Mesh(
    paper.geometry,
    new ShadowMaterial({ color: 0x001125 }),
  );
  shadow.receiveShadow = true;
  shadow.position.copy(paper.position);
  shadow.renderOrder = -1;
  viewer.scene.add(paper, shadow);

  const { minX, maxX, minY, maxY } =
    bounds ?? viewer.plan.plot?.bounds ?? viewer.plan.grid.outerBounds;
  const corners = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const ink = new LineBasicMaterial({
    color: 0x86f6ff,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const marks = storeys.map((group, i) => {
    const z = viewer.model.storeys[i].elevation / 1000;
    const points = [];
    const tick = (x, y, dx, dy) =>
      points.push(
        new Vector3(x - dx, y - dy, z),
        new Vector3(x + dx, y + dy, z),
      );
    for (const [u, v] of corners) {
      const sx = u === minX ? -1 : 1,
        sy = v === minY ? -1 : 1;
      const x = u / 1000 + sx * 0.28,
        y = v / 1000 + sy * 0.28;
      tick(x, y, 0.47, 0);
      tick(x, y, 0, 0.47);
      const dx = (maxX - minX) / 4000 + 0.14;
      const dy = (maxY - minY) / 4000 + 0.14;
      tick(x, y - sy * dy, 0, dy - 0.29);
      tick(x - sx * dx, y, dx - 0.29, 0);
    }
    const lines = new LineSegments(
      new BufferGeometry().setFromPoints(points),
      ink,
    );
    lines.visible = !i || viewer.options.roof || viewer.options.storey !== 0;
    group.add(lines);
    return lines;
  });
  // Draw the projection lines of the raised floor back onto the sheet.
  const guide = new LineSegments(
    new BufferGeometry().setFromPoints(
      corners.flatMap(([u, v]) => {
        const x = u / 1000 + (u === minX ? -0.28 : 0.28);
        const y = v / 1000 + (v === minY ? -0.28 : 0.28);
        return [new Vector3(x, y, 0), new Vector3(x, y, 6)];
      }),
    ),
    new LineDashedMaterial({
      color: 0x8af8ff,
      dashSize: 0.12,
      gapSize: 0.09,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  guide.computeLineDistances();
  viewer.scene.add(guide);
  return {
    draw(t) {
      const progress = viewer.options.roof ? t : t * 1.18;
      paper.visible = progress < 0.89;
      paper.material.uniforms.progress.value = ease(progress, 0.642, 0.89);
      shadow.visible = progress < 0.72;
      shadow.material.opacity = 0.46 * (1 - ease(progress, 0.63, 0.72));
      const fade = 1 - ease(t, 0.65, 0.737);
      ink.opacity = 0.88 * fade;
      if (!marks[1]) {
        guide.visible = false;
        return;
      }
      guide.visible = marks[1].visible && t > 0.438 && t < 0.737;
      guide.material.opacity = fade * ease(t, 0.438, 0.497);
      const top = storeys[1].position;
      guide.position.set(top.x, top.y, 0);
      guide.scale.z = (top.z + viewer.model.storeys[1].elevation / 1000) / 6;
    },
    dispose() {
      for (const mark of marks) {
        mark.removeFromParent();
        mark.geometry.dispose();
      }
      ink.dispose();
      guide.removeFromParent();
      guide.geometry.dispose();
      guide.material.dispose();
      shadow.removeFromParent();
      shadow.material.dispose();
      paper.removeFromParent();
      paper.geometry.dispose();
      paper.material.dispose();
    },
  };
}

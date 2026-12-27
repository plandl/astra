import * as T from "three";
import { FestiveLights } from "../node_modules/@plandl/3d/dist/festive.js";

const palettes = {
  Modern: [0xffedb0, 0x89d9ff, 0xf6fbff, 0x4181d0],
  "Art Deco": [0xffcf52, 0x17ce9b, 0xffedb7, 0xe39a26],
  Country: [0xffd378, 0xe62028, 0xffedb4, 0x39bc64],
};

function topper() {
  const shape = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      r = i % 2 ? 0.164 : 0.396;
    const x = r * Math.sin(a),
      y = r * Math.cos(a);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new T.ExtrudeGeometry(shape, {
    depth: 0.078,
    bevelSegments: 2,
    bevelSize: 0.014,
    bevelThickness: 0.03,
  })
    .translate(0, 0, -0.039)
    .rotateX(Math.PI / 2);
}

// Keep PlanDL's tree positions, light paths, calendar and storey cuts.
// Ornament instances live in the same seasonal group as the strand.
export class SpruceLights extends FestiveLights {
  ornaments = new T.SphereGeometry(1, 14, 10);
  enamel = new T.MeshStandardMaterial({ metalness: 0.42, roughness: 0.19 });
  tinsel = new T.MeshStandardMaterial({
    color: 0xffcd72,
    roughness: 0.28,
    metalness: 0.46,
  });
  spruces = [];
  constructor(garland) {
    super(garland);
    this.starGeometry.dispose();
    this.starGeometry = topper();
  }
  build(strings, style) {
    super.build(strings);
    for (const { string, group, halos } of this.shown) {
      if (string.kind !== "tree" || !string.star || string.bulbs.length < 6)
        continue;
      const star = group.children.find((o) => o.geometry === this.starGeometry);
      star.scale.setScalar(1);
      const bulbs = group.children.find(
        (o) => o.geometry === this.bulbGeometry,
      );
      const halo = halos.find((o) => o.material === this.haloMaterial);
      const curve = [];
      for (let i = 0; i < string.bulbs.length; i += 3)
        curve.push(
          new T.Vector3().fromArray(string.bulbs, i).multiplyScalar(0.001),
        );
      group.add(
        new T.Mesh(
          new T.TubeGeometry(
            new T.CatmullRomCurve3(curve),
            curve.length * 2,
            0.014,
            6,
          ),
          this.tinsel,
        ),
      );
      const count = Math.floor(curve.length / 5);
      const balls = new T.InstancedMesh(this.ornaments, this.enamel, count);
      const matrix = new T.Matrix4();
      for (let i = 0; i < count; i++) {
        const pos = curve[5 * i + 2].clone();
        const size = (i % 3 === 0 ? 0.122 : 0.094) * (1 - (0.34 * i) / count);
        pos.z -= size;
        balls.setMatrixAt(
          i,
          matrix.makeScale(size, size, size).setPosition(pos),
        );
      }
      group.add(balls);
      this.spruces.push({ group, balls, bulbs, halo });
    }
    this.style(style);
  }
  style(style) {
    const colors = (palettes[style] ?? palettes.Modern).map(
      (c) => new T.Color(c),
    );
    for (const tree of this.spruces) {
      const { balls, bulbs, halo } = tree;
      for (let i = 0; i < balls.count; i++)
        balls.setColorAt(i, colors[(i * 3 + 1) % 4]);
      for (let i = 0; i < bulbs.count; i++) bulbs.setColorAt(i, colors[i % 4]);
      balls.instanceColor.needsUpdate = true;
      bulbs.instanceColor.needsUpdate = true;
      tree.colors = bulbs.instanceColor.array.slice();
      halo.geometry.attributes.color.array.set(tree.colors);
      halo.geometry.attributes.color.needsUpdate = true;
    }
  }
  frame(seconds, animate) {
    let active = false;
    for (const { group, halo, colors } of this.spruces) {
      if (!group.visible || !halo.visible || !this.group.visible) continue;
      active = true;
      const light = halo.geometry.attributes.color;
      for (let i = 0; i < light.count; i++) {
        const phase = seconds * (1.75 + (i % 5) * 0.18) + i * 2.4;
        const glow = animate ? 1.1 + 0.58 * Math.sin(phase) : 1.1;
        light.setXYZ(
          i,
          colors[3 * i] * glow,
          colors[3 * i + 1] * glow,
          colors[3 * i + 2] * glow,
        );
      }
      light.needsUpdate = true;
    }
    return active && animate;
  }
  clear() {
    this.spruces.length = 0;
    super.clear();
  }
  dispose() {
    super.dispose();
    this.ornaments.dispose();
    this.enamel.dispose();
    this.tinsel.dispose();
  }
}

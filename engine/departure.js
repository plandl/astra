import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  CanvasTexture,
  Vector3,
} from "three";
import { ease } from "./assembly.js";
import { vehicleDoorParts, vehicleParts } from "./vehicles.js";

function centre(part, axis) {
  const a = part.footprint.map((p) => p[axis]);
  return (Math.min(...a) + Math.max(...a)) / 2;
}

export function axles(car) {
  const tyres = car.parts.filter(
    (p) => p.bottom === car.bottom && p.form?.shape === "roller",
  );
  const ys = tyres.map((p) => centre(p, "y"));
  return {
    tyres,
    x: centre(car, "x") / 1000,
    rear: Math.min(...ys) / 1000,
    base: (Math.max(...ys) - Math.min(...ys)) / 1000,
  };
}

// Rear axle path in metres. Back straight through the paired gates, then
// steer left in reverse and right in drive. The two arcs share a tangent at
// the gear change. Wheel roll uses signed distance, including during seeks.
export function driveAt(t, axle) {
  const radius = 3.6;
  const straight = axle.rear + 3.55;
  const turn = Math.PI / 3;
  const reversing = (straight + radius * turn) * ease(t, 14.2, 22);
  const backing = Math.max(0, reversing - straight) / radius;
  const forward = 48 * Math.max(0, (Math.min(28, t) - 22.45) / 5.55) ** 2;
  const arc = Math.min(Math.PI / 2 - turn, forward / radius);
  const heading = backing + arc;
  const x =
    axle.x -
    radius * (1 - Math.cos(backing)) +
    radius * (Math.cos(backing) - Math.cos(heading)) +
    forward -
    arc * radius;
  const y =
    axle.rear -
    Math.min(straight, reversing) +
    radius * (Math.sin(heading) - 2 * Math.sin(backing));
  const lock = Math.atan(axle.base / radius);
  return {
    x,
    y,
    heading,
    distance: forward - reversing,
    steer:
      lock *
      (ease(reversing, straight - 0.7, straight + 0.7) -
        2 * ease(t, 21.9, 22.55) +
        ease(forward, 1.5, 2.6)),

    gate: ease(t, 12.7, 15.4) - ease(t, 21, 23.8),
    brake:
      ease(t, 12.4, 12.7) -
      ease(t, 14.3, 14.7) +
      ease(t, 20.6, 21.1) -
      ease(t, 22.5, 22.8),
  };
}

// A soft contact patch anchors the tyres even in the shadow of the house.
function contact() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.filter = "blur(7px)";
  ctx.fillRect(20, 27, 88, 202);
  const patch = new Mesh(
    new PlaneGeometry(2.85, 5.8),
    new MeshBasicMaterial({
      map: new CanvasTexture(c),
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  patch.userData.noAO = true;
  return patch;
}

function vehicle(v, car, leaves, axle) {
  const root = new Group();
  const panels = vehicleParts(car, v.styleName);
  const body = new Set(panels);
  const wheels = axle.tyres.map((tyre) => {
    const x = centre(tyre, "x"),
      y = centre(tyre, "y"),
      r = tyre.top / 2;
    // A tyre and its concentric rim, dish, spokes and hub are separate parts.
    const parts = panels.filter(
      (p) =>
        Math.abs(centre(p, "x") - x) < 150 &&
        Math.abs(centre(p, "y") - y) < 1 &&
        p.top <= tyre.top,
    );
    for (const part of parts) body.delete(part);
    const wheel = v.partsGroup(parts, 0, -x, -y, -r);
    wheel.position.set(x / 1000 - axle.x, y / 1000 - axle.rear, r / 1000);
    root.add(wheel);
    return { wheel, radius: r / 1000, front: wheel.position.y > 1 };
  });
  root.add(
    v.partsGroup(
      [...body, ...leaves.flatMap((s) => vehicleDoorParts(s, v.styleName))],
      0,
      -1000 * axle.x,
      -1000 * axle.rear,
      0,
    ),
  );

  const patch = contact();
  patch.position.set(0, centre(car, "y") / 1000 - axle.rear, 0.006);
  root.add(patch);
  v.scene.add(root);
  const move = (pose, t) => {
    root.visible = t >= 11 && t < 28;
    root.position.set(
      pose.x,
      pose.y,
      -0.014 * (1 - ease(pose.y, -axle.base, 0)),
    );
    root.rotation.z = -pose.heading;
    patch.position.z = 0.006 - root.position.z;
    for (const { wheel, radius, front } of wheels)
      wheel.rotation.set(
        -pose.distance / radius,
        0,
        front ? pose.steer : 0,
        "ZXY",
      );
    if (root.visible)
      v.materials.get("brake").emissiveIntensity = 0.25 + 5 * pose.brake;
    if (root.visible)
      v.materials.get("lens").emissiveIntensity = 2 * ease(t, 12.4, 13);
  };

  return {
    move,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => o.geometry?.dispose());
      patch.material.map.dispose();
      patch.material.dispose();
    },
  };
}

// The gallery sites have a straight driveway to a paired gate on the
// southern road. Leave other orientations and custom sites parked.
export function driveway(plan, model) {
  const gate = plan.plot?.gates.find(
    (g) =>
      g.width >= 3300 && g.start.y === 0 && g.end.y === 0 && g.inward.y === 1,
  );
  if (
    !gate ||
    !plan.plot.edges.some((e) => e.index === gate.edge && e.beyond === "ROAD")
  )
    return;
  const car = model.solids.find(
    (s) =>
      s.material === "car" &&
      !s.open &&
      s.parts &&
      Math.abs(centre(s, "x") - (gate.start.x + gate.end.x) / 2) < 50,
  );
  if (!car) return;
  const axle = axles(car);
  if (axle.tyres.length !== 4 || axle.base < 2 || axle.rear < 4) return;
  return { car, axle, gate };
}
export function departure(v) {
  const run = driveway(v.plan, v.model);
  if (!run) return;
  const { car, axle, gate } = run;
  const doors = v.doors.filter((d) => d.solid.id.startsWith(car.id + ":door:"));
  const gates = v.doors.filter((d) =>
    d.solid.id.startsWith("gate@" + gate.location.line + ":leaf:"),
  );
  if (gates.length !== 2) return;
  const leaves = doors.map((d) => d.solid);
  let style = v.styleName;
  let vehicleModel = vehicle(v, car, leaves, axle);
  return {
    camera: {
      position: new Vector3(axle.x + 9, -16, 7),
      target: new Vector3(axle.x, 0, 1),
      fov: 50,
    },
    show(minutes) {
      if (v.styleName !== style) {
        vehicleModel.dispose();
        vehicleModel = vehicle(v, car, leaves, axle);
        style = v.styleName;
      }
      const t = minutes - 434,
        pose = driveAt(t, axle);
      this.onRoad = t >= 11 && t < 28;
      const parked = t < 11 || minutes > 1110;
      for (const b of v.buckets)
        if (b.vehicle === car.id) b.mesh.visible = parked;
      for (const door of doors) door.leaf.visible = parked;
      if (!parked && v.beams) v.beams.visible = false;
      for (const gate of gates) {
        gate.target = this.onRoad ? pose.gate : 0;
        gate.openness = gate.target;
        v.poseDoor(gate);
      }
      vehicleModel.move(pose, t);
    },
    dispose() {
      vehicleModel.dispose();
      for (const door of doors) door.leaf.visible = true;
      v.departure = null;
      v.aimDoors(false, true);
    },
  };
}

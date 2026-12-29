// Adapted from @plandl/3d 0.15.3, MIT, Copyright (c) 2026 Dmitry Degtyarev. See LICENSE.
import {
  CanvasTexture,
  CircleGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Raycaster,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { hash, prism, shaped } from "../node_modules/@plandl/3d/dist/mesh.js";
import {
  DOOR_SWING,
  DoorStates,
  doorGroup,
  doorKey,
  opensForWalkers,
  swing,
  swingEase,
} from "../node_modules/@plandl/3d/dist/doors.js";
import { northInView } from "../node_modules/@plandl/3d/dist/sun.js";

import { OVAL_MIRROR_SEGMENTS } from "../node_modules/@plandl/3d/dist/furniture.js";

import { deviceWantsOcclusion } from "../node_modules/@plandl/3d/dist/shading.js";
import {
  EYE_HEIGHT,
  STEP_UP,
  WalkWorld,
} from "../node_modules/@plandl/3d/dist/walk.js";
import { arc, walkEntry, walkingEntrances } from "./course.js";
import { vehicleDoorParts } from "./vehicles.js";
import { roomDoorParts } from "./door-panels.js";
import { wardrobeParts } from "./wardrobe.js";
import { overviewShot } from "./framing.js";
import { flyoverAt } from "../node_modules/@plandl/3d/dist/flyover.js";
import {
  HANDOVER,
  handover,
  walkFlight,
} from "../node_modules/@plandl/3d/dist/flight.js";
import { fireSurface } from "./inhabited/effects.js";
import { SEE_THROUGH } from "./catalog.js";
import { edgeAt, scenery } from "./edge-options.js";
/** How far past an upright face clicked while walking to look for the tread it is the riser of, mm: half a going. */
const STEP_PROBE = 130;
// Fireplace colour, intensity in candela and reach in metres.
const FIRE = { colour: "#ff8539", candela: 0.9, reach: 4.2 };
/** How strong a headlight's light on the floor ahead is at night, at its brightest by the nose. */
const BEAM_STRENGTH = 0.6;
/** A car's lamps at night: its headlights' cool white and its tail lights' red, and how brightly each glows. */
const CAR_LAMPS = {
  lens: { colour: "#eef4ff", glow: 2.4 },
  brake: { colour: "#ff2a12", glow: 1.8 },
};
/** The field of view from outside and while walking, degrees; and how long the camera takes between views, ms. */
const VIEW_FOV = 40;
const WALK_FOV = 70;
export const VIEW_FLIGHT = 1450;
const WALK_FLIGHT = 2200;
const MIRROR_LIMIT = { desktop: 2, phone: 1 };
const MIRROR_RESOLUTION = { desktop: 0.75, phone: 0.5 };
/** How far away a mirror still reflects, and how far above or below the eyes it may hang, m. */
const MIRROR_RANGE = 9;
const MIRROR_LEVEL = 1.2;
/** The glass's tint: a mirror gives back about 90% of the light, a little green as silvered float glass is. */
const MIRROR_TINT = new Color(0.88, 0.91, 0.9);
/** The Reflector's shader with its reflection only tinted: the stock one's overlay blend washes out light colours. */
const MIRROR_SHADER = {
  name: "MirrorShader",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj(tDiffuse, vUv);
      gl_FragColor = vec4(base.rgb * color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};
/** True while a mirror draws its reflection: a mirror seen in another keeps the reflection it last drew. */
let reflecting = false;
export function glowTexture() {
  if (typeof document === "undefined") return undefined;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return undefined;
  // The canvas's bottom row is v = 0: the wall.
  g.translate(size / 2, size);
  g.scale(1, 1.6);
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.55);
  gradient.addColorStop(0, "rgba(255,255,255,0.9)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gradient;
  g.fillRect(-size / 2, -size, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
/** Whether the reader's system asks for reduced motion: the camera then moves at once instead of gliding or turning. */
function reducedMotion() {
  return (
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
/** Walking to a clicked spot: how fast the walker turns to face it (radians a second), and the distance over which it slows to a stop (mm). */
const WALK_TURN_RATE = 4;
const WALK_EASE = 600;
/** How fast a walker at rest glides out of something its eyes are in (WalkWorld.settle), mm a second. */
const SETTLE_SPEED = 900;
export class Interaction {
  lamps = [];
  spills = [];
  switches = new Map();
  /** The Christmas lights and the front door's garland, shown in their season (festive.ts). */
  festive;
  /** Cars' headlights on the floor ahead of them, at night. */
  beams;
  beamMaterial;
  glowMaterial;
  // Set by the device, not by the Shading choice: changing the number of lights recompiles every material's shader.
  mirrorLimit = deviceWantsOcclusion()
    ? MIRROR_LIMIT.desktop
    : MIRROR_LIMIT.phone;
  mirrorResolution = deviceWantsOcclusion()
    ? MIRROR_RESOLUTION.desktop
    : MIRROR_RESOLUTION.phone;
  reflections = [];
  /** The doors that open and shut, which the reader left open or shut, and the frame that moves them while they swing. */
  doors = [];
  doorStates = new DoorStates();
  swinging = 0;
  /** A grip is never drawn: it only catches clicks. */
  gripMaterial = new MeshBasicMaterial({ visible: false });
  /** The fireplaces’ fires, lit and put out by a click. */
  fires = [];
  /** Where a press began, to tell a click from a drag; and the pointer to look under for a door on the next frame. */
  press;
  hover;
  hoverFrame = 0;
  model;
  options = {};
  frame = 0;
  resize;
  walking;
  /** The camera's move from one view to another, while it lasts: its next frame, and where it has the camera when. */
  flight;
  course;
  raycaster = new Raycaster();
  /** How walking meets walls and furniture: free through all but the house's envelope, or solid (setWalking). */
  walkingMode = "free";
  /** Whether the plain wheel zooms the model, as it does where there is no page to scroll; else only with Ctrl or ⌘. */
  wheelZooms = false;
  /** The view the camera was last put in by itself, from the top or from outside, and where that has it. */
  rest;
  /** The frame of the camera's slow turn round the house, from Outside until the reader takes hold (spin). */
  spinning = 0;
  /** Called when walk mode starts or stops, so the host can show it. */
  onWalkChange;
  bindControls() {
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener("change", () => this.render());
    // A press, the wheel or a key stops the camera spinning round the house, before the controls take it.
    for (const type of ["pointerdown", "wheel", "keydown"]) {
      this.canvas.addEventListener(type, () => this.stopSpin(), {
        capture: true,
        passive: true,
      });
    }
    // In a page the plain wheel scrolls it, and with Ctrl or ⌘, or a trackpad's pinch, which comes as that, it zooms the
    // model; where the model fills the screen the plain wheel zooms (wheelZooms). Asked before the controls hear of it.
    this.canvas.addEventListener(
      "wheel",
      (event) => {
        this.controls.enableZoom =
          this.wheelZooms || event.ctrlKey || event.metaKey;
      },
      { capture: true, passive: true },
    );
    // Two fingers zoom by the same switch, so it goes back on.
    this.canvas.addEventListener(
      "wheel",
      () => (this.controls.enableZoom = true),
      { passive: true },
    );
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(this.canvas);
    this.canvas.tabIndex = 0;
    this.canvas.addEventListener("pointerdown", (event) =>
      this.walkPointerDown(event),
    );
    this.canvas.addEventListener("pointermove", (event) =>
      this.walkPointerMove(event),
    );
    this.canvas.addEventListener("pointerup", (event) =>
      this.walkPointerUp(event),
    );
    // From outside, a click without a drag on a door's handle shuts or opens it; the orbit controls take the drags.
    this.canvas.addEventListener("pointerdown", (event) => {
      if (!this.walking) this.press = { x: event.clientX, y: event.clientY };
    });
    this.canvas.addEventListener("pointerup", (event) => {
      const press = this.press;
      this.press = undefined;
      if (
        this.walking ||
        !press ||
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 4
      )
        return;
      if (this.useDetail(event)) return;
      const lamp = this.pickLamp(event);
      if (lamp) return this.toggleLamp(lamp);
      const door = this.pickDoor(event);
      if (door) this.toggleDoor(door);
      else {
        const fire = this.pickFire(event);
        if (fire) return this.toggleFire(fire);
        if (event.button === 0) {
          const edge = this.pickSurroundings(event, true);
          if (edge) this.editEdge(edge.index, event);
        }
      }
    });
    this.canvas.addEventListener("pointermove", (event) =>
      this.hoverDoor(event),
    );
    this.canvas.addEventListener("pointerleave", () => {
      this.hover = undefined;
      this.canvas.title = "";
      this.canvas.style.cursor = "";
    });
    this.canvas.addEventListener("keydown", (event) =>
      this.walkKey(event, true),
    );
    this.canvas.addEventListener("keyup", (event) =>
      this.walkKey(event, false),
    );
    this.canvas.addEventListener("blur", () => this.walking?.keys.clear());
  }
  /** Whether walk mode is on. */
  get isWalking() {
    return this.walking !== undefined;
  }
  /** Whether the model has a fireplace to light with a click. */
  get hasFires() {
    return this.fires.length > 0;
  }
  /** On a site, the house walked into or to last (its PLAN line's NAME); else undefined. */
  get walkingHouse() {
    return this.walking?.plan;
  }
  /** Whether the walker stands out of doors: on the ground, a lawn, a walkway or a terrace (WalkWorld.outdoors). */
  get isOutdoors() {
    const walking = this.walking;
    return (
      walking !== undefined &&
      walking.world.outdoors(
        walking.walker.x,
        walking.walker.y,
        walking.walker.z,
      )
    );
  }
  /**
   * Walks from the entrance on first entry, or to the 2D point selected by the user. Once inside, every
   * storey and the roof are shown, and doors stand open. On a site, `plan` names the placed plan to walk into (its PLAN
   * line's NAME), on its ground floor when it has no such storey; without it, while walking, you stay in the house you
   * are in, and otherwise go into the biggest room among the houses. While walking, the camera flies to the new
   * walker (flyWalk). `at` puts the walker at a point of that storey instead (plan millimetres), facing `heading`
   * (radians anticlockwise from the drawing's +X), where WalkWorld.standAt finds a floor with the doors open, as they
   * are once walking (on a site's open ground too, given its outline as `ground`); elsewhere it starts as without it.
   * False when there is no floor to stand on.
   */
  startWalk(storey = this.model?.groundStorey ?? 0, plan, at) {
    if (!this.model) return false;
    if (!this.walking && !at) {
      const world = new WalkWorld({
        ...this.model,
        entrances: walkingEntrances(this.model),
      });
      const approach = walkEntry(this.model, world);
      if (approach) {
        const { spot, entry } = approach;
        return this.walkTo(this.walkWorld(this.model), spot, spot.house, entry);
      }
    }
    const ground = this.model.groundStorey ?? 0;
    const world = this.walkWorld(this.model);
    const current = this.walking;
    const house =
      plan ??
      (current
        ? (world.planAt(current.walker.x, current.walker.y) ?? current.plan)
        : undefined);
    const floor = at
      ? new WalkWorld(this.model).standAt(at.x, at.y, storey, at.ground)
      : undefined;
    const walker =
      (at && floor !== undefined
        ? { x: at.x, y: at.y, z: floor, heading: at.heading, pitch: 0 }
        : undefined) ??
      (house !== undefined
        ? (world.start(storey, house) ?? world.start(ground, house))
        : undefined) ??
      world.start(storey) ??
      world.start(ground);
    return walker ? this.walkTo(world, walker, house) : false;
  }
  /**
   * Walks in from outside: on the ground a few metres in front of the house's way in, facing it (WalkWorld.entrance).
   * On a site, `plan` names the house (its PLAN line's NAME); without it, the site's gate, or the most fitting way into
   * any house. While walking, the camera flies there, as startWalk's does. False when there is nowhere outside to stand.
   */
  walkOutside(plan) {
    if (!this.model) return false;
    const world = this.walkWorld(this.model);
    // The way in is found with every door open, as they are once walking.
    const spot = new WalkWorld({
      ...this.model,
      entrances: walkingEntrances(this.model),
    }).entrance(plan);
    if (!spot) return false;
    const { house, ...walker } = spot;
    return this.walkTo(world, walker, plan ?? house);
  }
  /** Puts the walker down in `world` (in placed plan `house`, on a site), flying there from the view or the walk now. */
  walkTo(world, walker, house, entry) {
    if (!this.model) return false;
    const current = this.walking;
    if (current) cancelAnimationFrame(current.loop);
    // Chosen while still flying in from outside, the model stays as it was until the camera lands.
    const arriving = !current || current.arriving === true;
    this.walking = {
      world,
      walker,
      keys: new Set(),
      last: 0,
      loop: 0,
      arriving,
      switching: !arriving,
      ...(house !== undefined ? { plan: house } : {}),
    };
    this.controls.enabled = false;
    this.canvas.focus({ preventScroll: true });
    const walking = this.walking;
    const land = () => {
      if (this.walking !== walking) return;
      walking.arriving = false;
      walking.switching = false;
      this.set(this.options);
      this.place();
      if (entry && !reducedMotion()) {
        walking.target = entry;
        this.walkLoop();
      }
    };
    if (current) {
      // Already inside: fly to the other storey, up and over the roofs to another house, or straight there with
      // reduced motion. From the house walked in or flown to so far.
      // Between indoors and out, over the roofs too, rather than through a wall.
      const from =
        world.planAt(current.walker.x, current.walker.y) ?? current.plan;
      const over =
        from !== house ||
        world.outdoors(current.walker.x, current.walker.y, current.walker.z) !==
          world.outdoors(walker.x, walker.y, walker.z);
      if (reducedMotion()) {
        this.cancelFlight();
        this.camera.fov = WALK_FOV;
        this.camera.updateProjectionMatrix();
        land();
      } else
        this.flyWalk(
          walker,
          over ? { top: this.model.bounds.max.z / 1000 } : undefined,
          land,
        );
      return true;
    }
    // From outside: fly down to the walker's eyes with the model as it was, then put the roof on and open the doors.
    const eye = this.eye(walker);
    this.fly(
      { position: eye.position, target: eye.target, fov: WALK_FOV },
      // The tour already tracked down to this exact eye position.
      this.touring ? 0 : WALK_FLIGHT,
      land,
    );
    this.onWalkChange?.(true);
    return true;
  }
  /** Leaves walk mode and flies back out: to the first view, or to the view from the top; then runs `done`. */
  stopWalk(to = "home", done) {
    if (!this.walking) return;
    cancelAnimationFrame(this.walking.loop);
    this.walking = undefined;
    this.set(this.options);
    this.fly(this.restAt(to), WALK_FLIGHT, done);
    this.onWalkChange?.(false);
  }
  /** Where the camera is and what it looks at from the walker's eyes. */
  eye(walker) {
    const { x, y, z, heading, pitch } = walker;
    const position = new Vector3(x / 1000, y / 1000, (z + EYE_HEIGHT) / 1000);
    const target = position
      .clone()
      .add(
        new Vector3(
          Math.cos(heading) * Math.cos(pitch),
          Math.sin(heading) * Math.cos(pitch),
          Math.sin(pitch),
        ),
      );
    return { position, target };
  }
  /** Puts the camera at the walker's eyes, unless it is still flying there. */
  place() {
    const walking = this.walking;
    if (!walking || landing(walking)) return;
    const { position, target } = this.eye(walking.walker);
    this.camera.position.copy(position);
    this.camera.lookAt(target);
    this.render();
  }
  /**
   * Moves the camera smoothly to a view: its position, the point it looks at and its field of view, eased in and out
   * over `duration` ms; at once for a reader who asks for reduced motion. `done` runs when it is there.
   * The camera turns from its own orientation to the end one along the shortest rotation. Aiming it at a point moving
   * between the two would leave its roll undefined when it looks almost straight down: the top view would spin round
   * in the last moments of the flight from the way the walker faced to the top of the drawing up.
   */
  fly(to, duration, done) {
    const from = this.cameraPose();
    const turned = new Quaternion().setFromRotationMatrix(
      new Matrix4().lookAt(to.position, to.target, this.camera.up),
    );
    const instant = duration <= 0 || reducedMotion();
    const start = performance.now();
    const { min, max } = this.model.bounds;
    const focus = new Vector3(
      (min.x + max.x) / 2000,
      (min.y + max.y) / 2000,
      0,
    );
    const path = arc(from.position, to.position, focus, max.z / 1000);
    const a = poseOf(from),
      b = poseOf({ ...to, quaternion: turned });
    const yaw = Math.atan2(
      Math.sin(b.heading - a.heading),
      Math.cos(b.heading - a.heading),
    );
    const course = (now) => {
      if (instant || now >= start + duration)
        return { ...to, quaternion: turned };
      const t = Math.max(0, (now - start) / duration);
      const f = t * t * (3 - 2 * t);
      const position = path(f);
      const levelPitch = a.pitch + (b.pitch - a.pitch) * f;
      const aimPitch = Math.atan2(
        1.5 - position.z,
        Math.hypot(position.x - focus.x, position.y - focus.y),
      );
      const pose = cameraAt(
        {
          ...position,
          heading: a.heading + yaw * f,
          pitch:
            levelPitch + (aimPitch - levelPitch) * Math.sin(Math.PI * f) ** 2,
        },
        this.camera.up,
      );
      return { ...pose, fov: from.fov + (to.fov - from.fov) * f };
    };
    this.follow(course, instant ? start : start + duration, () => {
      if (!this.walking) {
        this.controls.target.copy(to.target);
        this.controls.enabled = true;
        this.controls.update();
      }
      done?.();
    });
  }
  /**
   * Flies the camera, while walking, to a walker on another storey or in another house (`over` the roofs to it, with
   * the top of the highest, metres): along walkFlight's path, which turns the camera from where it looks to where the
   * walker will. Chosen again while it flies, the new flight takes over from the old one over HANDOVER ms, so the camera
   * neither jumps nor stops dead. `done` runs when it is at the walker's eyes.
   */
  flyWalk(walker, over, done) {
    const start = performance.now();
    const previous = this.flight !== undefined ? this.course : undefined;
    const from = previous?.(start) ?? this.cameraPose();
    const eye = this.eye(walker);
    const flight = walkFlight(
      poseOf(from),
      {
        x: eye.position.x,
        y: eye.position.y,
        z: eye.position.z,
        heading: walker.heading,
        pitch: walker.pitch,
      },
      over,
    );
    const fresh = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / flight.duration));
      const pose = flight.at(t);
      const eased = t * t * (3 - 2 * t);
      return {
        ...cameraAt(pose, this.camera.up),
        fov: from.fov + (WALK_FOV - from.fov) * eased,
      };
    };
    const course = previous
      ? (now) => {
          if (now >= start + HANDOVER) return fresh(now);
          const old = previous(now);
          const next = fresh(now);
          const share = handover((now - start) / HANDOVER);
          return {
            position: old.position.lerp(next.position, share),
            quaternion: old.quaternion.slerp(next.quaternion, share),
            fov: old.fov + (next.fov - old.fov) * share,
          };
        }
      : fresh;
    this.follow(
      course,
      start + Math.max(flight.duration, previous ? HANDOVER : 0),
      done,
    );
  }
  /** Where the camera is now, as a pose a flight can start from. */
  cameraPose() {
    return {
      position: this.camera.position.clone(),
      quaternion: this.camera.quaternion.clone(),
      fov: this.camera.fov,
    };
  }
  /** Moves the camera along `course` every frame until `end` (performance.now() ms), then runs `done`. */
  follow(course, end, done) {
    this.cancelFlight();
    this.stopSpin();
    this.controls.enabled = false;
    this.course = course;
    const step = (now) => {
      const pose = course(Math.min(now, end));
      this.camera.position.copy(pose.position);
      this.camera.quaternion.copy(pose.quaternion);
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
      if (now < end) {
        this.flight = requestAnimationFrame(step);
        this.render();
        return;
      }
      this.flight = undefined;
      this.course = undefined;
      this.render();
      done();
    };
    const now = performance.now();
    if (now >= end) step(now);
    else this.flight = requestAnimationFrame(step);
  }
  cancelFlight() {
    if (this.flight === undefined) return;
    cancelAnimationFrame(this.flight);
    this.flight = undefined;
    this.course = undefined;
    if (!this.walking) this.controls.enabled = true;
  }
  walkPointerDown(event) {
    // Flying to the walker's eyes, the view is not turned.
    if (!this.walking || landing(this.walking)) return;
    this.walking.drag = { x: event.clientX, y: event.clientY, moved: false };
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.focus({ preventScroll: true });
  }
  walkPointerMove(event) {
    const walking = this.walking;
    if (!walking?.drag) return;
    const dx = event.clientX - walking.drag.x;
    const dy = event.clientY - walking.drag.y;
    if (!walking.drag.moved && Math.hypot(dx, dy) < 4) return;
    walking.drag = { x: event.clientX, y: event.clientY, moved: true };
    // Drag the view: right turns left, as if pulling the scene round.
    walking.walker.heading += dx * 0.005;
    walking.walker.pitch = Math.max(
      -1.1,
      Math.min(1.1, walking.walker.pitch + dy * 0.004),
    );
    walking.target = undefined;
    this.place();
  }
  /** A click without a drag on a floor walks there. */
  walkPointerUp(event) {
    const walking = this.walking;
    if (!walking?.drag) return;
    const clicked = !walking.drag.moved;
    walking.drag = undefined;
    if (!clicked) return;
    if (this.useDetail(event)) return;
    const lamp = this.pickLamp(event);
    if (lamp) return this.toggleLamp(lamp);
    // A door's handle: shut the door, or open it again.
    const door = this.pickDoor(event);
    if (door) {
      this.toggleDoor(door);
      return;
    }
    const fire = this.pickFire(event);
    if (fire) {
      this.toggleFire(fire);
      return;
    }
    this.aim(event);
    const meshes = [...this.drawnMeshes(), this.ground];
    const hit = this.raycaster
      .intersectObjects(meshes, false)
      .find((candidate) => Number.isFinite(candidate.distance));
    if (!hit || !hit.face) return;
    const to =
      hit.face.normal.z >= 0.7
        ? hit.point
        : hit.face.normal.z <= -0.5
          ? undefined
          : this.stepBeyond(hit.point, meshes);
    if (!to) return;
    walking.target = { x: to.x * 1000, y: to.y * 1000 };
    walking.nudge = undefined;
    this.walkLoop();
  }
  /**
   * Where a click on an upright face takes the walker: a stair's riser or its side, or a kerb, to the tread or the top
   * just beyond it, if one lies there within a step's height above the point clicked; a wall, or a ceiling or the
   * underside of a stair, nowhere.
   */
  stepBeyond(point, meshes) {
    const ahead = new Vector3(
      this.raycaster.ray.direction.x,
      this.raycaster.ray.direction.y,
      0,
    );
    if (ahead.lengthSq() < 1e-9) return undefined;
    ahead.normalize().multiplyScalar(STEP_PROBE / 1000);
    const step = STEP_UP / 1000;
    const from = new Vector3(
      point.x + ahead.x,
      point.y + ahead.y,
      point.z + step,
    );
    // Only as far down as the point clicked: past a thin wall, the floor of the next room lies below it and is no tread.
    const down = new Raycaster(from, new Vector3(0, 0, -1), 0, step + 0.001);
    const tread = down
      .intersectObjects(meshes, false)
      .find((candidate) => Number.isFinite(candidate.distance));
    return tread?.face && tread.face.normal.z >= 0.7 ? tread.point : undefined;
  }
  /** Points the raycaster from the camera through the pointer. */
  aim(event) {
    const box = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
  }
  // Raycaster also hits invisible geometry. Exclude anything the diagram
  // left out of its last frame, including the parent of a door or lamp grip.
  pickHits(meshes) {
    const hidden = this.exploded?.hidden;
    if (hidden)
      meshes = meshes.filter((m) => !hidden.has(m) && !hidden.has(m.parent));
    return this.raycaster.intersectObjects(meshes, false);
  }
  /** The meshes drawn as they are: the merged buckets and the doors, not what is cut away or the other state of a door. */
  drawnMeshes() {
    const meshes = this.buckets.map((bucket) => bucket.mesh);
    for (const door of this.doors)
      meshes.push(...door.meshes.filter((mesh) => mesh.parent.visible));
    return meshes.filter(
      (mesh) => mesh.visible && mesh.material !== this.ghost,
    );
  }
  /**
   * The door under the pointer, unless something drawn stands in front of it: its leaf anywhere, or the box round its
   * handles, which is larger than they are so they are easy to hit (or a garage door's panel). The leaves and grips are
   * a few hundred meshes at most, so they are tried first; only over one is the whole model tried, and only as far as
   * it. See-through glass and guards are clicked through.
   */
  pickDoor(event) {
    if (!this.model || this.flight !== undefined || this.walking?.arriving)
      return undefined;
    const grips = new Map();
    for (const door of this.doors) {
      if (!door.shown) continue;
      if (door.leaf.visible)
        for (const child of door.leaf.children) grips.set(child, door);
      // A garage door that is up is taken hold of where it lies under the head.
      if (door.raised?.visible)
        for (const child of door.raised.children) grips.set(child, door);
    }
    if (grips.size === 0) return undefined;
    this.aim(event);
    const hit = this.pickHits([...grips.keys()])[0];
    if (!hit) return undefined;
    const blockers = this.drawnMeshes().filter(
      (mesh) => !SEE_THROUGH.has(this.materialOf(mesh)) && !grips.has(mesh),
    );
    this.raycaster.far = hit.distance;
    // Only a real hit stands in front: a part drawn with a broken corner gives no distance, and must not block the click.
    const nearer = this.pickHits([...blockers, this.ground]).find((hit) =>
      Number.isFinite(hit.distance),
    );
    this.raycaster.far = Infinity;
    return nearer ? undefined : grips.get(hit.object);
  }
  /** The fireplace under the pointer, unless something drawn stands in front of it: anywhere in the box round it. */
  pickFire(event) {
    if (!this.model || this.flight !== undefined || this.walking?.arriving)
      return undefined;
    const grips = new Map(
      this.fires.filter((fire) => fire.shown).map((fire) => [fire.grip, fire]),
    );
    if (grips.size === 0) return undefined;
    this.aim(event);
    const hit = this.pickHits([...grips.keys()])[0];
    if (!hit) return undefined;
    const blockers = this.drawnMeshes().filter(
      (mesh) => !SEE_THROUGH.has(this.materialOf(mesh)),
    );
    this.raycaster.far = hit.distance;
    // Only a real hit stands in front: a part drawn with a broken corner gives no distance, and must not block the click.
    const nearer = this.pickHits([...blockers, this.ground]).find((hit) =>
      Number.isFinite(hit.distance),
    );
    this.raycaster.far = Infinity;
    return nearer ? undefined : grips.get(hit.object);
  }
  /** Lights a fire, or puts it out. */
  toggleFire(fire) {
    fire.lit = !fire.lit;
    this.showFires();
    this.render();
  }
  /** Keep the light and the visible fire together when changing floors. */
  showFires() {
    for (const fire of this.fires) {
      const on = fire.lit && fire.shown;
      fire.flames.visible = on;
      fire.light.visible = on;
      fire.light.intensity = on ? FIRE.candela : 0;
    }
  }
  /** Keep the switch state when the plan is redrawn. */
  buildFires(model) {
    const lit = new Map(this.fires.map((fire) => [fire.solid.id, fire.lit]));
    this.dropFires();
    model.solids.forEach((solid) => {
      if (!solid.fire?.flames.length) return;
      const { flames: parts, light: at } = solid.fire;
      const flames = fireSurface(solid);
      flames.visible = false;
      this.scene.add(flames);
      const light = new PointLight(FIRE.colour, 0, FIRE.reach, 1.6);
      light.position.set(at.x / 1000, at.y / 1000, at.z / 1000);
      light.visible = false;
      this.scene.add(light);
      // The box round all its parts, a little larger, so a click anywhere on it lights it.
      const all = [...(solid.parts ?? []), ...parts];
      const px = all.flatMap((part) => part.footprint.map((point) => point.x));
      const py = all.flatMap((part) => part.footprint.map((point) => point.y));
      const grow = 20;
      const box = [
        { x: Math.min(...px) - grow, y: Math.min(...py) - grow },
        { x: Math.max(...px) + grow, y: Math.min(...py) - grow },
        { x: Math.max(...px) + grow, y: Math.max(...py) + grow },
        { x: Math.min(...px) - grow, y: Math.max(...py) + grow },
      ];
      const sink = { positions: [], normals: [] };
      prism(
        box,
        Math.min(...all.map((part) => part.bottom)) - grow,
        Math.max(...all.map((part) => part.top)) + grow,
        { caps: sink, sides: sink },
      );
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        "position",
        new BufferAttribute(new Float32Array(sink.positions), 3),
      );
      geometry.computeBoundingSphere();
      const grip = new Mesh(geometry, this.gripMaterial);
      grip.visible = false;
      this.scene.add(grip);
      this.fires.push({
        solid,
        flames,
        light,
        grip,
        lit: lit.get(solid.id) ?? false,
        power: FIRE.candela,
        shown: true,
      });
    });
  }
  /** Takes the fires away, their meshes and lights. */
  dropFires() {
    for (const fire of this.fires) {
      this.scene.remove(fire.flames, fire.light, fire.grip);
      fire.flames.traverse((mesh) => {
        mesh.geometry.dispose();
        mesh.material.dispose();
      });
      fire.grip.geometry.dispose();
      fire.light.dispose();
    }
    this.fires = [];
  }
  /** The material a mesh is drawn in, whether it is drawn now or cut away. */
  materialOf(mesh) {
    return mesh.userData.material;
  }
  pickSurroundings(event, precise = false) {
    const plot = this.plan?.plot;
    if (
      !this.editEdge ||
      !plot ||
      this.walking ||
      this.flight ||
      this.assembly ||
      this.exploded ||
      this.inMiniature
    )
      return;
    this.aim(event);
    const ray = this.raycaster.ray;
    if (!precise) {
      // Hover uses a cheap projection. Raycast the detailed scenery only on tap.
      if (ray.direction.z >= -0.001) return;
      return edgeAt(
        plot,
        ray.at(-ray.origin.z / ray.direction.z, new Vector3()),
      );
    }
    const objects = [...this.drawnMeshes(), this.ground];
    this.context?.traverseVisible((o) => {
      if (o.isMesh) objects.push(o);
    });
    const hit = this.pickHits(objects)[0];
    if (!hit) return;
    for (let node = hit.object; node; node = node.parent)
      if (node.userData.edge)
        return plot.edges.find((e) => e.index === node.userData.edge);
    return edgeAt(plot, hit.point);
  }
  /** Shows a pointer over a door, looking on the next frame so a fast move costs one look a frame. */
  hoverDoor(event) {
    if (event.pointerType === "touch") return;
    // Dragging the model or the view: no door to point at.
    if (event.buttons !== 0) {
      this.canvas.style.cursor = "";
      return;
    }
    this.hover = { x: event.clientX, y: event.clientY };
    if (this.hoverFrame) return;
    this.hoverFrame = requestAnimationFrame(() => {
      this.hoverFrame = 0;
      if (!this.hover) return;
      const at = { clientX: this.hover.x, clientY: this.hover.y };
      const detail = this.pickDetail(at);
      const object =
        detail || this.pickLamp(at) || this.pickDoor(at) || this.pickFire(at);
      const edge = !object && this.pickSurroundings(at);
      this.canvas.title =
        detail?.label ??
        (edge
          ? "Change surroundings · " + (scenery[edge.beyond] ?? "Empty")
          : "");
      this.canvas.style.cursor = object || edge ? "pointer" : "";
    });
  }
  /**
   * Shuts a door, or opens it again, swinging it there, with the doors it goes with (doorGroup): a car's four together,
   * a wardrobe's leaves together.
   * Walking, a door is not shut on someone standing in its way: its leaf would close round them.
   */
  toggleDoor(door) {
    const open = door.target < 1;
    const walking = this.walking;
    const group = doorGroup(door.solid);
    const together = this.doors.filter(
      (other) => doorGroup(other.solid) === group,
    );
    if (
      !open &&
      walking &&
      together.some((other) =>
        walking.world.inTheWay(
          other.solid,
          walking.walker.x,
          walking.walker.y,
          walking.walker.z,
        ),
      )
    )
      return;
    for (const other of together) {
      this.doorStates.set(other.key, open);
      other.target = open ? 1 : 0;
      walking?.world.shut(other.solid, !open);
    }
    this.swingDoors();
  }
  /** A walking world with the doors shut that stand shut now, walked as the reader chose. */
  walkWorld(model) {
    const shut = new Set(
      this.doors.filter((door) => door.target < 1).map((door) => door.solid),
    );
    const world = new WalkWorld(model, (solid) => shut.has(solid));
    world.walking = this.walkingMode;
    return world;
  }
  /**
   * Walking free, through furniture, inner walls and shut doors, with only the house's outer walls, windows, railings
   * and a plot's fence in the way; or solid, stopped by them all and sliding along them. While walking it applies at
   * once, and a walker left inside something glides out of it (WalkWorld.settle).
   */
  setWalking(walking) {
    if (walking === this.walkingMode) return;
    this.walkingMode = walking;
    if (!this.walking) return;
    this.walking.world.walking = walking;
    // At rest, a walker now inside something glides out of it; one flying in is put down clear of everything.
    if (!landing(this.walking)) this.walkLoop();
  }
  /** How walking meets walls and furniture now. */
  get walkingThrough() {
    return this.walkingMode;
  }
  /**
   * Sets where each door is heading: as the reader left it, else a house's open while walking and shut from outside,
   * and a car's shut. `instant` puts it there at once (a new model); otherwise it swings there.
   */
  aimDoors(walking, instant) {
    for (const door of this.doors) {
      door.target =
        (this.touring && walking && opensForWalkers(door.solid)) ||
        this.doorStates.isOpen(door.key, walking && opensForWalkers(door.solid))
          ? 1
          : 0;
      this.walking?.world.shut(door.solid, door.target < 1);
      if (instant) {
        door.openness = door.target;
        this.poseDoor(door);
      }
    }
    if (!instant) this.swingDoors();
  }
  /** Turns a door's leaf about its hinge as far as it is open, slides it along its wall, or rolls a garage door up into its head. */
  poseDoor(door) {
    const turned = swingEase(door.openness);
    const hinge = door.solid.hinge;
    if (hinge) {
      door.leaf.rotation.z = hinge.angle * turned;
      return;
    }
    const slide = door.solid.slide;
    if (slide) {
      door.leaf.position.set(
        (slide.x * turned) / 1000,
        (slide.y * turned) / 1000,
        0,
      );
      return;
    }
    door.leaf.scale.z = Math.max(0.02, 1 - turned);
    door.leaf.visible = door.openness < 1;
    if (door.raised) door.raised.visible = door.openness >= 1;
  }
  /** Moves every door that is not where it is heading, a frame at a time, drawing each frame. */
  swingDoors() {
    if (this.swinging) return;
    let last = performance.now();
    const tick = (now) => {
      this.swinging = 0;
      const ms = Math.min(100, now - last);
      last = now;
      const duration = reducedMotion() ? 0 : DOOR_SWING;
      let moving = false;
      for (const door of this.doors) {
        if (door.openness === door.target) continue;
        door.openness = swing(door.openness, door.target, ms, duration);
        this.poseDoor(door);
        if (door.openness !== door.target) moving = true;
      }
      this.render();
      if (moving) this.swinging = requestAnimationFrame(tick);
    };
    this.swinging = requestAnimationFrame(tick);
  }
  /** Parts drawn into a group, one mesh a material, moved by (dx, dy, dz) mm: to the group's origin at a hinge or a head. */
  partsGroup(parts, index, dx, dy, dz) {
    const sinks = new Map();
    parts.forEach((part, partIndex) => {
      let sink = sinks.get(part.material);
      if (!sink)
        sinks.set(part.material, (sink = { positions: [], normals: [] }));
      const footprint = part.footprint.map((point) => ({
        x: point.x + dx,
        y: point.y + dy,
      }));
      shaped(
        footprint,
        part.bottom + dz,
        part.top + dz,
        part.form,
        sink,
        Math.floor(hash(index, partIndex) * 1e5),
      );
    });
    const group = new Group();
    for (const [material, sink] of sinks)
      group.add(this.meshOf(material, sink));
    return group;
  }
  // Only replace the visible panels. Retain the original pivot group, click
  // target and swing state, even if a style changes halfway through a swing.
  leafParts(solid) {
    if (solid.wardrobe) return wardrobeParts(solid, this.styleName);
    if (solid.material === "car")
      return vehicleDoorParts(solid, this.styleName);
    return roomDoorParts(solid, this.styleName, this.model.entrances);
  }
  restyleDoors() {
    for (const door of this.doors) {
      const { solid, leaf } = door;
      if (!solid.hinge && !solid.slide) continue;
      const parts = this.leafParts(solid);
      if (parts === solid.parts && !solid.wardrobe && solid.material !== "car")
        continue;
      const { x, y } = solid.hinge?.pivot ?? { x: 0, y: 0 };
      const next = this.partsGroup(parts, 0, -x, -y, 0);
      for (const mesh of door.meshes) {
        leaf.remove(mesh);
        mesh.geometry.dispose();
      }
      door.meshes = [...next.children];
      leaf.add(...door.meshes);
    }
  }
  /** Draws each door that opens and shuts on its own, standing as it stood (or as the reader left it). */
  buildDoors(model) {
    for (const door of this.doors) {
      this.scene.remove(door.leaf);
      if (door.raised) this.scene.remove(door.raised);
      for (const mesh of [...door.meshes, door.grip]) mesh.geometry.dispose();
    }
    this.doors = [];
    model.solids.forEach((solid, index) => {
      if (!solid.open || !solid.parts || !solid.grip) return;
      // A hinged leaf is drawn about its hinge, which the group stands on and turns about; a sliding leaf where it
      // stands shut, for the group to move; a garage door's panel hangs
      // from its head, which the group shrinks it up into.
      const origin = solid.hinge
        ? { x: solid.hinge.pivot.x, y: solid.hinge.pivot.y, z: 0 }
        : { x: 0, y: 0, z: solid.slide ? 0 : solid.top };
      const leaf = this.partsGroup(
        this.leafParts(solid),
        index,
        -origin.x,
        -origin.y,
        -origin.z,
      );
      leaf.position.set(origin.x / 1000, origin.y / 1000, origin.z / 1000);
      const sink = { positions: [], normals: [] };
      const grip = solid.grip.footprint.map((point) => ({
        x: point.x - origin.x,
        y: point.y - origin.y,
      }));
      prism(grip, solid.grip.bottom - origin.z, solid.grip.top - origin.z, {
        caps: sink,
        sides: sink,
      });
      const gripGeometry = new BufferGeometry();
      gripGeometry.setAttribute(
        "position",
        new BufferAttribute(new Float32Array(sink.positions), 3),
      );
      gripGeometry.computeBoundingSphere();
      const gripMesh = new Mesh(gripGeometry, this.gripMaterial);
      gripMesh.visible = false;
      const meshes = [...leaf.children];
      leaf.add(gripMesh);
      this.scene.add(leaf);
      const raised =
        solid.hinge || solid.slide
          ? undefined
          : this.partsGroup(solid.open, index, 0, 0, 0);
      if (raised) this.scene.add(raised);
      this.doors.push({
        solid,
        key: doorKey(solid),
        leaf,
        ...(raised ? { raised } : {}),
        grip: gripMesh,
        meshes: [...meshes, ...(raised?.children ?? [])],
        openness: 0,
        target: 0,
        shown: true,
      });
    });
  }
  walkKey(event, down) {
    const walking = this.walking;
    if (!walking || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape") {
      if (down) this.stopWalk();
      event.preventDefault();
      return;
    }
    const key = {
      ArrowUp: "forward",
      w: "forward",
      W: "forward",
      ArrowDown: "back",
      s: "back",
      S: "back",
      ArrowLeft: "left",
      ArrowRight: "right",
      a: "strafe-left",
      A: "strafe-left",
      d: "strafe-right",
      D: "strafe-right",
      Shift: "run",
    }[event.key];
    if (!key) return;
    event.preventDefault();
    // Flying to the walker's eyes, the walker waits for the camera: keys pressed meanwhile are let go.
    if (landing(walking)) {
      walking.keys.clear();
      return;
    }
    if (down) walking.keys.add(key);
    else walking.keys.delete(key);
    if (down && key !== "run") walking.target = walking.nudge = undefined;
    this.walkLoop();
  }
  /** Moves the walker every frame while a key is held or it walks to a clicked spot. */
  walkLoop() {
    const walking = this.walking;
    if (!walking || walking.loop) return;
    walking.last = performance.now();
    const tick = (now) => {
      if (this.walking !== walking) return;
      walking.loop = 0;
      const seconds = Math.min(0.1, (now - walking.last) / 1000);
      walking.last = now;
      const { keys } = walking;
      let walker = walking.walker;
      const speed = (keys.has("run") ? 3000 : 1400) * seconds;
      const turn = 1.8 * seconds;
      if (keys.has("left"))
        walker = { ...walker, heading: walker.heading + turn };
      if (keys.has("right"))
        walker = { ...walker, heading: walker.heading - turn };
      const nudged = walking.nudge !== undefined;
      let forward = (keys.has("forward") ? 1 : 0) - (keys.has("back") ? 1 : 0);
      let side =
        (keys.has("strafe-left") ? 1 : 0) - (keys.has("strafe-right") ? 1 : 0);
      if (walking.target) {
        const dx = walking.target.x - walker.x;
        const dy = walking.target.y - walker.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 50) {
          walking.target = undefined;
        } else {
          // Turn towards the spot at a steady rate rather than snapping round in one frame, and walk only as fast as
          // the walker faces it: it turns on the spot first when the spot is to the side or behind. It slows down
          // over the last WALK_EASE so it does not stop dead. With reduced motion it faces the spot at once.
          const towards = Math.atan2(dy, dx);
          const off = Math.atan2(
            Math.sin(towards - walker.heading),
            Math.cos(towards - walker.heading),
          );
          const turning = reducedMotion()
            ? off
            : Math.sign(off) *
              Math.min(Math.abs(off), WALK_TURN_RATE * seconds);
          const facing = Math.max(0, Math.cos(off - turning));
          const step = Math.min(
            distance,
            speed * facing * Math.max(0.3, Math.min(1, distance / WALK_EASE)),
          );
          walker = { ...walker, heading: walker.heading + turning };
          if (step > 0) {
            const moved = walking.world.move(
              walker,
              (dx / distance) * step,
              (dy / distance) * step,
            );
            // Stuck against something: give up rather than push at it.
            if (Math.hypot(moved.x - walker.x, moved.y - walker.y) < step * 0.2)
              walking.target = undefined;
            walker = { ...moved, heading: walker.heading };
          }
          forward = side = 0;
        }
      }
      if (forward || side) {
        const length = Math.hypot(forward, side);
        const cos = Math.cos(walker.heading);
        const sin = Math.sin(walker.heading);
        const dx = ((forward * cos - side * sin) / length) * speed;
        const dy = ((forward * sin + side * cos) / length) * speed;
        walker = walking.world.move(walker, dx, dy);
      } else if (walking.nudge && !walking.target) {
        // Out of whatever the eyes stopped in, straight to the clear spot settle() found, facing the same way.
        const dx = walking.nudge.x - walker.x;
        const dy = walking.nudge.y - walker.y;
        const distance = Math.hypot(dx, dy);
        const step = reducedMotion()
          ? distance
          : Math.min(distance, SETTLE_SPEED * seconds);
        const moved =
          step > 0
            ? walking.world.move(
                walker,
                (dx / distance) * step,
                (dy / distance) * step,
              )
            : walker;
        if (
          step >= distance ||
          Math.hypot(moved.x - walker.x, moved.y - walker.y) < step * 0.2
        )
          walking.nudge = undefined;
        walker = { ...moved, heading: walker.heading };
      }
      walking.walker = walker;
      this.place();
      let busy =
        walking.target !== undefined ||
        walking.nudge !== undefined ||
        [...keys].some((key) => key !== "run");
      if (!busy && !nudged) {
        // At rest: if the eyes are in a wall or a tall cupboard, glide to the nearest spot where they are not. Once,
        // after a walk: a glide that ends short is not tried again until the walker moves.
        const settled = walking.world.settle(walker);
        if (settled.x !== walker.x || settled.y !== walker.y) {
          walking.nudge = { x: settled.x, y: settled.y };
          busy = true;
        }
      }
      if (busy) walking.loop = requestAnimationFrame(tick);
    };
    walking.loop = requestAnimationFrame(tick);
  }
  pickDetail(event) {
    if (
      !this.life ||
      this.flight ||
      this.walking?.arriving ||
      this.assembly ||
      this.exploded
    )
      return;
    this.aim(event);
    const prop = this.life.pick(this.raycaster),
      fixture = this.furnitureMotion?.pick();
    const hit =
      fixture && (!prop || fixture.distance < prop.distance) ? fixture : prop;
    if (!hit) return;
    const blockers = this.drawnMeshes().filter(
      (m) => !SEE_THROUGH.has(this.materialOf(m)),
    );
    const far = this.raycaster.far;
    try {
      this.raycaster.far = hit.distance - 0.0005;
      if (!this.pickHits(blockers).some((h) => Number.isFinite(h.distance)))
        return hit;
    } finally {
      this.raycaster.far = far;
    }
  }
  useDetail(event) {
    const hit = this.pickDetail(event);
    if (!hit) return false;
    hit.click(this.motion.matches);
    if (hit.furniture) this.movingFurniture = true;
    this.render();
    return true;
  }
  pickLamp(event) {
    if (
      !this.model ||
      this.flight !== undefined ||
      this.walking?.arriving ||
      this.assembly
    )
      return;
    const lamps = this.lamps.filter((l) => l.group.visible);
    this.aim(event);
    const hit = this.pickHits(lamps.map((l) => l.grip))[0];
    if (!hit) return;
    const blockers = this.drawnMeshes().filter(
      (m) => !SEE_THROUGH.has(this.materialOf(m)),
    );
    this.raycaster.far = hit.distance;
    const blocked = this.pickHits(blockers).some((h) =>
      Number.isFinite(h.distance),
    );
    this.raycaster.far = Infinity;
    if (!blocked) return lamps.find((l) => l.grip === hit.object);
  }
  toggleLamp(l) {
    this.switches.set(l.key, l.level < 0.5);
    this.set(this.options);
  }
  /**
   * A reflection in front of each mirror's glass, hidden until walking brings the mirror near (aimMirrors). Its plane
   * faces into the room, 1mm proud of the glass.
   */
  buildMirrors(model) {
    this.dropMirrors();
    const size = this.mirrorSize();
    this.reflections = model.mirrors.map((glass) => {
      const width =
        Math.hypot(glass.end.x - glass.start.x, glass.end.y - glass.start.y) /
        1000;
      const height = (glass.top - glass.bottom) / 1000;
      const pane = glass.oval
        ? new CircleGeometry(0.5, OVAL_MIRROR_SEGMENTS).scale(width, height, 1)
        : new PlaneGeometry(width, height);
      const mesh = new Reflector(pane, {
        textureWidth: size.x,
        textureHeight: size.y,
        color: MIRROR_TINT,
        shader: MIRROR_SHADER,
        multisample: 0,
      });
      const normal = new Vector3(glass.normal.x, glass.normal.y, 0);
      const centre = new Vector3(
        (glass.start.x + glass.end.x) / 2000,
        (glass.start.y + glass.end.y) / 2000,
        (glass.bottom + glass.top) / 2000,
      ).addScaledVector(normal, 0.001);
      mesh.position.copy(centre);
      mesh.up.set(0, 0, 1);
      mesh.lookAt(centre.clone().add(normal));
      mesh.userData.reflection = true;
      mesh.visible = false;
      const render = mesh.onBeforeRender;
      mesh.onBeforeRender = (...args) => {
        if (reflecting) return;
        reflecting = true;
        try {
          render.apply(mesh, args);
        } finally {
          reflecting = false;
        }
      };
      this.scene.add(mesh);
      return { glass, mesh, centre, normal };
    });
  }
  dropMirrors() {
    for (const { mesh } of this.reflections) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.reflections = [];
  }
  /** The resolution a reflection is drawn at: a share of the canvas's. */
  mirrorSize() {
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    return new Vector2(
      Math.max(64, Math.round(size.x * this.mirrorResolution)),
      Math.max(64, Math.round(size.y * this.mirrorResolution)),
    );
  }
  /**
   * Walking, shows the reflection of the nearest mirrors in view that face the walker, on their level, up to the
   * limit; hides every other one, and all of them from outside, where the glass shows the studio light instead.
   */
  aimMirrors() {
    if (this.reflections.length === 0) return;
    const walking = this.walking !== undefined && !landing(this.walking);
    const eye = this.camera.position;
    let chosen = [];
    if (walking) {
      this.camera.updateMatrixWorld();
      const frustum = new Frustum().setFromProjectionMatrix(
        new Matrix4().multiplyMatrices(
          this.camera.projectionMatrix,
          this.camera.matrixWorldInverse,
        ),
      );
      chosen = this.reflections
        .filter((reflection) => {
          const { glass, centre, normal } = reflection;
          const facing = eye.clone().sub(centre).dot(normal) > 0.05;
          const level =
            eye.z > glass.bottom / 1000 - MIRROR_LEVEL &&
            eye.z < glass.top / 1000 + MIRROR_LEVEL;
          if (!reflection.mesh.geometry.boundingSphere)
            reflection.mesh.geometry.computeBoundingSphere();
          const sphere = reflection.mesh.geometry.boundingSphere
            .clone()
            .applyMatrix4(reflection.mesh.matrixWorld);
          return (
            facing &&
            level &&
            eye.distanceTo(centre) < MIRROR_RANGE &&
            frustum.intersectsSphere(sphere)
          );
        })
        .sort((a, b) => eye.distanceTo(a.centre) - eye.distanceTo(b.centre))
        .slice(0, this.mirrorLimit);
    }
    for (const reflection of this.reflections)
      reflection.mesh.visible = chosen.includes(reflection);
  }
  /**
   * Patches of light on the ground, as one mesh, hidden until night: each patch's first edge is where the light comes
   * from (v = 0), and it fades towards the opposite edge.
   */
  patches(patches, material) {
    if (patches.length === 0) return undefined;
    const positions = [];
    const uvs = [];
    for (const patch of patches) {
      const [a, b, c, d] = patch.footprint;
      const z = patch.z / 1000 + 0.004;
      const corner = (point, u, v) => {
        positions.push(point.x / 1000, point.y / 1000, z);
        uvs.push(u, v);
      };
      corner(a, 0, 0);
      corner(b, 1, 0);
      corner(c, 1, 1);
      corner(a, 0, 0);
      corner(c, 1, 1);
      corner(d, 0, 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(positions), 3),
    );
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 1;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }
  carLights(on) {
    for (const [name, lamp] of Object.entries(CAR_LAMPS))
      this.materials.get(name).emissiveIntensity = on * lamp.glow;
    if (this.beams) {
      this.beams.visible = on > 0.01;
      this.beamMaterial.opacity = on * BEAM_STRENGTH;
    }
  }
  /**
   * Puts the camera back, smoothly: looking at the whole plan from the front left, above it. With `spin`, once there it
   * goes on slowly round the house until the reader presses on the model, turns the wheel or a key, or the camera is
   * sent anywhere else; not for a reader who asks for reduced motion.
   */
  resetView(spin = false) {
    if (!this.model) return;
    const turn = () => {
      if (spin) this.spin();
    };
    if (this.walking) this.stopWalk("home", turn);
    else this.fly(this.restAt("home"), VIEW_FLIGHT, turn);
  }
  /** Whether the camera is turning round the house by itself (resetView's spin). */
  get isSpinning() {
    return this.spinning !== 0;
  }
  /**
   * Flies the camera round what it looks at, from where it is, every frame until stopSpin: once round in
   * FLYOVER.orbit s, low behind the house and nearer beside it (flyover.ts).
   */
  spin() {
    this.stopSpin();
    if (!this.model || this.walking || reducedMotion()) return;
    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    const distance = offset.length();
    if (!(distance > 0)) return;
    const from = {
      distance,
      elevation: Math.asin(Math.min(1, offset.z / distance)),
      azimuth: Math.atan2(offset.y, offset.x),
    };
    const start = performance.now();
    const step = (now) => {
      this.spinning = requestAnimationFrame(step);
      const at = flyoverAt(from, (now - start) / 1000);
      const level = at.distance * Math.cos(at.elevation);
      this.camera.position.set(
        target.x + level * Math.cos(at.azimuth),
        target.y + level * Math.sin(at.azimuth),
        target.z + at.distance * Math.sin(at.elevation),
      );
      this.camera.lookAt(target);
      this.render();
    };
    this.spinning = requestAnimationFrame(step);
  }
  /** Stops the camera turning round the house, where it is. */
  stopSpin() {
    if (this.spinning === 0) return;
    cancelAnimationFrame(this.spinning);
    this.spinning = 0;
    // The controls take over from where the flyover left the camera.
    this.controls.update();
  }
  /** Looks straight down on the plan, top of the drawing up, moving there smoothly, or at once when `instant`. */
  topView(instant = false) {
    if (!this.model) return;
    if (this.walking) this.stopWalk("top");
    else this.fly(this.restAt("top"), instant ? 0 : VIEW_FLIGHT);
  }
  /** The camera for a view, noted as where it rests until the reader moves it (atRest). */
  restAt(view) {
    // A custom starting angle needs the same rotation handling as Top and
    // Home. Refit it only while the reader has left the camera untouched.
    const camera =
      typeof view === "function"
        ? view()
        : view === "top"
          ? this.topCamera()
          : this.homeCamera();
    this.rest = {
      view,
      aspect: this.camera.aspect,
      position: camera.position.clone(),
      target: camera.target.clone(),
    };
    return camera;
  }
  /** Whether the camera stands where topView or resetView put it, or is on its way: the reader has not moved it since. */
  get atRest() {
    if (this.flight !== undefined) return true;
    const rest = this.rest;
    if (!rest || this.walking) return false;
    const slack = Math.max(0.01, rest.position.distanceTo(rest.target) * 0.002);
    return (
      this.camera.position.distanceTo(rest.position) < slack &&
      this.controls.target.distanceTo(rest.target) < slack
    );
  }
  /** Moves the camera towards what it looks at (`factor` over 1) or away from it; not while walking. */
  zoomBy(factor) {
    if (!this.model || this.walking || !(factor > 0)) return;
    this.cancelFlight();
    this.stopSpin();
    const { min, max } = this.model.bounds;
    const size =
      Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 1000 +
      (this.exploded?.height ?? 0);
    const away = this.camera.position.clone().sub(this.controls.target);
    away.setLength(Math.min(size * 12, Math.max(1, away.length() / factor)));
    this.camera.position.copy(this.controls.target).add(away);
    this.controls.update();
    this.render();
  }
  /**
   * How the model is seen now: the camera, or the walker while walking, and the doors the reader opened or shut. Read
   * while the camera flies somewhere, it is where the camera is on its way.
   */
  get modelView() {
    // Only doors this model has: a door's key is its place, which turning or editing the plan can leave behind.
    const doors = Object.fromEntries(
      Object.entries(this.doorStates.chosen()).filter(([key]) =>
        this.doors.some((door) => door.key === key),
      ),
    );
    const view = Object.keys(doors).length > 0 ? { doors } : {};
    const walking = this.walking;
    if (walking && !walking.arriving) {
      const { walker } = walking;
      const level =
        this.model?.storeys.findIndex(
          (storey, index, all) =>
            walker.z < (all[index + 1]?.elevation ?? Infinity) - 1,
        ) ?? 0;
      return {
        ...view,
        walk: {
          storey: Math.max(0, level),
          x: Math.round(walker.x),
          y: Math.round(walker.y),
          heading: degrees(walker.heading),
          pitch: degrees(walker.pitch),
        },
      };
    }
    const target = walking
      ? this.camera.position
          .clone()
          .add(this.camera.getWorldDirection(new Vector3()))
      : this.controls.target;
    return {
      ...view,
      camera: {
        position: millimetres(this.camera.position),
        target: millimetres(target),
        fov: this.camera.fov,
      },
    };
  }
  /**
   * Shows the model as `view` says, at once: from its camera, or walking where its walker stands (on the floor there,
   * or where walking starts on that storey when the spot is not free), with its doors opened or shut (keys as doorKey
   * makes them: storey, x and y of the door's middle). Without a camera or a walker the camera, or the walk, stays as
   * it is. A door key the model does not have is passed over.
   */
  setModelView(view) {
    if (!this.model) return;
    if (view.camera || view.walk) this.stopSpin();
    if (view.doors) {
      this.doorStates.clear();
      for (const [key, open] of Object.entries(view.doors))
        if (this.doors.some((door) => door.key === key))
          this.doorStates.set(key, open);
    }
    if (!view.camera && !view.walk) {
      this.aimDoors(this.walking !== undefined && !this.walking.arriving, true);
      this.render();
      return;
    }
    if (view.walk) {
      const world = this.walkWorld(this.model);
      const level =
        this.model.storeys[view.walk.storey]?.elevation ??
        this.model.storeys[this.model.groundStorey ?? 0]?.elevation ??
        0;
      const floor = world.floorAt(view.walk.x, view.walk.y, level);
      // On that storey's floor, or outside on the ground round the ground storey, in the yard.
      const outside =
        view.walk.storey === (this.model.groundStorey ?? 0) &&
        floor === this.model.ground &&
        world.inYard(view.walk.x, view.walk.y);
      const free =
        (Math.abs(floor - level) <= 1 || outside) &&
        world.clear(view.walk.x, view.walk.y, floor);
      const start = free
        ? { x: view.walk.x, y: view.walk.y, z: floor }
        : (world.start(view.walk.storey) ?? world.start());
      if (start) {
        const was = this.walking !== undefined;
        if (this.walking) cancelAnimationFrame(this.walking.loop);
        this.cancelFlight();
        const walker = {
          x: start.x,
          y: start.y,
          z: start.z,
          heading: radians(view.walk.heading),
          pitch: radians(view.walk.pitch),
        };
        this.walking = {
          world,
          walker,
          keys: new Set(),
          last: 0,
          loop: 0,
          arriving: false,
        };
        this.controls.enabled = false;
        this.camera.fov = WALK_FOV;
        this.camera.updateProjectionMatrix();
        this.set(this.options);
        this.aimDoors(true, true);
        this.place();
        if (!was) this.onWalkChange?.(true);
        return;
      }
    }
    if (this.walking) {
      cancelAnimationFrame(this.walking.loop);
      this.walking = undefined;
      this.controls.enabled = true;
      this.set(this.options);
      this.onWalkChange?.(false);
    }
    this.aimDoors(false, true);
    if (view.camera) {
      const { position, target, fov } = view.camera;
      this.fly(
        {
          position: new Vector3(
            position.x / 1000,
            position.y / 1000,
            position.z / 1000,
          ),
          target: new Vector3(
            target.x / 1000,
            target.y / 1000,
            target.z / 1000,
          ),
          fov,
        },
        0,
      );
    } else this.render();
  }
  /** The first view: the whole plan from the front left, above it. */
  homeCamera() {
    if (this.options?.roof && this.plan) return overviewShot(this, "outside");
    const { min, max } = this.model.bounds;
    const centre = new Vector3(
      (min.x + max.x) / 2000,
      (min.y + max.y) / 2000,
      (min.z + max.z) / 4000,
    );
    const radius =
      Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2000;
    // Further off in a view narrower than it is tall, as on a phone, so that the plan's sides stay in it.
    const distance =
      ((radius / Math.sin((VIEW_FOV * Math.PI) / 360)) * 1.05) /
      Math.min(1, this.camera.aspect);
    return {
      position: centre
        .clone()
        .addScaledVector(new Vector3(-0.45, -1, 1.05).normalize(), distance),
      target: centre,
      fov: VIEW_FOV,
    };
  }
  /** Straight down on the plan, the top of the drawing up. */
  topCamera() {
    const { min, max } = this.model.bounds;
    const centre = new Vector3(
      (min.x + max.x) / 2000,
      (min.y + max.y) / 2000,
      0,
    );
    const radius =
      Math.max(max.x - min.x, (max.y - min.y) * this.camera.aspect) / 2000;
    const distance =
      (radius / Math.tan((VIEW_FOV * Math.PI) / 360) / this.camera.aspect) *
        1.1 +
      max.z / 1000;
    return {
      position: new Vector3(centre.x, centre.y - 0.001, distance),
      target: centre,
      fov: VIEW_FOV,
    };
  }
  fit() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
    const mirror = this.mirrorSize();
    for (const { mesh } of this.reflections)
      mesh.getRenderTarget().setSize(mirror.x, mirror.y);
    // A camera the reader has not moved fits the plan to the new shape, as on going full screen.
    const refit =
      this.model &&
      !this.walking &&
      this.flight === undefined &&
      this.atRest &&
      this.rest.aspect !== width / height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (refit) this.fly(this.restAt(this.rest.view), 0);
    this.render();
  }
  /** Called after each frame is drawn, for overlays that follow the camera (the compass). */
  northOnScreen(north) {
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    return northInView(north, right);
  }
}
/** A point of the scene (metres) in plan millimetres, rounded to the millimetre. */
function millimetres(point) {
  return {
    x: Math.round(point.x * 1000),
    y: Math.round(point.y * 1000),
    z: Math.round(point.z * 1000),
  };
}
function degrees(value) {
  return Math.round(((value * 180) / Math.PI) * 10) / 10;
}
function radians(value) {
  return (value * Math.PI) / 180;
}
/** Whether the camera is still flying to the walker's eyes, in from outside or to another storey or house. */
function landing(walking) {
  return walking.arriving === true || walking.switching === true;
}
/** A camera pose as walkFlight takes it: where it is, and the heading and pitch it looks along (it never rolls). */
function poseOf(camera) {
  const look = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  return {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    heading: Math.atan2(look.y, look.x),
    pitch: Math.asin(Math.max(-1, Math.min(1, look.z))),
  };
}
/** The camera's place and orientation for a pose of walkFlight's, its up `up`. */
function cameraAt(pose, up) {
  const position = new Vector3(pose.x, pose.y, pose.z);
  const target = position
    .clone()
    .add(
      new Vector3(
        Math.cos(pose.heading) * Math.cos(pose.pitch),
        Math.sin(pose.heading) * Math.cos(pose.pitch),
        Math.sin(pose.pitch),
      ),
    );
  return {
    position,
    quaternion: new Quaternion().setFromRotationMatrix(
      new Matrix4().lookAt(position, target, up),
    ),
  };
}

import { moveWalker } from "./tour-state.js";
import { mainHouse, pivot, turnWalker } from "./orientation.js";

// Keep a single PlanDL stage, including its drawing, options, sun clock and
// controls. Build the second renderer only when it is requested. Both receive
// the same compiled scene, before Astra decorates its own copy.
export class Comparison {
  constructor(host, Renderer, prepared) {
    this.host = host;
    this.renderers = new Map();
    this.active = this.create(Renderer, prepared);
  }

  create(Renderer, prepared) {
    const layer = prepared?.layer ?? document.createElement("div");
    layer.className = "renderer-layer";
    const view = prepared?.view ?? new Renderer(layer);
    view.onRender = () => {
      if (view === this.active) this.onRender?.();
    };
    view.onWalkChange = (walking) => {
      if (view === this.active) this.onWalkChange?.(walking);
    };
    this.renderers.set(Renderer, { layer, view, scene: prepared?.scene });
    this.host.append(layer);
    // A newly built view, like the prepared one, was detached until now.
    // Size it before the first outside or demo camera samples its aspect.
    view.fit();
    return view;
  }

  show(scene, options) {
    const previous = this.scene;
    this.scene = scene;
    const slot = this.renderers.get(this.active.constructor);
    if (slot.scene === scene) return this.active.set(options);
    const view = this.active,
      walk = view.walking;
    // Both viewers rebuild their walk world in show(). Move the walker to
    // the new coordinates first, so neither starts a fresh entrance flight.
    const switchingPlot =
      walk &&
      previous &&
      !!previous.resolvedPlan?.plot !== !!scene.resolvedPlan?.plot;
    if (walk && previous && (this.turning || switchingPlot)) {
      let moved;
      if (this.turning) {
        const house = mainHouse(previous.resolvedPlan);
        const p = walk.walker;
        const inside = !house || walk.world.planAt(p.x, p.y) === house.name;
        moved = {
          walker: inside
            ? turnWalker(p, pivot(previous), pivot(scene), this.turning)
            : p,
        };
      } else {
        moved = moveWalker(walk.walker, previous, scene, walk.world.walking);
      }
      if (moved) {
        view.cancelFlight();
        cancelAnimationFrame(walk.loop);
        walk.keys.clear();
        Object.assign(walk, moved, {
          arriving: false,
          switching: false,
          target: undefined,
          nudge: undefined,
          drag: undefined,
          loop: 0,
        });
      }
    }
    this.active.show(scene, options);
    if ((switchingPlot || this.turning) && view.walking) {
      view.place();
      view.canvas.focus({ preventScroll: true });
    }
    slot.scene = scene;
  }

  async switchTo(Renderer, animate) {
    const from = this.active;
    if (from.constructor === Renderer) return;
    from.stopSpin();
    from.cancelFlight();
    from.roofTransition?.dispose();
    const pose = from.modelView;
    const cached = this.renderers.get(Renderer);
    const to = cached?.view ?? this.create(Renderer);
    const slot = this.renderers.get(Renderer);
    const { layer } = slot;
    layer.style.opacity = "0";
    if (cached) this.host.append(layer);
    try {
      to.setShading(this.shading);
      to.setWalking(this.walkMode);
      to.wheelZooms = from.wheelZooms;
      if (slot.scene !== this.scene) {
        to.show(this.scene, from.options);
        slot.scene = this.scene;
      } else to.set(from.options);
      to.setModelView({ doors: {}, ...pose });
      // The shared camera state carries doors but omits the lit fires.
      if (to.fires?.length) {
        const lit = new Set(
          from.fires.filter((f) => f.lit).map((f) => f.solid.id),
        );
        for (const fire of to.fires) fire.lit = lit.has(fire.solid.id);
        to.showFires();
      }
      // A storey and XY alone cannot recover an intermediate stair tread.
      if (from.walking && to.walking) {
        to.walking.walker = { ...from.walking.walker };
        to.walking.plan = from.walking.plan;
        to.camera.fov = from.camera.fov;
        to.camera.updateProjectionMatrix();
        to.place();
      }
      if (!this.host.hidden) {
        // Size and paint before fading in the new canvas. Leaving the outgoing
        // frame underneath avoids a flash of the page during shader compilation.
        const frame = from.camera.view;
        to.camera.zoom = from.camera.zoom;
        if (frame?.enabled)
          to.camera.setViewOffset(
            frame.fullWidth,
            frame.fullHeight,
            frame.offsetX,
            frame.offsetY,
            frame.width,
            frame.height,
          );
        else if (to.camera.view?.enabled) to.camera.clearViewOffset();
        to.fit();
        await new Promise(requestAnimationFrame);
        if (animate)
          await layer.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 300,
            easing: "ease-in-out",
          }).finished;
      }
    } catch (error) {
      layer.remove();
      throw error;
    }
    layer.style.opacity = "";
    // The Basic fireplace owns a separate animation loop. Reapplying the
    // options when it is shown again starts it up if the fire is still lit.
    if (from.flickering) {
      cancelAnimationFrame(from.flickering);
      from.flickering = 0;
    }
    this.renderers.get(from.constructor).layer.remove();
    this.active = to;
    if (from.isWalking !== to.isWalking) this.onWalkChange?.(to.isWalking);
    this.onRender?.();
  }

  // The interface used by @plandl/viewer. Keep callbacks on this adapter so
  // an animation finishing on a parked canvas cannot change the toolbar.
  setShading(value) {
    this.shading = value;
    this.active.setShading(value);
  }
  setWalking(value) {
    this.walkMode = value;
    this.active.setWalking(value);
  }
  set wheelZooms(value) {
    this.active.wheelZooms = value;
  }
  get modelView() {
    return this.active.modelView;
  }
  get atRest() {
    return this.active.atRest;
  }
  get isWalking() {
    return this.active.isWalking;
  }
  get walkingHouse() {
    return this.active.walkingHouse;
  }
  get hasFires() {
    return this.active.hasFires;
  }
  get isOutdoors() {
    return this.active.isOutdoors;
  }
  set(options) {
    this.active.set(options);
  }
  setModelView(view) {
    this.active.setModelView(view);
  }
  northOnScreen(north) {
    return this.active.northOnScreen(north);
  }
  walkOutside(house) {
    return this.active.walkOutside(house);
  }
  startWalk(...args) {
    return this.active.startWalk(...args);
  }
  stopWalk(...args) {
    this.active.stopWalk(...args);
  }
  resetView(spin) {
    this.active.resetView(spin);
  }
  topView(instant) {
    this.active.topView(instant);
  }
  zoomBy(factor) {
    this.active.zoomBy(factor);
  }
  dispose() {
    for (const { view, layer } of this.renderers.values()) {
      view.dispose();
      layer.remove();
    }
    this.renderers.clear();
  }
}

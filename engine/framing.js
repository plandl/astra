import { flyoverBounds } from "./cinematic.js";

// Keep a full-bleed canvas and shift its optical centre into the free space.
// Offsets are in CSS pixels, just like the rectangles and pointer coordinates.
export function mobileFrame(canvas, toolbar, footer, overview) {
  const top = Math.max(canvas.top, toolbar.bottom);
  const bottom = footer.height
    ? Math.min(canvas.bottom, footer.top)
    : canvas.bottom;
  if (bottom <= top) return;
  const available = bottom - top;
  // Overview cameras already fit the shorter dimension. Only widen their
  // field of view if the controls leave even less room than that.
  const span = Math.min(canvas.width, canvas.height) / 1.1;
  return {
    offset: (top + bottom - canvas.top - canvas.bottom) / 2,
    scale: overview ? Math.min(1, available / span) : 1,
  };
}

export function shiftLens(camera, width, height, offset, scale = 1) {
  camera.zoom = scale;
  if (!offset && scale === 1) {
    if (camera.view?.enabled) camera.clearViewOffset();
  } else {
    camera.setViewOffset(width, height, 0, -offset, width, height);
  }
}

// The floor plan's storey offsets were measured from the screen centre.
// Register them to the shifted lens when assembling or folding back to 2D.
export function registerSheet(layout, camera) {
  const { view } = camera;
  if (!view?.enabled) return layout;
  const dy = (-view.offsetY * layout.span) / view.fullHeight;
  const positions = new Map();
  for (const [name, point] of layout.positions)
    positions.set(name, { x: point.x, y: point.y + dy });
  return { ...layout, positions, span: layout.span * camera.zoom };
}

// Animate panel changes only. A new renderer or a rotated phone should
// have the correct projection from its first frame.
export function mobileFraming() {
  let last, frame;
  return (view, { offset = 0, scale = 1 } = {}, animate) => {
    if (!view) {
      cancelAnimationFrame(frame);
      last = undefined;
      return;
    }
    const { camera, canvas } = view;
    const { clientWidth: width, clientHeight: height } = canvas;
    const sameSize =
      last?.view === view && last.width === width && last.height === height;
    if (sameSize && last.offset === offset && last.scale === scale) return;
    cancelAnimationFrame(frame);
    last = { view, width, height, offset, scale };
    if (!width || !height || (!offset && scale === 1 && !camera.view?.enabled))
      return;
    const from = camera.view?.enabled ? -camera.view.offsetY : 0;
    const startScale = camera.zoom;
    const start = performance.now();
    function draw(now) {
      const t = Math.max(0, Math.min(1, (now - start) / 200));
      const remaining = (1 - t) ** 3;
      shiftLens(
        camera,
        width,
        height,
        offset + (from - offset) * remaining,
        scale + (startScale - scale) * remaining,
      );
      view.render();
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    if (sameSize && animate) frame = requestAnimationFrame(draw);
    else draw(start + 200);
  };
}

export function overviewShot(viewer, look) {
  const top = look === "top";
  const site = !!viewer.plan.plot?.edges?.length;
  const { min, max } =
    site && !top ? flyoverBounds(viewer.model) : viewer.model.bounds;
  const target = viewer.controls.target
    .clone()
    .set(
      (min.x + max.x) / 2000,
      (min.y + max.y) / 2000,
      (min.z + max.z) / 2000,
    );
  const out = viewer.model.entrances[0]?.out ?? { x: 0, y: -1 };
  const direction = target
    .clone()
    .set(
      out.x - 0.62 * out.y,
      out.y + 0.62 * out.x,
      top ? 1.72 : site ? 0.68 : 0.32,
    )
    .normalize();
  const right = direction.clone().cross(viewer.camera.up).normalize(),
    up = right.clone().cross(direction);
  const tan = Math.tan((19 * Math.PI) / 180);
  // A prepared camera can still have the detached canvas's square aspect
  // until its first resize notification. Read the mounted dimensions.
  const { clientWidth, clientHeight } = viewer.canvas;
  const aspect = clientHeight
    ? clientWidth / clientHeight
    : viewer.camera.aspect;
  const margin = top ? 1.17 : site ? 1.24 : 1.1;
  let distance = 1;
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z]) {
        const d = target
          .clone()
          .set(x / 1000, y / 1000, z / 1000)
          .sub(target);
        distance = Math.max(
          distance,
          d.dot(direction) +
            (margin *
              Math.max(Math.abs(d.dot(up)), Math.abs(d.dot(right)) / aspect)) /
              tan,
        );
      }
  return {
    target,
    position: target.clone().addScaledVector(direction, distance),
    fov: 38,
  };
}

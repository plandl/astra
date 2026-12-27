function gateLeaf(s, g) {
  const { start, end, inward } = g;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const dx = (end.x - start.x) / length,
    dy = (end.y - start.y) / length;
  const angle = (Math.sign(dx * inward.y - dy * inward.x) * Math.PI) / 2;
  const at = (u, v) => ({
    x: start.x + u * dx + v * inward.x,
    y: start.y + u * dy + v * inward.y,
  });
  function bar(material, x1, x2, y1, y2, bottom, top) {
    return {
      material,
      footprint: [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)],
      bottom,
      top,
    };
  }
  const parts = [
    bar("door", 12, length - 12, -23, 23, s.bottom, s.top),
    bar("post", 12, length - 12, -31, 31, s.top - 62, s.top),
    bar("metal", length - 174, length - 65, -63, 63, 780, 832),
  ];
  const open = parts.map((p) => ({
    ...p,
    footprint: p.footprint.map((q) => ({
      x: start.x - Math.sign(angle) * (q.y - start.y),
      y: start.y + Math.sign(angle) * (q.x - start.x),
    })),
  }));
  return {
    ...s,
    footprint: parts[0].footprint,
    hinge: { pivot: start, angle },
    parts,
    open,
    grip: bar("metal", 0, length, -85, 85, s.bottom, s.top),
  };
}

// The PlanDL plot guide sets a 3 m minimum for vehicle access.
// The viewer groups :leaf: siblings for opening and obstruction checks.
export function gateLeaves(s, gate) {
  if (gate.width < 3000) return [gateLeaf(s, gate)];
  const { start, end, inward } = gate;
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  return [start, end].map((pivot, i) =>
    gateLeaf(
      { ...s, id: s.id + ":leaf:" + i },
      { start: pivot, end: middle, inward },
    ),
  );
}

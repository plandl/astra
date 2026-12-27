import catalog from "./houses/index.json" with { type: "json" };
export { catalog };
export function houseSource(site, plot) {
  if (plot) return JSON.stringify(site);
  return JSON.stringify({
    version: site.version,
    "plan:House": site["plan:House"],
  });
}

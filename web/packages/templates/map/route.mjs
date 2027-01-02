import ELK from "elkjs/lib/elk.bundled.js";
const elk = new ELK();
export async function route(children, links, narrow) {
  const result = await elk.layout({
    id: "root-map",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": narrow ? "DOWN" : "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.mergeEdges": "false",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "13",
      "elk.layered.spacing.nodeNodeBetweenLayers": "62",
      "elk.spacing.nodeNode": "32",
      "elk.spacing.edgeNode": "18",
    },
    children,
    edges: links.map(({ source, target }, i) => ({ id: "edge_" + i, sources: [source], targets: [target] })),
  });
  const centers = new Map(result.children.map((n) => [n.id, { x: n.x + n.width / 2, y: n.y + n.height / 2 }]));
  const paths = [];
  for (const e of result.edges) {
    const s = e.sections[0];
    paths[Number(e.id.slice(5))] = {
      source: e.sources[0],
      target: e.targets[0],
      line: [s.startPoint, ...(s.bendPoints || []), s.endPoint],
    };
  }
  return { centers, paths };
}
// Cytoscape defines bends by projection and signed distance from the port-to-port line.
export function segmentStyle({ source, target, line }, centers) {
  const a = line[0],
    b = line.at(-1),
    dx = b.x - a.x,
    dy = b.y - a.y,
    length = Math.hypot(dx, dy);
  const endpoint = (p, n) => p.x - n.x + "px " + (p.y - n.y) + "px";
  const bends = line.slice(1, -1);
  return {
    "source-endpoint": endpoint(a, centers.get(source)),
    "target-endpoint": endpoint(b, centers.get(target)),
    "edge-distances": "endpoints",
    "curve-style": "segments",
    "segment-weights": bends.length
      ? bends.map((p) => ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length))
      : [0.5],
    "segment-distances": bends.length ? bends.map((p) => ((p.y - a.y) * dx - (p.x - a.x) * dy) / length) : [0],
  };
}

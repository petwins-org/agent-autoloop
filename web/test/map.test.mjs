// A layout engine must never reverse or silently collapse mutual imports.
import test from "node:test";
import assert from "node:assert/strict";
import { project } from "../packages/templates/map/graph.mjs";
test("keep both directions and every source line, even when grouping", () => {
  const graph = {
    nodes: { host: [], worker: [], kernel: [], cli: [] },
    edges: [
      ["host", "worker", "a", 1],
      ["worker", "host", "b", 2],
      ["worker", "host", "b", 3],
      ["kernel", "worker", "c", 4],
    ],
  };
  const list = project(graph, "all");
  assert.equal(list.nodes.length, 4);
  assert.deepEqual(
    list.links.map((l) => [l.source, l.target, l.refs.length]),
    [
      ["host", "worker", 1],
      ["worker", "host", 2],
      ["kernel", "worker", 1],
    ],
  );
  assert.equal(project(graph, "near", "host").nodes.length, 2);
  assert.equal(project(graph, "overview").links.flatMap((l) => l.refs).length, 4);
});
test("a folded group keeps its internal references available for inspection", () => {
  const edges = [
    ["kernel", "protocol", "a", 2],
    ["protocol", "kernel", "b", 3],
  ];
  const { nodes } = project({ nodes: { kernel: [], protocol: [] }, edges }, "overview");
  assert.deepEqual(nodes[0].internal, edges);
});

test("orthogonal paths preserve reciprocal edges, including on a narrow canvas", async () => {
  const { route } = await import("../packages/templates/map/route.mjs");
  const nodes = ["a", "b", "c", "d"].map((id) => ({ id, width: 140, height: 60 }));
  const links = ["ab", "ba", "ac", "bd", "ad", "dc"].map(([source, target]) => ({ source, target }));
  for (const narrow of [true, false]) {
    const { paths } = await route(nodes, links, narrow);
    assert.equal(paths.length, links.length);
    for (const [i, points] of paths.entries()) {
      assert.equal(links[i].source, points.source);
      assert.equal(links[i].target, points.target);
      for (const [j, p] of points.line.entries())
        if (j) assert.ok(p.x === points.line[j - 1].x || p.y === points.line[j - 1].y);
    }
    assert.notDeepEqual(paths[0].line, paths[1].line.toReversed());
  }
});

// A recent snapshot can contain an old supervisor record or a stale peer.
test("a stale heartbeat cannot identify a current owner", async () => {
  const { observedFleet } = await import("../packages/templates/map/graph.mjs");
  const state = { at: 100000, owner: "mini", peers: [{ id: "mini", at: 99999 }] };
  assert.equal(observedFleet(state, 100001).owner, "mini");
  assert.equal(observedFleet(state, 145000).owner, null);
  assert.equal(observedFleet({ ...state, at: 145000 }, 145000).owner, null);
  assert.equal(observedFleet(state, 145000).peers[0].stale, true);
});

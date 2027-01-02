// The browser must never receive raw supervisor credentials or a peer configuration.
import assert from "node:assert/strict";
import test from "node:test";
import { publicState } from "../module-map.mjs";
test("only display safe runtime fields", () => {
  const data = publicState({
    node: "mini",
    owner: "book",
    at: 42,
    secret: "private",
    services: ["pool"],
    peers: { book: { at: 42, token: "private" }, mini: { at: 41 } },
  });
  assert.equal(data.peers.length, 2);
  assert.equal(data.owner, "book");
  assert.ok(!JSON.stringify(data).includes("private"));
});

// Production injects an IPC-only preload. A worker thread cannot run that preload.
test("scan under a host-only preload and keep internal package imports", async () => {
  const { execFileSync } = await import("node:child_process");
  const entry = new URL("../module-map.mjs", import.meta.url).href;
  const preload = "import {isMainThread} from 'node:worker_threads';if(!isMainThread)throw Error('no_ipc')";
  const result = execFileSync(
    process.execPath,
    [
      "--import",
      "data:text/javascript," + encodeURIComponent(preload),
      "--input-type=module",
      "-e",
      `
 import {moduleMap} from "${entry}"
 const {graph}=await moduleMap("")
 const cached=await moduleMap(graph.sha)
 console.log(JSON.stringify([graph.edges.some(([a,b])=>a==="plugins/github-pr-notify"&&b==="platforms/core"),graph.edges.some(([,b,,,file])=>b==="packages/a2ui"&&file==="packages/a2ui/design.mjs"),!!cached.graph]))
 `,
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  assert.deepEqual(JSON.parse(result), [true, true, false]);
});

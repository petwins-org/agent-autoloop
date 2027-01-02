import { inventory } from "./inventory.mjs";
import { Worker } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export function publicState({ at, node, owner, running, expected, failed, draining, services, peers }) {
  return {
    at,
    node,
    owner,
    running,
    expected,
    failed,
    draining,
    services,
    peers: Object.entries(peers).map(([id, { at, running, ready, cursor }]) => ({ id, at, running, ready, cursor })),
  };
}
// A release is immutable. Parse once off the request thread, including during concurrent first visits.
let pending;
function scan() {
  const worker = new Worker(new URL("./module-scan.mjs", import.meta.url), { execArgv: [] });
  return new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", () => reject(Error("scan_ended")));
  }).catch((error) => {
    pending = undefined;
    throw error;
  });
}
export async function moduleMap(known) {
  const graph = await (pending ??= scan());
  const state = await readFile(join(homedir(), ".local/share/autoloop-fleet/status.json"), "utf8")
    .then((s) => publicState(JSON.parse(s)))
    .catch(() => null);
  return {
    revision: graph.sha,
    graph: known === graph.sha ? undefined : graph,
    state,
    inventory: await inventory(state).catch(() => null),
  };
}

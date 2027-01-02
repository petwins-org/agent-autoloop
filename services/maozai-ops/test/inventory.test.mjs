// A newly configured channel must appear without editing the dashboard, and credentials must never cross the API.
import assert from "node:assert/strict";
import test from "node:test";
import { summarize } from "../inventory.mjs";
const app = {
  name: "com.demo.bot",
  entry: "services/demo/main.mjs",
  platform: "demo",
  route: "staff",
  model: "model-X",
  codexProgram: "/hidden",
  secret: "hidden",
};
const cfg = {
  at: 100,
  now: 102,
  apps: [app],
  running: [app.name],
  platforms: [{ id: "demo", label: "演示平台", capabilities: ["send"], token: "hidden" }],
  nodes: [{ id: "other", token: "hidden" }],
  pool: { idle: ["other"], waiting: 0 },
  rules: {
    agents: { newjob: { name: "任务", use: "demo", command: "hidden" } },
    rules: [{ name: "演示", when: { source: "origin" }, to: "newjob", prompt: "hidden" }],
  },
};
test("new platform, rule, model and executor appear from sources, never credentials", () => {
  const x = summarize(cfg);
  assert.equal(x.platforms[0].routes[0].model, "model-X");
  assert.equal(x.platforms[0].routes[0].running, true);
  assert.equal(x.executors[0].state, "idle");
  assert.equal(x.rules[0].agent, "任务");
  assert.ok(!JSON.stringify(x).includes("hidden"));
});
test("missing sources never masquerade as offline nodes or zero configured jobs", () => {
  const x = summarize({ ...cfg, now: 50000, rules: null, pool: null });
  assert.equal(x.platforms[0].routes[0].running, null);
  assert.equal(x.executors[0].state, "unknown");
  assert.equal(x.rules, null);
});

test("the same service process observes changed model settings and removes a deleted route", async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { execFileSync } = await import("node:child_process");
  const home = mkdtempSync(join(tmpdir(), "inventory-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".config", "autoloop-fleet");
  mkdirSync(dir, { recursive: true });
  const config = join(dir, "future.json"),
    agent = join(dir, "agent.json");
  writeFileSync(config, JSON.stringify({ services: [{ name: "demo.process", args: [agent] }] }));
  writeFileSync(agent, JSON.stringify({ model: "first", platform: "sandbox", access: { route: "alpha" } }));
  const result = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
 import {inventory} from "${new URL("../inventory.mjs", import.meta.url).href}"
 import {writeFileSync} from "node:fs"
 const read=async()=> (await inventory({node:"future",at:Date.now(),services:["demo.process"]})).platforms.find(x=>x.id==="sandbox")?.routes[0].model
 const values=[await read()]
 writeFileSync(process.argv[1],JSON.stringify({model:"second",platform:"sandbox",secret:"never-export"}))
 values.push(await read())
 writeFileSync(process.argv[2],JSON.stringify({services:[]}))
 values.push(await read())
 console.log(JSON.stringify(values))
 `,
      agent,
      config,
    ],
    {
      env: { ...process.env, HOME: home, USERPROFILE: home, AGENT_AUTOLOOP_HOME: home, AGENT_AUTOLOOP_RULES: "" },
      encoding: "utf8",
    },
  );
  assert.deepEqual(JSON.parse(result), ["first", "second", null]);
});

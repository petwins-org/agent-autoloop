import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, isAbsolute } from "node:path";
import { platformCatalog } from "../../platforms/core/policy.mjs";
import { roleCatalog } from "../../platforms/core/rbac.mjs";
import { integrations } from "../../platforms/core/integrations.mjs";
import { poolStatus } from "../feedback/ai/pool-protocol.mjs";
import { permissionLabel } from "../feedback/ai/manage-access.mjs";

const json = async (file) => {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
};
const identifier = (v) => (typeof v === "string" && /^[a-z0-9._-]{1,64}$/i.test(v) ? v : null);
const display = (v) =>
  typeof v === "string" && v.length < 90 && !/[A-Za-z0-9_-]{36,}|https?:|[\r\n]/.test(v) ? v : null;

export function summarize({ at, now, apps, running, platforms, nodes, pool, rules }) {
  const fresh = Number.isFinite(at) && now >= at && now - at < 45000 && Array.isArray(running);
  const services =
    apps?.map((a) => ({
      id: identifier(a.name),
      entry: a.entry,
      platform: identifier(a.platform),
      route: identifier(a.route),
      model: identifier(a.model),
      engine: a.codexProgram || a.codex ? "Codex" : null,
      running: fresh ? running.includes(a.name) : null,
      unreadable: !!a.unreadable,
    })) ?? null;
  const channels = new Map(
    platforms.map(({ id, label, capabilities }) => [id, { id, label, capabilities, routes: [] }]),
  );
  for (const s of services || []) {
    if (!s.platform) continue;
    if (!channels.has(s.platform))
      channels.set(s.platform, { id: s.platform, label: s.platform, capabilities: [], routes: [] });
    channels.get(s.platform).routes.push(s);
  }
  const agents = Object.entries(rules?.agents ?? {}).map(([id, a]) => ({
    id: identifier(id),
    name: display(a.name),
    plugin: identifier(a.use),
  }));
  const roles = roleCatalog().map((r) => ({ ...r, rights: r.rights.map(permissionLabel) }));
  return {
    sampled: now,
    services,
    platforms: [...channels.values()],
    roles,
    tools: Object.values(integrations).map(({ platform, name, right }) => ({
      platform,
      name,
      right: permissionLabel(right),
    })),
    executors:
      nodes?.map(({ id }) => ({
        id: identifier(id),
        state: ["busy", "idle", "offline"].find((s) => pool?.[s]?.includes(id)) ?? "unknown",
      })) ?? null,
    waiting: pool?.waiting ?? null,
    agents: rules?.agents ? agents : null,
    timezone: display(rules?.timezone),
    rules:
      rules?.rules?.map((r) => ({
        name: display(r.name),
        source: identifier(r.when?.source),
        cron: display(r.when?.cron),
        agent: display(rules.agents?.[r.to]?.name) ?? identifier(r.to),
      })) ?? null,
  };
}

export async function inventory(state) {
  const home = homedir(),
    dir = join(home, ".config/autoloop-fleet"),
    base = join(home, ".local/share/autoloop-fleet");
  const platforms = platformCatalog();
  const fleet = identifier(state?.node) ? await json(join(dir, state.node + ".json")) : null;
  const apps = [];
  for (const { name, args } of fleet?.services ?? []) {
    // Only configured private JSON arguments, never commands, credentials or browser-provided paths.
    const path = args.find(
      (v) =>
        typeof v === "string" &&
        v.endsWith(".json") &&
        isAbsolute(v) &&
        !relative(join(home, ".config"), v).startsWith(".."),
    );
    const config = path ? await json(path) : null;
    const entry = args.find((v) => /^@app\/[a-z0-9_./-]+\.(?:ts|mjs)$/i.test(v))?.slice(5);
    apps.push({
      name,
      entry,
      unreadable: !!path && !config,
      platform: config?.platform,
      route: config?.access?.route,
      model: config?.model,
      codexProgram: !!config?.codexProgram,
      codex: !!config?.codex,
    });
  }
  const poolConfig = await json(join(base, "pool.json"));
  const pool =
    poolConfig?.socket === join(dir, "pool.sock") ? await poolStatus(poolConfig.socket).catch(() => null) : null;
  const rules = await json(
    process.env.AGENT_AUTOLOOP_RULES ||
      join(process.env.AGENT_AUTOLOOP_HOME || join(home, ".agent-autoloop"), "rules.json"),
  );
  return summarize({
    at: state?.at,
    now: Date.now(),
    running: state?.services,
    apps: fleet?.services ? apps : null,
    nodes: poolConfig?.nodes,
    platforms,
    rules,
    pool,
  });
}

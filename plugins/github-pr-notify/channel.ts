import { statSync } from "node:fs";
import { join } from "node:path";
import { deliver } from "@agent-autoloop/feishu-adapter/cli";
import { Digest, checkPulls } from "./digest.ts";
import { jobFile } from "@agent-autoloop/platform-core/rbac";
import { readConfig, renderCard, validatePR, SCHEMA } from "./core.ts";
import { Avatars } from "@agent-autoloop/feishu-adapter/avatars";

type Card = { id: number; version: number; ref: string | null; kind: string; state: string; text: string };
type Context = {
  options: Record<string, unknown>;
  signal: AbortSignal;
  log(line: string): void;
  hub: {
    nextCard(wait: number): Promise<{ card: Card | null }>;
    delivered(id: number, version: number, ref: string | null): Promise<unknown>;
    failed(id: number, version: number, error: string): Promise<unknown>;
  };
};

// Send-only: the existing application keeps its one Feishu event connection.
export default async function channel({ hub, options, signal, log }: Context) {
  const file = String(options.config);
  function avatarsFor(c: ReturnType<typeof readConfig>) {
    return new Avatars({
      stateDir: c.stateDir,
      profile: c.profile,
      scope: c.profile,
      command: c.larkCommand,
      signal,
      log,
    });
  }
  function digest(c: ReturnType<typeof readConfig>) {
    jobFile(file, "pr", "pulls");
    const avatars = avatarsFor(c);
    return new Digest(
      c,
      (card, key, ref) =>
        deliver({
          command: c.larkCommand,
          profile: c.profile,
          target: ["--chat-id", c.chatId],
          content: JSON.stringify(card),
          key,
          ref,
          timeout: 30000,
          signal,
        }),
      (url) => avatars.resolve(url),
    );
  }
  let next = Date.now() + 5000,
    last = 0,
    earliest = 0;
  const signalPath = join(readConfig(file).stateDir, "pull-refresh");
  while (!signal.aborted) {
    try {
      const mark = statSync(signalPath, { throwIfNoEntry: false })?.mtimeMs ?? 0;
      if (Date.now() >= next || (mark !== last && Date.now() >= earliest)) {
        last = mark;
        earliest = Date.now() + 15000;
        next = Date.now() + 120000;
        const c = readConfig(file);
        if (c.enabled && c.viewStore) await digest(c).refresh((rows) => checkPulls(c, rows));
      }
    } catch (error) {
      log("PR 状态刷新失败：" + String(error).slice(0, 250));
    }
    const { card } = await hub.nextCard(5);
    if (!card) continue;
    try {
      const c = readConfig(file);
      if (!c.enabled) throw new Error("PR 通知插件已停用");
      if (c.viewStore) {
        const payload = JSON.parse(card.text);
        if (card.kind !== "notice" || card.state !== "closed" || payload.schema !== SCHEMA)
          throw Error("通道拒绝非 PR 通知");
        const d = digest(c);
        if (card.ref) validatePR(c, payload);
        const ref = card.ref ?? (await d.add({ ...payload, readiness: "unknown" }, card.id));
        if (!card.ref) next = Math.min(next, Date.now() + 3000);
        await hub.delivered(card.id, card.version, ref);
        continue;
      }
      const avatars = avatarsFor(c);
      const content = await renderCard(c, card, card.ref ? {} : { image: (url) => avatars.resolve(url) });
      if (card.ref) {
        await hub.delivered(card.id, card.version, card.ref);
        continue;
      }
      const ref = await deliver({
        command: c.larkCommand,
        profile: c.profile,
        target: ["--chat-id", c.chatId],
        content: JSON.stringify(content),
        key: "autoloop-pr-" + card.id,
        timeout: 30000,
        signal,
      });
      await hub.delivered(card.id, card.version, ref);
    } catch (error) {
      const message = String(error).slice(0, 500);
      log(`PR card ${card.id}: ${message}`);
      await hub.failed(card.id, card.version, message);
    }
  }
}

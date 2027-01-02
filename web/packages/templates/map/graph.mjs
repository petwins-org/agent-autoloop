export const name = (k) => labels[k] ?? k.split("/").at(-1);
function group(k) {
  if (k.startsWith("plugins/")) return "插件";
  if (k.startsWith("web/") || k === "services/maozai-assets") return "网页与素材";
  if (["services/maozai-ops", "services/notifications"].includes(k)) return "运营与通知";
  if (["kernel", "protocol"].includes(k)) return "内核与协议";
  if (["platforms/core", "packages/a2ui"].includes(k)) return "平台与 A2UI";
  if (k.startsWith("scripts/")) return "发布与双机管理";
  if (k.startsWith("platforms/") && k !== "platforms/core") return "消息渠道";
  if (k.startsWith("ai/")) return "助手与工具";
  if (["services/feedback", "services/github-watch"].includes(k)) return "反馈与仓库监听";
  if (["bin", "cli", "install.sh"].includes(k)) return "启动与命令行";
  return name(k);
}
export function project(graph, mode, focus) {
  const groups = new Map(),
    links = new Map();
  const id = (k) => (mode === "overview" ? group(k) : k);
  for (const k of Object.keys(graph.nodes)) {
    if (
      mode === "near" &&
      focus !== k &&
      !graph.edges.some(([a, b]) => (a === focus && b === k) || (b === focus && a === k))
    )
      continue;
    if (!groups.has(id(k)))
      groups.set(id(k), { id: id(k), label: mode === "overview" ? id(k) : name(k), members: [], internal: [] });
    groups.get(id(k)).members.push(k);
  }
  for (const ref of graph.edges) {
    const [a, b] = ref,
      source = id(a),
      target = id(b);
    if (!groups.has(source) || !groups.has(target)) continue;
    if (source === target) {
      groups.get(source).internal.push(ref);
      continue;
    }
    const key = JSON.stringify([source, target]);
    if (!links.has(key)) links.set(key, { source, target, refs: [] });
    links.get(key).refs.push(ref);
  }
  return { nodes: [...groups.values()], links: [...links.values()] };
}
const labels = {
  bin: "启动入口",
  cli: "命令行",
  kernel: "调度内核",
  host: "宿主与配置",
  worker: "任务执行",
  protocol: "通信协议",
  "ai/core": "助手与业务工具",
  "ai/dev": "开发与评审",
  "ai/bug": "缺陷排查与修复",
  "ai/pool": "执行池与双机协调",
  "ai/mcp": "MCP 与浏览器授权",
  "scripts/fleet": "双机监督与同步",
  "scripts/release": "发布检查",
  "services/feedback": "反馈接收",
  "services/github-watch": "GitHub 监听",
  "services/notifications": "消息通知",
  "services/maozai-ops": "运营服务",
  "services/maozai-assets": "素材服务",
  "web/assistant": "助手网页",
  "web/templates": "展示模板",
  "web/a2ui": "网页 A2UI",
  "packages/a2ui": "共用 A2UI",
  "web/api-client": "接口客户端",
  "web/ui": "界面组件",
  "platforms/core": "平台通用层",
  "platforms/feishu": "飞书",
  "platforms/wecom": "企业微信",
  "platforms/webhooks": "事件接入",
};

export function observedFleet(state, sampled) {
  if (!state) return null;
  const fresh = (at) => Number.isFinite(at) && sampled >= at && sampled - at < 45000;
  const stale = !fresh(state.at);
  const peers = state.peers.map((p) => ({ ...p, stale: stale || !fresh(p.at) }));
  const owner = peers.some((p) => p.id === state.owner && !p.stale) ? state.owner : null;
  return { ...state, owner, peers, stale };
}

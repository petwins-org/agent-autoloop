import { useState } from "react";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Badge } from "@cloudflare/kumo/components/badge";
import { Tabs } from "@cloudflare/kumo/components/tabs";
import { Button } from "@cloudflare/kumo/components/button";
import { Input } from "@cloudflare/kumo/components/input";

function groupBy(rows, key) {
  const map = new Map();
  for (const row of rows) {
    let id = key(row);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(row);
  }
  return map;
}
const names = {
  mini: "Mac mini",
  book: "MacBook",
  idle: "空闲",
  busy: "执行中",
  offline: "离线",
  unknown: "状态未知",
  private: "专属私聊",
  members: "成员私聊",
  group: "企业群",
  ops: "产品运营",
  team: "团队群",
  bugs: "Bug 群",
  slack: "Slack",
  send: "发消息",
  receive: "收消息",
  pulls: "PR 查询",
  issues: "工单",
  feedback: "接收反馈",
  media: "媒体",
  statistics: "统计",
  raw: "原始数据",
  assets: "素材",
  history: "历史记录",
  documents: "文档",
  sheets: "表格",
  forms: "表单",
  progress: "进度",
  pages: "网页",
  receipts: "回执",
  actor: "身份",
};
const label = (k) => names[k] ?? k;
// Only translate names. The list, activation, routes and models come from the server.
const serviceNames = {
  "com.petwins.mcp": "MCP · ChatGPT / Dot 接口",
  "com.petwins.github-watch": "GitHub 仓库监听",
  "com.petwins.ops-views": "通用 Web",
  "com.petwins.assistant-review-hook": "助手交互复盘",
  "com.petwins.feishu-feedback.enterprise": "飞书消息接收",
  "agent-autoloop": "AutoLoop 中台",
};
const title = (s) => (s.route ? label(s.route) : serviceNames[s.id] || s.id);
const status = (v) => (v == null ? "未取得状态" : v ? "进程已登记" : "未登记运行");
const tabs = [
  ["home", "系统全景"],
  ["tools", "业务工具"],
  ["rules", "自动化"],
  ["runtime", "服务与节点"],
  ["code", "源码依赖"],
].map(([value, label]) => ({ value, label }));
function Row({ title, value, children }) {
  const text = (
    <>
      <b>{title}</b>
      <span className={["空闲", "执行中", "进程已登记"].includes(value) ? "inv-ok" : ""}>{value}</span>
    </>
  );
  return children ? (
    <details>
      <summary>{text}</summary>
      <div className="inv-detail">{children}</div>
    </details>
  ) : (
    <div className="inv-row">{text}</div>
  );
}
function Card({ heading, tag, children, source }) {
  return (
    <LayerCard className="inv-card">
      <div className="inv-title">
        <h2>{heading}</h2>
        <Badge variant="secondary">{tag}</Badge>
      </div>
      {children}
      <footer>{source}</footer>
    </LayerCard>
  );
}
function Home({ data: d, open }) {
  const services = d.services || [],
    routes = services.filter((a) => a.model);
  const models = groupBy(routes, (s) => [s.engine, s.model].filter(Boolean).join(" · "));
  return (
    <div className="inv-grid">
      <Card
        heading="接入平台"
        tag="渠道与服务"
        source="来自平台声明、节点启动配置和监督器。进程登记不代表外部登录正常。"
      >
        {d.platforms.map((p) => (
          <Row
            key={p.id}
            title={p.label}
            value={
              p.routes.length
                ? p.routes.length + " 条配置"
                : !d.services || services.some((s) => s.unreadable)
                  ? "配置不完整"
                  : "仅发现适配器"
            }
          >
            {p.routes.map((s) => (
              <p key={s.id}>
                {title(s)} · {status(s.running)}
                {s.model ? " · " + s.model : ""}
              </p>
            ))}
            <p>适配器支持 {p.capabilities.map((k) => (k === "members" ? "成员" : label(k))).join("、")}</p>
          </Row>
        ))}
        {services
          .filter((s) => !s.platform)
          .map((s) => (
            <Row key={s.id} title={title(s)} value={status(s.running)}>
              {s.id} · {s.entry || "未识别入口"}
            </Row>
          ))}
        {!d.services && <p>未读取到节点配置。</p>}
      </Card>
      <Card
        heading="模型与执行节点"
        tag={models.size ? models.size + " 种默认配置" : "配置未知"}
        source="来自服务配置和执行池。默认值不代表每次调用的实际模型，账户余额未上报。"
      >
        {[...models].map(([k, list]) => (
          <Row key={k} title={k} value={list.length + " 个服务"}>
            {list.map((s) => (
              <p key={s.id}>
                {title(s)} · {status(s.running)}
              </p>
            ))}
          </Row>
        ))}
        <h3>新任务优先顺序</h3>
        {d.executors?.map((n, i) => (
          <Row key={n.id} title={i + 1 + "　" + label(n.id)} value={label(n.state)} />
        ))}
        {!d.executors && <p>没有取得执行池配置</p>}
        <p>
          新任务按顺序选空闲节点，续接优先回到原节点。
          {d.waiting != null ? "排队 " + d.waiting + " 个任务。" : "排队情况未知。"}
        </p>
        <Button variant="outline" onClick={() => open("runtime")}>
          查看节点与服务
        </Button>
      </Card>
      <Card
        heading="角色与权限"
        tag={d.roles.length + " 种角色"}
        source="来自授权策略。这里展示默认权限，具体操作还受会话、单独授权和禁用项限制。"
      >
        {d.roles.map((r) => (
          <Row key={r.id} title={r.label} value={r.rights.length + " 项默认权限"}>
            {r.rights.join("、")}
          </Row>
        ))}
      </Card>
    </div>
  );
}
function schedule(s) {
  if (!s) return "";
  if (s === "* * * * *") return "每分钟";
  const a = /^(\d+) (\d+) \* \* \*$/.exec(s);
  return a ? "每天 " + a[2].padStart(2, "0") + ":" + a[1].padStart(2, "0") : s;
}
function Catalog({ d, page }) {
  const [q, search] = useState("");
  const jobs = page === "rules";
  const rows = jobs ? d.rules : d.tools;
  const hits = rows?.filter((x) => Object.values(x).join(" ").toLowerCase().includes(q.toLowerCase()));
  return (
    <Card
      heading={jobs ? "自动化规则" : "已注册的业务工具"}
      tag={rows ? rows.length + " 项" : "未读取"}
      source={
        jobs
          ? "来自中台规则配置 · " + (d.timezone || "时区未知") + "。是否实际运行需查看任务记录。"
          : "来自工具注册表。工具能否在当前会话使用还取决于授权。"
      }
    >
      <Input
        placeholder={jobs ? "搜索任务或代理" : "搜索权限、工具或业务系统"}
        aria-label="查找"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {jobs
        ? hits?.map((x, i) => (
            <Row key={i} title={x.name} value={x.cron ? schedule(x.cron) : x.source || "事件触发"}>
              执行代理 · {x.agent}
            </Row>
          ))
        : [...groupBy(hits || [], (t) => t.right)].map(([right, items]) => (
            <Row key={right} title={right} value={items.length + " 个工具"}>
              {items.map((t) => (
                <p key={t.name}>
                  {t.platform} / {t.name}
                </p>
              ))}
            </Row>
          ))}
      {hits?.length === 0 && <p>没有匹配项</p>}
      {jobs && (
        <>
          <h3>已配置的执行代理</h3>
          {d.agents?.map((a) => (
            <Row key={a.id} title={a.name} value={a.plugin}>
              {a.id}
            </Row>
          ))}
        </>
      )}
    </Card>
  );
}
export function Panorama({ data, state, children, runtime, snapshot = false }) {
  const [page, open] = useState("home");
  return (
    <div className="inventory">
      <div className="inv-head">
        <div>
          <h1>AutoLoop</h1>
          <small>
            {snapshot ? "生成时间" : "最近读取"}　
            {data ? new Date(data.sampled).toLocaleString("zh-CN") : "暂时无法读取配置"}　
            {state?.owner ? "主节点 " + label(state.owner) : "主节点未知"}
          </small>
        </div>
        <div className="inv-tabs">
          <Tabs tabs={tabs} aria-label="系统视图" value={page} onValueChange={open} />
        </div>
      </div>
      {page === "code" ? (
        children
      ) : !data ? (
        <p>未取得系统清单，无法确认当前配置。</p>
      ) : (
        <>
          {page === "home" && (
            <>
              <Home data={data} open={open} />
              <div className="inv-summary">
                {[
                  ["tools", "注册工具", data.tools],
                  ["rules", "自动化规则", data.rules],
                  ["rules", "执行代理", data.agents],
                  ["runtime", "监督器登记任务", state?.services],
                ].map(([k, t, list]) => (
                  <Button key={t} variant="ghost" onClick={() => open(k)}>
                    {t}　{list?.length ?? "未知"} ↗
                  </Button>
                ))}
              </div>
            </>
          )}
          {["tools", "rules"].includes(page) && <Catalog key={page} d={data} page={page} />}
          {page === "runtime" && <div className="inv-runtime">{runtime}</div>}
        </>
      )}
    </div>
  );
}

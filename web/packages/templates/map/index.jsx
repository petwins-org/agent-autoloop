import { Panorama } from "./inventory.jsx";
import { useEffect, useState, useMemo, useRef } from "react";
import { Button } from "@cloudflare/kumo/components/button";
import { Input } from "@cloudflare/kumo/components/input";
import { Badge } from "@cloudflare/kumo/components/badge";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Tabs } from "@cloudflare/kumo/components/tabs";
import { MinusIcon, PlusIcon, CornersOutIcon, ArrowLeftIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { Header } from "@maozai/ui";
import { name, project, observedFleet } from "./graph.mjs";
import { mount } from "./canvas.mjs";

const tabs = [
  { value: "overview", label: "系统总览" },
  { value: "all", label: "全部模块" },
  { value: "near", label: "局部关系" },
];
const machine = (id) => ({ mini: "Mac mini", book: "MacBook" })[id] || "未知";
const time = (t) => new Date(t).toLocaleString("zh-CN");
function Fleet({ state, revision }) {
  if (!state) return <p>暂时无法读取节点状态</p>;
  const stale = state.stale;
  return (
    <>
      <h3>双机状态</h3>
      <p>
        {stale ? "状态过期，最后更新" : "最近上报"} {time(state.at)}
      </p>
      {state.peers.map((p) => (
        <div className="map-peer" key={p.id}>
          <b>{machine(p.id)}</b>{" "}
          <Badge variant="secondary">
            {p.stale ? "上报延迟，状态未知" : !state.owner ? "主从未知" : p.id === state.owner ? "主节点" : "协作节点"}
          </Badge>
          <small>
            {p.running?.slice(0, 9) || "无运行版本"} · {time(p.at)} · 日志 {p.cursor}
          </small>
        </div>
      ))}
      {(state.failed || state.draining || state.running !== revision || state.expected !== revision) && (
        <p>运行状态或版本有变化，请核对部署。</p>
      )}
      <details>
        <summary>
          {machine(state.node)} 登记的任务 · {state.services.length}
        </summary>
        {state.services.map((s) => (
          <small key={s}>{s}</small>
        ))}
      </details>
    </>
  );
}
function Details({ item, graph, choose }) {
  const link = (file, line) => (
    <a
      target="_blank"
      rel="noreferrer"
      href={
        "https://github.com/petwins-org/agent-autoloop/blob/" +
        graph.sha +
        "/" +
        file.split("/").map(encodeURIComponent).join("/") +
        (line ? "#L" + line : "")
      }
    >
      {file}
      {line ? ":" + line : ""}
    </a>
  );
  const refs = item.refs || item.internal;
  return (
    <>
      <h3>{item.members ? item.label.split("\n")[0] : refs.length + " 处直接引用"}</h3>
      {item.members?.map((k) => (
        <div key={k}>
          <Button variant="ghost" onClick={() => choose(k)}>
            {name(k)} ↗
          </Button>
          <details>
            <summary>
              {k} · {graph.nodes[k].length} 文件
            </summary>
            {graph.nodes[k].map((f) => (
              <small key={f}>{link(f)}</small>
            ))}
          </details>
        </div>
      ))}
      {item.internal?.length > 0 && <h3>组内引用 · {refs.length}</h3>}
      {refs.map(([, , file, line, target], i) => (
        <p key={i}>
          {link(file, line)} → {link(target)}
        </p>
      ))}
    </>
  );
}
function Explorer({ graph, state, theme }) {
  const [mode, setMode] = useState("overview"),
    [focus, setFocus] = useState("ai/core"),
    [item, select] = useState(null),
    [query, search] = useState("");
  const model = useMemo(() => project(graph, mode, focus), [graph, mode, focus]);
  const el = useRef(),
    api = useRef(),
    aside = useRef();
  useEffect(() => {
    select(null);
    let c;
    const frame = requestAnimationFrame(() => {
      c = mount(
        el.current,
        model,
        (t) => {
          select(t);
          aside.current.scrollTop = 0;
        },
        mode === "near" ? focus : null,
      );
      api.current = c;
    });
    return () => {
      cancelAnimationFrame(frame);
      c?.destroy();
    };
  }, [model, theme.dark]);
  const keys = Object.keys(graph.nodes),
    matches = keys.filter((k) =>
      [name(k), k, ...graph.nodes[k]].some((s) => s.toLowerCase().includes(query.toLowerCase())),
    );
  function choose(k) {
    setFocus(k);
    setMode("near");
    search("");
  }
  return (
    <main className="map-page">
      <div className="map-top">
        <div>
          <h1>AutoLoop 模块图</h1>
          <small>
            {keys.length} 个模块　{Object.values(graph.nodes).flat().length} 个文件　{graph.edges.length} 处跨模块引用
          </small>
        </div>
        <div className="map-toolbar">
          <Tabs tabs={tabs} aria-label="显示范围" value={mode} onValueChange={setMode} />
          <Button variant="outline" onClick={() => api.current?.save()}>
            <DownloadSimpleIcon size={16} />
            导出 PNG
          </Button>
        </div>
      </div>
      <LayerCard className="map-card">
        <section className="map-stage">
          <div ref={el} className="map-graph" aria-label="模块引用关系图" />
          <div className="map-tools">
            {[
              [MinusIcon, "缩小", () => api.current?.zoom(0.8)],
              [CornersOutIcon, "重置视图", () => api.current?.fit()],
              [PlusIcon, "放大", () => api.current?.zoom(1.25)],
            ].map(([Icon, label, click]) => (
              <Button key={label} variant="outline" shape="square" aria-label={label} title={label} onClick={click}>
                <Icon size={17} />
              </Button>
            ))}
          </div>
        </section>
        <aside ref={aside}>
          <Input
            aria-label="搜索模块或文件"
            placeholder="搜索模块或文件"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query ? (
            <>
              {matches.length === 0 && <p>没有匹配的模块</p>}
              {matches.map((k) => (
                <div key={k}>
                  <Button variant="ghost" onClick={() => choose(k)}>
                    {name(k)}
                  </Button>
                </div>
              ))}
            </>
          ) : item ? (
            <Details item={item} graph={graph} choose={choose} />
          ) : (
            <>
              <Fleet state={state} revision={graph.sha} />
              <h3>如何读图</h3>
              <p>
                箭头由引用方指向被引用方，双向引用保留两条线。点击连线查看源码，点击分组查看组内引用。点击空白处返回节点状态。
              </p>
            </>
          )}
        </aside>
      </LayerCard>
      <small>
        提交 {graph.sha.slice(0, 9)}　·　{model.nodes.length} 个节点　·　{model.links.length}{" "}
        条有向关系　·　静态导入含类型引用，不代表实时请求。
        {graph.errors.length + graph.missing.length > 0 &&
          "解析失败 " + graph.errors.length + "，未解析引用 " + graph.missing.length}
      </small>
    </main>
  );
}
export default function ModuleMap({ request, theme, logout, exit, problem }) {
  const [data, set] = useState(null),
    [error, fail] = useState(false);
  useEffect(() => {
    let stop = false,
      handle,
      graph;
    const title = document.title;
    document.title = "AutoLoop 系统全景 · 猫在助手";
    async function poll() {
      try {
        const response = await request("view", { moduleMap: graph?.sha || "" });
        if (stop) return;
        graph = response.graph || graph;
        if (!graph || graph.sha !== response.revision) throw Error("invalid_graph");
        set({ graph, state: response.state, inventory: response.inventory });
        fail(false);
      } catch (e) {
        if (stop) return;
        if ([401, 403, 404, 410].includes(e.status)) {
          problem(e);
          return;
        }
        fail(true);
      }
      handle = setTimeout(poll, 10000);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(handle);
      document.title = title;
    };
  }, [request]);
  return (
    <>
      <Header
        theme={theme}
        name="助手"
        logout={logout}
        actions={
          <Button variant="ghost" onClick={exit}>
            <ArrowLeftIcon size={16} />
            权限管理
          </Button>
        }
      />
      {error && (
        <p role="alert" className="canvas">
          更新失败，正在重试。{data ? "图中保留上次读取的版本。" : ""}
        </p>
      )}
      {data ? (
        <Dashboard data={data} theme={theme} error={error} />
      ) : (
        !error && <p className="canvas">正在读取模块关系…</p>
      )}
    </>
  );
}

export function Dashboard({ data, theme, error, snapshot = false }) {
  const state = error ? null : observedFleet(data.state, data.inventory?.sampled);
  return (
    <Panorama
      data={error ? null : data.inventory}
      state={state}
      snapshot={snapshot}
      runtime={
        <LayerCard className="inv-card">
          <Fleet state={state} revision={data.graph.sha} />
        </LayerCard>
      }
    >
      <Explorer graph={data.graph} state={state} theme={theme} />
    </Panorama>
  );
}

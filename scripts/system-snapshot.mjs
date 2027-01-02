import fs from "node:fs";
import { resolve, isAbsolute } from "node:path";
const root = resolve(import.meta.dirname, "..");
const out = process.argv[2];
if (!out || !isAbsolute(out) || !out.endsWith(".html") || resolve(out).startsWith(root + "/"))
  throw Error("Pass an absolute .html path outside this checkout");
const { build } = await import(root + "/web/node_modules/esbuild/lib/main.js");
const { moduleMap } = await import(root + "/services/maozai-ops/module-map.mjs");
const data = await moduleMap("");
if (!data.inventory) throw Error("inventory missing");
let source = `import {createRoot} from "react-dom/client"
import {Dashboard} from "./packages/templates/map/index.jsx"
import {useTheme} from "@maozai/ui"
function Snapshot(){const theme=useTheme();return <Dashboard data={JSON.parse(document.getElementById('snapshot').textContent)} theme={theme} snapshot/>}
createRoot(document.getElementById('app')).render(<Snapshot/>)`;
let result = await build({
  stdin: { contents: source, loader: "jsx", resolveDir: root + "/web" },
  jsx: "automatic",
  target: "es2022",
  bundle: true,
  minify: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});

fs.writeFileSync(
  out,
  `<!doctype html><html lang="zh" data-mode="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AutoLoop · 系统全景快照</title><style>${fs.readFileSync(root + "/services/maozai-ops/dist/app.css", "utf8")}</style><div id="app"></div><script type="application/json" id="snapshot">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script><script>${result.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></html>`,
  { mode: 0o600, flag: "wx" },
);
console.log("已生成系统全景", out);

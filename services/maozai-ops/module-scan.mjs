import p from "node:path";
import { execFileSync as run } from "node:child_process";
import { parentPort } from "node:worker_threads";
import { parse } from "@babel/parser";
const cwd = p.resolve(import.meta.dirname, "../..");

const git = (...args) => run("git", args, { cwd, encoding: "utf8", timeout: 10000 }).trim();
const sha = git("rev-parse", "HEAD"),
  paths = git("ls-tree", "-r", "--name-only", sha).split("\n"),
  files = paths.filter(
    (f) =>
      /\.(ts|mjs|jsx|tsx|mts|js|py|sh)$/.test(f) &&
      !/(^|\/)(test|tests|examples|sim|docs|fixtures)\/|\.test\.|^scripts\/(?!fleet\/|assistant-)|^web\/build/.test(f),
  );
// Resolve both source files and workspace aliases against the same immutable commit.
const manifests = paths.filter((f) => /^(?:web\/(apps|packages)|platforms|packages)\/[^/]+\/package.json$/.test(f));
const inputs = files.concat(manifests);
const raw = run("git", ["cat-file", "--batch"], {
  cwd,
  input: inputs.map((f) => sha + ":" + f + "\n").join(""),
  maxBuffer: 32 * 1024 * 1024,
  timeout: 20000,
});
const blobs = new Map();
let pos = 0;
for (const f of inputs) {
  const sep = raw.indexOf(10, pos);
  const header = raw.toString("ascii", pos, sep).match(/ blob (\d+)$/);
  if (!header) throw Error("missing_source");
  const end = sep + 1 + Number(header[1]);
  blobs.set(f, raw.toString("utf8", sep + 1, end));
  pos = end + 1;
}
const mod = (f) => {
  let [a, b, c, d] = f.split("/");
  if (a === "services" && b === "feedback" && c === "ai")
    return (
      "ai/" +
      (/^(bug-|diagnos)/.test(d)
        ? "bug"
        : /^(review|development|auto-release|schedule-review|github|pull-request)/.test(d)
          ? "dev"
          : /^(pool|bridge|fleet|codex)/.test(d)
            ? "pool"
            : /^(remote|browser-pair)/.test(d)
              ? "mcp"
              : "core")
    );
  if (a === "scripts" && b.startsWith("assistant-")) return "scripts/release";
  if (a === "web") return a + "/" + c;
  if (["services", "platforms", "plugins", "packages", "scripts"].includes(a)) return a + "/" + b.replace(/\.ts$/, "");
  return a;
};
const nodes = Object.create(null),
  ids = Object.create(null),
  edges = [],
  errors = [],
  missing = [],
  aliases = Object.create(null);
for (const f of files) {
  let k = mod(f);
  (nodes[k] ??= []).push(f);
  ids[f] = k;
}
for (const path of manifests) {
  const dir = p.posix.dirname(path);
  try {
    const pkg = JSON.parse(blobs.get(path));
    const exports = typeof pkg.exports === "object" ? pkg.exports : { ".": pkg.exports || pkg.main || "index.js" };
    for (const [key, val] of Object.entries(exports)) {
      const file = typeof val === "string" ? val : val.default;
      if (!file) continue;
      const target = p.posix.join(dir, file),
        spec = pkg.name + key.slice(1);
      if (!spec.endsWith("/*")) aliases[spec] = target;
      else {
        const [start, end] = target.split("*");
        for (const f of files)
          if (f.startsWith(start) && f.endsWith(end))
            aliases[spec.slice(0, -1) + f.slice(start.length, f.length - end.length)] = f;
      }
    }
  } catch {
    errors.push(path);
  }
}
for (const f of files) {
  if (/\.(sh|py)$/.test(f)) continue;
  let tree;
  try {
    tree = parse(blobs.get(f), {
      sourceType: "unambiguous",
      plugins: ["typescript", "jsx", "importAttributes"],
      createImportExpressions: true,
    });
  } catch {
    errors.push(f);
    continue;
  }
  function visit(t) {
    if (!t || typeof t !== "object") return;
    let s = t.source?.value;
    if (
      typeof s === "string" &&
      /^(ImportDeclaration|ImportExpression|ExportNamedDeclaration|ExportAllDeclaration)$/.test(t.type) &&
      (s.startsWith(".") || s.startsWith("@maozai/") || s.startsWith("@agent-autoloop/"))
    ) {
      let x = p.posix.normalize(aliases[s] || p.posix.join(p.posix.dirname(f), s)),
        to = [x, x.replace(/\.js$/, ".ts"), x + ".ts", x + ".jsx", x + "/index.ts"].find((y) => ids[y]);
      if (to && ids[f] !== ids[to]) edges.push([ids[f], ids[to], f, t.loc.start.line, to]);
      if (!to) missing.push(f + ":" + t.loc.start.line);
    }
    for (let k in t)
      if (
        !["loc", "extra", "tokens", "comments", "leadingComments", "trailingComments"].includes(k) &&
        typeof t[k] === "object"
      )
        visit(t[k]);
  }
  visit(tree.program);
}
parentPort.postMessage({ sha, nodes, edges, errors, missing });

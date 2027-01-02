import { route, segmentStyle } from "./route.mjs";
import cytoscape from "cytoscape";
import dagre from "cytoscape-dagre";
cytoscape.use(dagre);

// Convert Kumo's theme colors (including oklch) to sRGB for Cytoscape's canvas.
function palette(container) {
  const sample = document.createElement("i"),
    ctx = document.createElement("canvas").getContext("2d");
  container.append(sample);
  const result = {};
  for (const token of [
    "base",
    "line",
    "brand",
    "info",
    "info-tint",
    "warning-tint",
    "success-tint",
    "text-default",
    "text-subtle",
  ]) {
    sample.style.color =
      "var(--" + (token.startsWith("text-") ? "text-color-kumo-" + token.slice(5) : "color-kumo-" + token) + ")";
    ctx.fillStyle = getComputedStyle(sample).color;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    result[token] = "rgb(" + ctx.getImageData(0, 0, 1, 1).data.slice(0, 3).join(",") + ")";
  }
  sample.remove();
  return result;
}

export function mount(container, model, select, focus) {
  const colors = palette(container);
  const cy = cytoscape({
    container,
    autoungrabify: true,
    minZoom: 0.04,
    maxZoom: 3,
    style: [
      {
        selector: "node",
        style: {
          shape: "round-rectangle",
          width: "data(width)",
          height: 54,
          label: "data(label)",
          "background-color": "data(fill)",
          color: colors["text-default"],
          "font-family": "system-ui",
          "font-weight": 550,
          "font-size": 16,
          "text-valign": "center",
          "text-wrap": "wrap",
          "line-height": 1.4,
          "border-width": 1.5,
          "border-color": "data(border)",
        },
      },
      {
        selector: "edge",
        style: {
          width: 1.5,
          "curve-style": "taxi",
          "line-color": colors["text-subtle"],
          "target-arrow-shape": "triangle",
          "target-arrow-color": colors["text-subtle"],
          "arrow-scale": 1.35,
          opacity: 0.72,
        },
      },
      { selector: ".dim", style: { opacity: 0.13 } },
      {
        selector: "edge.hot",
        style: { width: 2.7, opacity: 1, "line-color": colors.brand, "target-arrow-color": colors.brand },
      },
      { selector: "node.hot", style: { "border-width": 3, "border-color": colors.brand } },
    ],
  });
  cy.add([
    ...model.nodes.map((n) => {
      const color = n.members.some((k) => k.startsWith("ai/"))
        ? "warning-tint"
        : n.members.some((k) => k.startsWith("web/") || k.startsWith("platforms/"))
          ? "success-tint"
          : "info-tint";
      return {
        data: {
          ...n,
          fill: colors[color],
          border: colors[color],
          width: Math.max(136, n.label.length * 10 + 26),
          label: n.label + (n.members.length > 1 ? "\n" + n.members.length + " 个模块" : ""),
        },
      };
    }),
    ...model.links.map((data) => ({ data })),
  ]);
  function show(t) {
    cy.elements().removeClass("dim hot");
    if (!t || t === cy) {
      select(null);
      return;
    }
    cy.elements().addClass("dim");
    if (t.isNode()) {
      t.closedNeighborhood().removeClass("dim");
      t.connectedEdges().addClass("hot");
    } else {
      t.removeClass("dim");
      t.connectedNodes().removeClass("dim");
    }
    t.addClass("hot");
    select(t.data());
  }
  cy.on("tap", (e) => show(e.target));
  let narrow = container.clientWidth < 600;
  // Lay out one hop around the focus without letting sibling imports push it off center.
  const layoutElements = focus ? cy.getElementById(focus).closedNeighborhood() : cy.elements();
  let generation = 0;
  const arrange = async () => {
    const version = ++generation;
    layoutElements.layout({ name: "dagre", rankDir: narrow ? "TB" : "LR", fit: false, animate: false }).run();
    const axis = narrow ? "x" : "y";
    const nodes = cy
      .nodes()
      .toArray()
      .sort((a, b) => a.position(axis) - b.position(axis))
      .map((n) => ({ id: n.id(), width: n.width(), height: n.height() }));
    const edges = cy.edges().toArray();
    const { centers, paths } = await route(
      nodes,
      edges.map((e) => e.data()),
      narrow,
    );
    if (version !== generation) return;
    cy.batch(() => {
      cy.nodes().positions((n) => centers.get(n.id()));
      edges.forEach((e, i) => e.style(segmentStyle(paths[i], centers)));
    });
    cy.fit(undefined, 25);
  };
  arrange();
  if (focus) show(cy.getElementById(focus));
  const observer = new ResizeObserver(() => {
    cy.resize();
    if (narrow !== container.clientWidth < 600) {
      narrow = !narrow;
      arrange();
    } else cy.fit(undefined, 25);
  });
  observer.observe(container);
  return {
    zoom(factor) {
      cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
    },
    fit() {
      show(null);
      cy.fit(undefined, 22);
    },
    save() {
      const a = document.createElement("a");
      a.download = "AutoLoop.png";
      a.href = cy.png({ full: true, maxWidth: 5000, maxHeight: 5000, bg: colors.base });
      a.click();
    },
    destroy() {
      generation++;
      observer.disconnect();
      cy.destroy();
    },
  };
}

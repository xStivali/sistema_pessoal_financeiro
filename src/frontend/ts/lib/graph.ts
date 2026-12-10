// Mapa das compras do mês no estilo "graph view": mês → bancos → compras.
// Layout por simulação de forças simples (repulsão, molas e colisão), sem bibliotecas.

import { esc } from "./dom";

export interface GraphItem {
  id: string;
  label: string;
  detail: string;
  amount: number;
}

export interface GraphGroup {
  id: string;
  name: string;
  color: string;
  total: string;
  items: GraphItem[];
}

interface Node {
  id: string;
  kind: "center" | "hub" | "leaf";
  label: string;
  detail: string;
  color: string;
  r: number;
  group: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pinned: boolean;
}

interface Link {
  s: Node;
  t: Node;
  length: number;
}

const HEIGHT = 480;
const CENTER_COLOR = "#6f6f75";
const LEAF_LABEL_MIN_R = 10;

/** Número pseudoaleatório estável por id, para o layout não mudar a cada carga. */
function seeded(id: string) {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function build(groups: GraphGroup[], centerLabel: string, w: number) {
  const cx = w / 2;
  const cy = HEIGHT / 2;
  const hubDist = Math.min(w, HEIGHT) * 0.24;
  const maxLeaf = Math.max(1, ...groups.flatMap((g) => g.items.map((i) => i.amount)));

  const center: Node = { id: "center", kind: "center", label: centerLabel, detail: "", color: CENTER_COLOR, r: 11, group: "", x: cx, y: cy, vx: 0, vy: 0, pinned: true };
  const nodes: Node[] = [center];
  const links: Link[] = [];

  groups.forEach((g, i) => {
    const angle = (i / groups.length) * Math.PI * 2 - Math.PI / 2;
    const hub: Node = {
      id: `hub:${g.id}`, kind: "hub", label: g.name, detail: g.total, color: g.color, r: 20, group: g.id,
      x: cx + Math.cos(angle) * hubDist, y: cy + Math.sin(angle) * hubDist, vx: 0, vy: 0, pinned: false,
    };
    nodes.push(hub);
    links.push({ s: center, t: hub, length: hubDist });

    for (const item of g.items) {
      const a = angle + (seeded(item.id) - 0.5) * Math.PI * 1.4;
      const r = 5 + 14 * Math.sqrt(Math.max(item.amount, 0) / maxLeaf);
      const leaf: Node = {
        id: item.id, kind: "leaf", label: item.label, detail: item.detail, color: g.color, r, group: g.id,
        x: hub.x + Math.cos(a) * (40 + r), y: hub.y + Math.sin(a) * (40 + r), vx: 0, vy: 0, pinned: false,
      };
      nodes.push(leaf);
      links.push({ s: hub, t: leaf, length: 24 + r * 1.4 });
    }
  });
  return { nodes, links, cx, cy };
}

function tick(nodes: Node[], links: Link[], cx: number, cy: number, alpha: number) {
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]!;
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j]!;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      if (dx === 0 && dy === 0) dx = 0.1;
      const d2 = Math.max(dx * dx + dy * dy, 25);
      const d = Math.sqrt(d2);
      const push = (55 * alpha) / d2;
      a.vx -= dx * push; a.vy -= dy * push;
      b.vx += dx * push; b.vy += dy * push;
      const min = a.r + b.r + 4;
      if (d < min) {
        const k = ((min - d) / d) * 0.5;
        if (!a.pinned) { a.x -= dx * k; a.y -= dy * k; }
        if (!b.pinned) { b.x += dx * k; b.y += dy * k; }
      }
    }
  }
  for (const l of links) {
    const dx = l.t.x - l.s.x;
    const dy = l.t.y - l.s.y;
    const d = Math.hypot(dx, dy) || 1;
    const k = ((d - l.length) / d) * 0.12 * alpha;
    if (!l.s.pinned) { l.s.vx += dx * k; l.s.vy += dy * k; }
    if (!l.t.pinned) { l.t.vx -= dx * k; l.t.vy -= dy * k; }
  }
  for (const n of nodes) {
    if (n.pinned) { n.vx = 0; n.vy = 0; continue; }
    n.vx += (cx - n.x) * 0.004 * alpha;
    n.vy += (cy - n.y) * 0.004 * alpha;
    n.vx *= 0.6; n.vy *= 0.6;
    n.x += n.vx;
    n.y += n.vy;
  }
}

const short = (text: string, max = 18) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function renderGraph(root: HTMLElement, centerLabel: string, groups: GraphGroup[], onHubClick?: (groupId: string) => void) {
  if (!groups.some((g) => g.items.length)) {
    root.innerHTML = `<p class="muted small">Nenhuma compra neste mês.</p>`;
    return;
  }
  const w = Math.max(Math.floor(root.clientWidth), 300);
  const { nodes, links, cx, cy } = build(groups, centerLabel, w);
  const describe = groups.map((g) => `${g.name}: ${g.items.length} itens`).join(", ");

  root.innerHTML = `<svg class="graph" width="${w}" height="${HEIGHT}" viewBox="0 0 ${w} ${HEIGHT}" role="img" aria-label="${esc(`Mapa das compras de ${centerLabel}. ${describe}`)}">
    <g class="graph-links">${links.map(() => `<line/>`).join("")}</g>
    <g class="graph-nodes">${nodes.map((n) => `<g class="graph-node graph-${n.kind}" data-id="${esc(n.id)}">
      <circle r="${n.r}" fill="${n.color}"/>
      ${n.kind !== "leaf" || n.r >= LEAF_LABEL_MIN_R ? `<text y="${n.r + 14}" text-anchor="middle">${esc(n.kind === "leaf" ? short(n.label) : n.label)}</text>` : ""}
      ${n.kind === "hub" ? `<text class="graph-sub" y="${n.r + 29}" text-anchor="middle">${esc(n.detail)}</text>` : ""}
    </g>`).join("")}</g>
  </svg><div class="chart-tip" hidden></div>`;

  const svg = root.querySelector<SVGSVGElement>("svg")!;
  const tip = root.querySelector<HTMLElement>(".chart-tip")!;
  const lineEls = [...svg.querySelectorAll<SVGLineElement>(".graph-links line")];
  const nodeEls = [...svg.querySelectorAll<SVGGElement>(".graph-node")];
  const byId = new Map(nodes.map((n, i) => [n.id, i]));

  // Enquadra todos os nós (com espaço para os rótulos), como o zoom automático do Obsidian
  let fitting = true;
  const fit = () => {
    const xs = nodes.flatMap((n) => [n.x - n.r - (n.kind === "leaf" ? 8 : 48), n.x + n.r + (n.kind === "leaf" ? 8 : 48)]);
    const ys = nodes.flatMap((n) => [n.y - n.r - 6, n.y + n.r + (n.kind === "hub" ? 32 : n.r >= LEAF_LABEL_MIN_R ? 18 : 6)]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    let vw = maxX - minX, vh = maxY - minY;
    const ratio = w / HEIGHT;
    if (vw / vh < ratio) vw = vh * ratio; else vh = vw / ratio;
    const scale = Math.max(vw / w, 0.62);
    vw = w * scale; vh = HEIGHT * scale;
    svg.setAttribute("viewBox", `${((minX + maxX) / 2 - vw / 2).toFixed(1)} ${((minY + maxY) / 2 - vh / 2).toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
  };

  const toSvg = (event: PointerEvent) => {
    const m = svg.getScreenCTM()?.inverse();
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(m);
    return { x: pt.x, y: pt.y };
  };

  const paint = () => {
    if (fitting) fit();
    links.forEach((l, i) => {
      const el = lineEls[i]!;
      el.setAttribute("x1", l.s.x.toFixed(1)); el.setAttribute("y1", l.s.y.toFixed(1));
      el.setAttribute("x2", l.t.x.toFixed(1)); el.setAttribute("y2", l.t.y.toFixed(1));
    });
    nodes.forEach((n, i) => nodeEls[i]!.setAttribute("transform", `translate(${n.x.toFixed(1)},${n.y.toFixed(1)})`));
  };

  let alpha = 1;
  let running = false;
  const loop = () => {
    tick(nodes, links, cx, cy, alpha);
    paint();
    alpha *= 0.97;
    if (alpha > 0.01) requestAnimationFrame(loop);
    else running = false;
  };
  const heat = (value: number) => {
    alpha = Math.max(alpha, value);
    if (!running) { running = true; requestAnimationFrame(loop); }
  };

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    while (alpha > 0.01) { tick(nodes, links, cx, cy, alpha); alpha *= 0.97; }
    paint();
  } else {
    paint();
    heat(1);
  }

  // Destaque ao passar o mouse: o nó, seus vizinhos e as ligações entre eles
  const neighbors = (n: Node) => new Set(n.kind === "center" ? nodes.map((x) => x.id)
    : n.kind === "hub" ? ["center", n.id, ...nodes.filter((x) => x.group === n.group).map((x) => x.id)]
    : [n.id, `hub:${n.group}`]);

  const highlight = (n: Node | null) => {
    svg.classList.toggle("is-focus", !!n);
    const on = n ? neighbors(n) : new Set<string>();
    nodes.forEach((x, i) => nodeEls[i]!.classList.toggle("is-on", on.has(x.id)));
    links.forEach((l, i) => {
      const active = !!n && on.has(l.s.id) && on.has(l.t.id) && (l.s.id === n.id || l.t.id === n.id || n.kind === "center");
      lineEls[i]!.classList.toggle("is-on", active);
      lineEls[i]!.style.stroke = active ? l.t.color : "";
    });
  };

  const nodeAt = (target: EventTarget | null) => {
    const el = (target as Element | null)?.closest<SVGGElement>(".graph-node");
    return el ? nodes[byId.get(el.dataset.id ?? "") ?? -1] ?? null : null;
  };

  let drag: { node: Node; moved: boolean } | null = null;

  svg.addEventListener("pointerdown", (event) => {
    const n = nodeAt(event.target);
    if (!n || n.kind === "center") return;
    drag = { node: n, moved: false };
    svg.setPointerCapture(event.pointerId);
  });

  svg.addEventListener("pointermove", (event) => {
    if (drag) {
      drag.moved = true;
      drag.node.pinned = true;
      fitting = false;
      const pt = toSvg(event);
      drag.node.x = pt.x;
      drag.node.y = pt.y;
      heat(0.3);
      return;
    }
    const n = nodeAt(event.target);
    highlight(n);
    if (!n || n.kind === "center") return void (tip.hidden = true);
    tip.textContent = `${n.label} · ${n.detail}`;
    tip.hidden = false;
    tip.style.left = `${event.clientX - root.getBoundingClientRect().left}px`;
    tip.style.top = `${event.clientY - root.getBoundingClientRect().top}px`;
  });

  svg.addEventListener("pointerup", () => {
    if (!drag) return;
    const { node, moved } = drag;
    node.pinned = false;
    drag = null;
    fitting = true;
    if (!moved && node.kind === "hub") onHubClick?.(node.group);
  });

  svg.addEventListener("pointerleave", () => {
    if (drag) return;
    highlight(null);
    tip.hidden = true;
  });
}

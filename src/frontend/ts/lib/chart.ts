// Gráfico de barras agrupadas: faturas por mês, uma barra por banco.

import type { CardHistoryDTO } from "../../../shared/types";
import { bankColors } from "./colors";
import { esc } from "./dom";
import { brl, monthShort } from "./format";

const HEIGHT = 280;
const M = { top: 34, right: 8, bottom: 28, left: 72 };
const GAP = 2;
const LABEL_H = 11;
const compact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

let palette: string[] = [];
const color = (i: number) => palette[i] ?? "#338ced";
/** Valor curto para o rótulo da barra: 1.376,41 → "R$ 1,4k"; 278,81 → "R$ 279". */
const short = (v: number) => `R$ ${v >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")}k` : Math.round(v)}`;
const label = (month: string) => monthShort(month).replace(/\/\d{2}(\d{2})$/, "/$1");

function scale(max: number) {
  const raw = Math.max(max, 1) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((s) => s * mag >= raw) ?? 10) * mag;
  const top = Math.ceil(max / step) * step || step;
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(t);
  return { top, ticks };
}

/** Barra com topo arredondado e base reta, presa na linha zero. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function svg(data: CardHistoryDTO, width: number) {
  const plotW = width - M.left - M.right;
  const plotH = HEIGHT - M.top - M.bottom;
  const { top, ticks } = scale(Math.max(0, ...data.months.flatMap((m) => m.values.map((v) => v ?? 0))));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const groupW = plotW / Math.max(data.months.length, 1);
  const n = Math.max(data.banks.length, 1);
  const barW = Math.max(3, Math.min(26, (groupW * 0.72 - GAP * (n - 1)) / n));
  const inner = barW * n + GAP * (n - 1);
  const every = groupW < 46 ? 2 : 1;

  const grid = ticks.map((t) => `<line class="chart-grid" x1="${M.left}" x2="${width - M.right}" y1="${y(t)}" y2="${y(t)}"/>
    <text class="chart-axis" x="${M.left - 10}" y="${y(t) + 4}" text-anchor="end">${esc(compact.format(t))}</text>`).join("");

  const values: string[] = [];
  const bars = data.months.map((m, i) => {
    const x0 = M.left + i * groupW + (groupW - inner) / 2;
    let prevY = Infinity;
    const marks = m.values.map((v, j) => {
      if (v === null) return "";
      const x = x0 + j * (barW + GAP);
      const h = Math.max((v / top) * plotH, v > 0 ? 2 : 0);
      const est = m.estimated[j];
      const tip = `${data.banks[j]?.name} · ${label(m.month)} · ${brl(v)}${est ? " (aberta, parcial)" : ""}`;
      if (barW >= 14) {
        // rótulos vizinhos na mesma altura sobem para não se sobrepor
        let ly = y(0) - h - 5;
        if (Math.abs(ly - prevY) < LABEL_H) ly = Math.min(ly, prevY) - LABEL_H;
        prevY = ly;
        values.push(`<text class="chart-value" fill="${color(j)}" x="${x + barW / 2}" y="${ly}" text-anchor="middle">${short(v)}</text>`);
      }
      return `<path d="${barPath(x, y(0) - h, barW, h)}" fill="${est ? `url(#hatch-${j})` : color(j)}"${est ? ` stroke="${color(j)}" stroke-width="1"` : ""}/>
        <rect class="chart-hit" x="${x - GAP / 2}" y="${M.top}" width="${barW + GAP}" height="${plotH}" data-tip="${esc(tip)}"/>`;
    }).join("");
    const text = i % every === 0 ? `<text class="chart-axis" x="${M.left + i * groupW + groupW / 2}" y="${HEIGHT - 8}" text-anchor="middle">${esc(label(m.month))}</text>` : "";
    return marks + text;
  }).join("");

  const patterns = data.banks.map((_, j) => `<pattern id="hatch-${j}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" fill="${color(j)}" fill-opacity="0.25"/><line x1="0" y1="0" x2="0" y2="6" stroke="${color(j)}" stroke-width="2"/></pattern>`).join("");

  return `<svg width="${width}" height="${HEIGHT}" viewBox="0 0 ${width} ${HEIGHT}" role="img" aria-label="Faturas por mês e por banco">
    <defs>${patterns}</defs>${grid}${bars}${values.join("")}
    <line class="chart-base" x1="${M.left}" x2="${width - M.right}" y1="${y(0)}" y2="${y(0)}"/>
  </svg>`;
}

function legend(data: CardHistoryDTO) {
  const hasEstimate = data.months.some((m) => m.estimated.some(Boolean));
  return `<ul class="chart-legend">
    ${data.banks.map((b, j) => `<li><span class="swatch" style="background:${color(j)}"></span>${esc(b.name)}</li>`).join("")}
    ${hasEstimate ? `<li><span class="swatch swatch-hatch"></span>Fatura aberta (parcial)</li>` : ""}
  </ul>`;
}

function table(data: CardHistoryDTO) {
  return `<details class="chart-table"><summary>Ver como tabela</summary><div class="table-wrap"><table>
    <thead><tr><th>Mês</th>${data.banks.map((b) => `<th class="num">${esc(b.name)}</th>`).join("")}</tr></thead>
    <tbody>${[...data.months].reverse().map((m) => `<tr><td>${esc(label(m.month))}</td>${m.values.map((v, j) =>
      `<td class="num">${v === null ? "—" : brl(v)}${m.estimated[j] ? " *" : ""}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div><p class="muted small">* fatura aberta, valor parcial</p></details>`;
}

export function renderBillChart(root: HTMLElement, data: CardHistoryDTO) {
  palette = bankColors(data.banks.map((b) => b.name));
  if (!data.months.length) {
    root.innerHTML = `<p class="muted small">Sem faturas sincronizadas ainda.</p>`;
    return;
  }
  root.innerHTML = `${legend(data)}<div class="chart-plot"></div><div class="chart-tip" hidden></div>${table(data)}`;
  const plot = root.querySelector<HTMLElement>(".chart-plot")!;
  const tip = root.querySelector<HTMLElement>(".chart-tip")!;

  let width = 0;
  const draw = () => {
    const w = Math.floor(plot.clientWidth);
    if (w > 0 && w !== width) {
      width = w;
      plot.innerHTML = svg(data, Math.max(w, 320));
    }
  };
  new ResizeObserver(draw).observe(plot);
  draw();

  plot.addEventListener("mousemove", (event) => {
    const hit = (event.target as Element).closest<SVGElement>(".chart-hit");
    if (!hit) return void (tip.hidden = true);
    tip.textContent = hit.dataset.tip ?? "";
    tip.hidden = false;
    const box = root.getBoundingClientRect();
    tip.style.left = `${event.clientX - box.left}px`;
    tip.style.top = `${event.clientY - box.top}px`;
  });
  plot.addEventListener("mouseleave", () => (tip.hidden = true));
}

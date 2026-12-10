// Metas, plano de ação e check-list mensal.

import { addMonths, currentMonth } from "../../../shared/month";
import type { GoalInput, GoalPlanDTO, GoalsDTO } from "../../../shared/types";
import { api } from "../lib/api";
import { $, errorMessage, esc, openModal, toast } from "../lib/dom";
import { brl, GOAL_STATUS, monthLabel, moneyInput, monthShort, parseMoney } from "../lib/format";
import { initShell } from "../lib/shell";

const content = $("#content");
let data: GoalsDTO | null = null;

function stat(label: string, value: string, cls = "") {
  return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value money ${cls}">${value}</div></div>`;
}

function cutsTable(g: GoalPlanDTO) {
  if (!g.cuts.length) return "";
  const total = g.cuts.reduce((s, c) => s + c.cut, 0);
  return `<div class="table-wrap" style="margin-top:8px"><table>
    <thead><tr><th>Categoria</th><th class="num">Média atual</th><th class="num">Novo limite</th><th class="num">Corte</th></tr></thead>
    <tbody>${g.cuts.map((c) => `<tr><td>${esc(c.category)}</td><td class="num">${brl(c.average)}</td><td class="num">${brl(c.newLimit)}</td><td class="num">− ${brl(c.cut)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="3">Total</td><td class="num">− ${brl(total)}</td></tr></tfoot>
  </table></div>
  ${g.cutsCoverGap ? "" : `<p class="muted small" style="margin-top:6px">Cortando até 30% de cada categoria não essencial ainda não fecha a conta: combine com outro caminho.</p>`}`;
}

function planText(g: GoalPlanDTO) {
  if (g.status === "done") return `<p class="muted small">Meta concluída. O valor reservado continua vinculado a ela.</p>`;
  if (g.status === "on_track") {
    return `<p class="muted small">Guardando <strong class="money">${brl(g.requiredMonthly)}</strong> por mês você chega lá em <strong>${monthShort(g.deadline)}</strong>.</p>`;
  }

  const free = g.canUseFree
    ? `<li><strong>Usar dinheiro livre:</strong> reservar mais ${brl(g.remaining)} do que está livre nos investimentos conclui a meta hoje.</li>` : "";

  if (g.status === "waiting") {
    return `<p class="muted small">Toda a sua sobra está indo para metas de maior prioridade. Esta meta começa a receber quando elas forem concluídas, ou se você mudar a prioridade.</p>
      ${free ? `<ol>${free}</ol>` : ""}`;
  }

  const pace = g.realisticMonth
    ? `<li><strong>Manter o ritmo atual:</strong> a meta fica pronta em <strong>${monthShort(g.realisticMonth)}</strong> (${g.realisticMonths} meses).</li>`
    : `<li><strong>Sem sobra hoje:</strong> no ritmo atual a meta não avança.</li>`;
  const cuts = g.cuts.length
    ? `<li><strong>Cortar ${brl(g.gap)}/mês</strong> e cumprir ${monthShort(g.deadline)}:${cutsTable(g)}</li>` : "";

  return `<p class="muted small">Faltam <strong class="money">${brl(g.gap)}</strong> por mês. Escolha um caminho:</p><ol>${pace}${cuts}${free}</ol>`;
}

function checklist(g: GoalPlanDTO) {
  const now = currentMonth();
  const done = new Map(g.checks.map((c) => [c.month, c.amount]));
  const months: string[] = [];
  for (let m = g.start; m <= g.deadline && months.length < 120; m = addMonths(m, 1)) months.push(m);
  if (!months.length) months.push(g.deadline);
  const saved = g.checks.reduce((s, c) => s + c.amount, 0);

  const rows = months.map((m) => {
    const amount = done.get(m);
    const value = amount !== undefined ? brl(amount) : m >= now && g.requiredMonthly > 0 ? brl(g.requiredMonthly) : "—";
    const current = m === now ? ` <span class="badge badge-info">Este mês</span>` : "";
    return `<tr${m === now ? ' class="is-current"' : ""}>
      <td>${esc(monthLabel(m))}${current}</td>
      <td class="num money${amount === undefined ? " muted" : ""}">${value}</td>
      <td class="num"><input type="checkbox" class="check-box" data-check="${g.id}" data-month="${m}"${amount !== undefined ? " checked" : ""} aria-label="Guardei em ${esc(monthLabel(m))}"></td>
    </tr>`;
  }).join("");

  return `<div class="checklist">
    <h3>Check-list mensal</h3>
    <div class="table-wrap checklist-scroll"><table>
      <thead><tr><th>Mês</th><th class="num">Valor</th><th class="num">Guardei</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="muted small">${g.checks.length} de ${months.length} meses guardados · ${brl(saved)} pelo check-list</p>
  </div>`;
}

function goalCard(g: GoalPlanDTO) {
  const s = GOAL_STATUS[g.status];
  const links = g.allocations.map((a) => esc(a.investmentName)).join(", ") || "sem investimento vinculado";
  const availableCls = g.status === "behind" ? "delta-down" : "";
  return `<article class="card" aria-labelledby="g${g.id}">
    <div class="goal-head">
      <div><h2 id="g${g.id}">${esc(g.name)}</h2>
        <p class="muted small">Prioridade ${g.priority} · prazo ${monthShort(g.deadline)} · ${links}</p></div>
      <span class="badge ${s.badge}">${s.label}</span>
    </div>
    <div class="progress" role="progressbar" aria-valuenow="${g.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso"><span style="--w:${g.pct}%"></span></div>
    <div class="progress-meta"><span class="money">${brl(g.saved)} de ${brl(g.target)}</span><span>${g.pct}%</span></div>
    ${g.status === "done" ? "" : `<div class="goal-numbers">
      ${stat("Falta", brl(g.remaining))}
      ${stat("Precisa por mês", brl(g.requiredMonthly))}
      ${stat("Sobra disponível", brl(g.availableMonthly), availableCls)}
    </div>`}
    <div class="plan"><h3>Plano de ação</h3>${planText(g)}</div>
    ${checklist(g)}
    <p class="small" style="margin-top:14px"><span class="row-actions">
      <button class="link-btn" data-edit="${g.id}">Editar</button>
      <button class="link-btn danger" data-delete="${g.id}">Excluir</button>
    </span></p>
  </article>`;
}

function formHtml(d: GoalsDTO, g: GoalPlanDTO | null) {
  const current = new Map(g?.allocations.map((a) => [a.investmentId, a.amount]) ?? []);
  const nextPriority = Math.max(0, ...d.goals.map((x) => x.priority)) + 1;

  const allocs = d.investments.length
    ? d.investments.map((i) => {
      const mine = current.get(i.id) ?? 0;
      const free = i.balance - i.reserved + mine;
      return `<div class="alloc-row">
        <label for="a-${esc(i.id)}">${esc(i.name)}<span class="alloc-free">${esc(i.institution)} · livre ${brl(free)}</span></label>
        <input id="a-${esc(i.id)}" data-investment="${esc(i.id)}" inputmode="decimal" placeholder="0,00" value="${mine ? moneyInput(mine) : ""}">
      </div>`;
    }).join("")
    : `<p class="muted small">Nenhum investimento sincronizado ainda.</p>`;

  return `<form class="form" id="goal-form" novalidate>
    <div class="field"><label for="f-name">Nome</label>
      <input id="f-name" name="name" maxlength="80" placeholder="Ex.: Entrada do apartamento" value="${esc(g?.name ?? "")}" required></div>
    <div class="field-row">
      <div class="field"><label for="f-target">Valor alvo</label>
        <input id="f-target" name="target" inputmode="decimal" placeholder="0,00" value="${g ? moneyInput(g.target) : ""}" required></div>
      <div class="field"><label for="f-deadline">Prazo</label>
        <input id="f-deadline" name="deadline" type="month" value="${esc(g?.deadline ?? "")}" required></div>
    </div>
    <fieldset class="field"><legend>Quanto dos investimentos já é desta meta?</legend>${allocs}
      <span class="hint">O mesmo dinheiro não pode contar em duas metas.</span></fieldset>
    <div class="field"><label for="f-priority">Prioridade</label>
      <input id="f-priority" name="priority" type="number" min="1" max="99" value="${g?.priority ?? nextPriority}">
      <span class="hint">1 recebe a sobra primeiro.</span></div>
    <p class="form-error" id="form-error" hidden></p>
    <button class="btn btn-primary btn-block" type="submit">${g ? "Salvar alterações" : "Criar meta"}</button>
  </form>`;
}

function readForm(f: HTMLFormElement): GoalInput {
  const fd = new FormData(f);
  const name = String(fd.get("name") ?? "").trim();
  const target = parseMoney(String(fd.get("target") ?? ""));
  const deadline = String(fd.get("deadline") ?? "");
  if (!name) throw new Error("Informe o nome.");
  if (!Number.isFinite(target) || target <= 0) throw new Error("Valor alvo inválido.");
  if (!/^\d{4}-\d{2}$/.test(deadline)) throw new Error("Informe o prazo.");

  const allocations = [...f.querySelectorAll<HTMLInputElement>("[data-investment]")]
    .filter((i) => i.value.trim())
    .map((i) => {
      const amount = parseMoney(i.value);
      if (!Number.isFinite(amount) || amount < 0) throw new Error("Valor reservado inválido.");
      return { investmentId: i.dataset.investment ?? "", amount };
    });

  return { name, target, deadline, priority: Math.max(1, Number(fd.get("priority")) || 1), allocations };
}

function openForm(g: GoalPlanDTO | null) {
  if (!data) return;
  const dialog = openModal(g ? "Editar meta" : "Nova meta", formHtml(data, g));
  const f = $<HTMLFormElement>("#goal-form", dialog);
  $("#f-name", dialog).focus();
  f.addEventListener("submit", async (event) => {
    event.preventDefault();
    const error = $("#form-error", dialog);
    error.hidden = true;
    try {
      const input = readForm(f);
      if (g) await api(`/goals/${g.id}`, "PUT", input);
      else await api("/goals", "POST", input);
      dialog.close();
      toast(g ? "Meta atualizada." : "Meta criada.");
      await load();
    } catch (err) {
      error.textContent = errorMessage(err);
      error.hidden = false;
    }
  });
}

function render() {
  if (!data) return;
  content.innerHTML = `
    <section class="grid grid-kpi" aria-label="Base do plano">
      <div class="card kpi"><span class="kpi-label">Sobra média mensal</span>
        <span class="kpi-value money ${data.surplusAverage < 0 ? "delta-down" : ""}">${brl(data.surplusAverage)}</span>
        <span class="kpi-foot">Renda − gastos (média de 3 meses)</span></div>
      <div class="card kpi"><span class="kpi-label">Investido</span>
        <span class="kpi-value money">${brl(data.invested)}</span><span class="kpi-foot">Atualizado pelo Pluggy</span></div>
      <div class="card kpi"><span class="kpi-label">Reservado em metas</span>
        <span class="kpi-value money">${brl(data.reserved)}</span><span class="kpi-foot">Livre: ${brl(data.free)}</span></div>
    </section>
    <div class="section">
      ${data.goals.length ? data.goals.map(goalCard).join("") : `<div class="empty">Nenhuma meta ainda. Clique em <strong>Criar meta</strong>.</div>`}
    </div>`;
}

async function load() {
  try {
    data = await api<GoalsDTO>("/goals");
    render();
  } catch (err) {
    content.innerHTML = `<div class="empty">${esc(errorMessage(err))}</div>`;
  }
}

content.addEventListener("click", async (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>("[data-edit],[data-delete]");
  if (!el || !data) return;
  if (el.dataset.edit) return openForm(data.goals.find((g) => g.id === Number(el.dataset.edit)) ?? null);

  const goal = data.goals.find((g) => g.id === Number(el.dataset.delete));
  if (!goal || !confirm(`Excluir a meta “${goal.name}”? O dinheiro reservado volta a ficar livre.`)) return;
  try {
    await api(`/goals/${goal.id}`, "DELETE");
    toast("Meta excluída.");
    await load();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
});

content.addEventListener("change", async (event) => {
  const box = (event.target as HTMLElement).closest<HTMLInputElement>("[data-check]");
  if (!box) return;
  box.disabled = true;
  try {
    await api(`/goals/${box.dataset.check}/checks`, "PUT", { month: box.dataset.month, done: box.checked });
    await load();
  } catch (err) {
    box.checked = !box.checked;
    box.disabled = false;
    toast(errorMessage(err), "error");
  }
});

const NEW_GOAL = '<button class="btn btn-primary" type="button" id="new-goal">+ Criar meta</button>';
void initShell({ page: "metas", actions: NEW_GOAL, onSynced: load });
$("#new-goal").addEventListener("click", () => openForm(null));
void load();

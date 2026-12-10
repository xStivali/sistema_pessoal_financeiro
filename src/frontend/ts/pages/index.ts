// Visão geral: faturas dos cartões, contas fixas e histórico de faturas.

import type { CardDTO, CardHistoryDTO, CardTransactionsDTO, EntryDTO, EntryInput, MonthPurchasesDTO, SummaryDTO } from "../../../shared/types";
import { api } from "../lib/api";
import { renderBillChart } from "../lib/chart";
import { bankColors, FIXED_COLOR } from "../lib/colors";
import { $, bankLogo, bars, errorMessage, esc, openModal, toast } from "../lib/dom";
import { brl, dayMonth, monthLabel, moneyInput, parseMoney } from "../lib/format";
import { renderGraph, type GraphGroup } from "../lib/graph";
import { getMonth, initShell } from "../lib/shell";

const content = $("#content");
let summary: SummaryDTO | null = null;

const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

// Cartões

function cardBadge(c: CardDTO) {
  if (c.status === "open") return `<span class="badge badge-info">Aberta</span>`;
  if (c.dueDate === today()) return `<span class="badge badge-warning">Vence hoje</span>`;
  return `<span class="badge">Fechada</span>`;
}

function cardTile(c: CardDTO) {
  const approx = c.estimated ? "~" : "";
  const close = c.closeDate ? `<span>Fecha <strong>${approx}${dayMonth(c.closeDate)}</strong></span>` : "";
  const due = c.dueDate ? `<span>Vence <strong>${approx}${dayMonth(c.dueDate)}</strong></span>` : "";
  return `<button type="button" class="card tile tile-btn" data-card="${esc(c.itemId)}" aria-label="Ver compras do cartão ${esc(c.name)}">
    <span class="tile-head"><span class="tile-name">${bankLogo(c.name)}${esc(c.name)}</span>${cardBadge(c)}</span>
    <span class="tile-value money">${brl(c.amount)}</span>
    <span class="tile-foot">${close}${due}</span>
  </button>`;
}

function cardsStrip(s: SummaryDTO) {
  if (!s.cards.length) return `<div class="empty">Nenhum cartão sincronizado ainda. Clique em <strong>Atualizar</strong>.</div>`;
  const dues = s.cards.flatMap((c) => (c.dueDate ? [c.dueDate] : [])).sort();
  return `<section class="strip" aria-labelledby="t-cartoes">
    <div class="section-head"><h2 class="strip-title" id="t-cartoes">Cartão de crédito</h2><span class="muted small">Clique no cartão para ver as compras</span></div>
    <div class="grid grid-cards">
      ${s.cards.map(cardTile).join("")}
      <div class="card tile tile-total">
        <div class="tile-head"><span class="tile-name">Total</span></div>
        <span class="tile-value money">${brl(s.cardsTotal)}</span>
        <span class="tile-foot">${dues[0] ? `<span>Próximo vencimento <strong>${dayMonth(dues[0])}</strong></span>` : ""}</span>
      </div>
    </div>
  </section>`;
}

function purchasesView(d: CardTransactionsDTO, byCategory: boolean) {
  if (!d.transactions.length) return `<p class="muted small">Nenhuma compra neste mês.</p>`;
  if (byCategory) return bars(d.categories, d.total, "do cartão");
  return `<div class="table-wrap"><table>
    <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th></tr></thead>
    <tbody>${d.transactions.map((t) => `<tr><td>${dayMonth(t.date)}</td><td>${esc(t.description)}</td><td>${esc(t.category)}</td><td class="num money">${brl(t.amount)}</td></tr>`).join("")}</tbody>
  </table></div>`;
}

async function openCard(itemId: string) {
  const card = summary?.cards.find((c) => c.itemId === itemId);
  const month = getMonth();
  const dialog = openModal(`${bankLogo(card?.name ?? "")}<span>${esc(card?.name ?? "Cartão")} · compras de ${esc(monthLabel(month).toLowerCase())}</span>`,
    `<p class="muted">Carregando…</p>`, true);
  const body = $(".modal-body", dialog);
  try {
    const d = await api<CardTransactionsDTO>(`/cards/${encodeURIComponent(itemId)}/transactions?month=${month}`);
    let byCategory = false;
    const draw = () => {
      body.innerHTML = `<div class="modal-summary">
          <span><strong class="money">${brl(d.total)}</strong> <span class="muted small">em ${d.transactions.length} compras</span></span>
          ${d.transactions.length ? `<button class="btn btn-sm" type="button" data-toggle>${byCategory ? "Ver compras" : "Ver por categoria"}</button>` : ""}
        </div>
        ${purchasesView(d, byCategory)}`;
    };
    draw();
    body.addEventListener("click", (event) => {
      if (!(event.target as HTMLElement).closest("[data-toggle]")) return;
      byCategory = !byCategory;
      draw();
    });
  } catch (err) {
    body.innerHTML = `<p class="form-error">${esc(errorMessage(err))}</p>`;
  }
}

// Contas fixas

function fixedTile(e: EntryDTO) {
  const where = esc(fixedWhere(e));
  const action = e.locked
    ? `<span class="lock" title="Valor travado">${LOCK}</span>`
    : `<button class="icon-btn" data-edit-amount="${e.id}" title="Editar valor" aria-label="Editar valor de ${esc(e.name)}">${PENCIL}</button>`;
  return `<div class="card tile${e.paid ? " is-paid" : ""}" data-entry="${e.id}">
    <div class="tile-head"><span class="tile-name">${esc(e.name)}${e.paid ? '<span class="badge badge-good">Pago</span>' : ""}</span>${action}</div>
    <span class="tile-value money" data-amount>${brl(e.amount)}</span>
    <span class="tile-foot">${e.dueDay ? `<span>Dia ${e.dueDay}</span>` : ""}<span>${where}</span></span>
  </div>`;
}

function fixedStrip(s: SummaryDTO) {
  const bills = [...s.bills].sort((a, b) => a.id - b.id);
  const total = bills.reduce((sum, e) => sum + e.amount, 0);
  return `<section class="strip" aria-labelledby="t-fixas">
    <div class="section-head"><h2 class="strip-title" id="t-fixas">Contas fixas</h2><button class="link-btn" type="button" data-new-bill>+ Nova conta</button></div>
    ${bills.length ? `<div class="grid grid-cards">
      ${bills.map(fixedTile).join("")}
      <div class="card tile tile-total">
        <div class="tile-head"><span class="tile-name">Total</span></div>
        <span class="tile-value money">${brl(total)}</span>
        <span class="tile-foot"><span>${bills.length} contas</span></span>
      </div>
    </div>` : `<div class="empty">Nenhuma conta fixa ainda.</div>`}
  </section>`;
}

function startEdit(id: number) {
  const entry = summary?.bills.find((e) => e.id === id);
  const tile = content.querySelector<HTMLElement>(`[data-entry="${id}"]`);
  if (!entry || !tile) return;
  $("[data-amount]", tile).outerHTML = `<form class="amount-edit" data-amount-form="${id}">
    <input name="amount" inputmode="decimal" value="${moneyInput(entry.amount)}" aria-label="Novo valor">
    <button class="btn btn-sm btn-primary" type="submit">OK</button>
    <button class="btn btn-sm btn-ghost" type="button" data-cancel-edit aria-label="Cancelar">✕</button>
  </form>
  <button class="link-btn danger" type="button" data-delete-bill="${id}">Excluir conta</button>`;
  const input = $<HTMLInputElement>("input", tile);
  input.focus();
  input.select();
}

function newBill() {
  const banks = summary?.cards ?? [];
  const dialog = openModal("Nova conta fixa", `<form class="form" id="bill-form" novalidate>
    <div class="field"><label for="b-name">Nome</label><input id="b-name" name="name" maxlength="80" placeholder="Ex.: Academia" required></div>
    <div class="field-row">
      <div class="field"><label for="b-amount">Valor</label><input id="b-amount" name="amount" inputmode="decimal" placeholder="0,00" required></div>
      <div class="field"><label for="b-day">Dia do vencimento</label><input id="b-day" name="dueDay" type="number" min="1" max="31" placeholder="Opcional"></div>
    </div>
    <div class="field"><label for="b-bank">Pago por</label><select id="b-bank" name="paidBy">
      <option value="">Fora de banco</option>${banks.map((b) => `<option value="${esc(b.itemId)}">${esc(b.name)}</option>`).join("")}
    </select></div>
    <label class="check"><input type="checkbox" name="locked"> Valor travado (não editável na visão geral)</label>
    <p class="form-error" hidden></p>
    <button class="btn btn-primary btn-block" type="submit">Adicionar</button>
  </form>`);
  const form = $<HTMLFormElement>("#bill-form", dialog);
  $("#b-name", dialog).focus();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const error = $(".form-error", form);
    const name = String(fd.get("name") ?? "").trim();
    const amount = parseMoney(String(fd.get("amount") ?? ""));
    const day = Number(fd.get("dueDay"));
    if (!name || !Number.isFinite(amount) || amount < 0) {
      error.textContent = "Informe o nome e um valor válido.";
      error.hidden = false;
      return;
    }
    const input: EntryInput = {
      kind: "expense", name, amount, category: "Outros", recurring: true, month: null,
      dueDay: Number.isInteger(day) && day >= 1 && day <= 31 ? day : null,
      paidByItemId: String(fd.get("paidBy") ?? "") || null,
      locked: fd.get("locked") === "on",
    };
    try {
      await api("/entries", "POST", input);
      dialog.close();
      toast("Conta adicionada.");
      await load();
    } catch (err) {
      error.textContent = errorMessage(err);
      error.hidden = false;
    }
  });
}

// Mapa das compras e total a pagar

const fixedWhere = (e: EntryDTO) => (e.paidByName ? `pago pelo ${e.paidByName}` : "fora de banco");

function payPanel(s: SummaryDTO) {
  const { next } = s;
  const colors = new Map(s.cards.map((c, i) => [c.itemId, bankColors(s.cards.map((x) => x.name))[i]!]));
  const fixed = next.bills.reduce((sum, e) => sum + e.amount, 0);
  const due = (c: CardDTO) => (c.dueDate ? `vence ${c.estimated ? "~" : ""}${dayMonth(c.dueDate)}` : "");
  const parts = [
    ...next.cards.map((c) => ({ name: c.name, amount: c.amount, color: colors.get(c.itemId)!, note: `${due(c)}${c.status === "open" ? " · fatura aberta, pode aumentar" : ""}` })),
    { name: "Contas fixas", amount: fixed, color: FIXED_COLOR, note: `${next.bills.length} contas` },
  ];
  const share = (n: number) => (next.total > 0 ? Math.round((n / next.total) * 100) : 0);
  return `<section class="card pay-card" aria-labelledby="t-pagar">
    <h2 class="kpi-label" id="t-pagar">A pagar em ${esc(monthLabel(next.month).toLowerCase())}</h2>
    <span class="pay-value money">${brl(next.total)}</span>
    <span class="muted small">Faturas que vencem no mês que vem + contas fixas</span>
    <div class="pay-bar" role="img" aria-label="Divisão do total por banco">
      ${parts.filter((p) => p.amount > 0).map((p) => `<span style="flex:${p.amount};background:${p.color}" title="${esc(p.name)} · ${brl(p.amount)}"></span>`).join("")}
    </div>
    <ul class="pay-list">${parts.map((p) => `<li>
      <span class="pay-dot" style="background:${p.color}"></span>
      <span class="pay-name">${esc(p.name)}<span class="muted small">${esc(p.note)}</span></span>
      <span class="money">${brl(p.amount)}</span>
      <span class="muted small pay-share">${share(p.amount)}%</span>
    </li>`).join("")}
    ${next.outside.map((c) => `<li class="pay-outside">
      <span class="pay-dot" style="background:${colors.get(c.itemId)}"></span>
      <span class="pay-name">${esc(c.name)}<span class="muted small">${esc(due(c))} · fora do total</span></span>
      <span class="money">${brl(c.amount)}</span>
      <span class="muted small pay-share">—</span>
    </li>`).join("")}</ul>
  </section>`;
}

async function loadMap(s: SummaryDTO) {
  const root = content.querySelector<HTMLElement>("#purchase-map");
  if (!root) return;
  try {
    const data = await api<MonthPurchasesDTO>(`/cards/purchases?month=${s.month}`);
    const colors = bankColors(data.groups.map((g) => g.name));
    const groups: GraphGroup[] = [
      ...data.groups.map((g, i) => ({
        id: g.itemId, name: g.name, color: colors[i]!, total: brl(g.total),
        items: g.transactions.map((t) => ({ id: t.id, label: t.description, amount: t.amount, detail: `${brl(t.amount)} · ${dayMonth(t.date)} · ${t.category}` })),
      })),
      {
        id: "fixed", name: "Contas fixas", color: FIXED_COLOR, total: brl(s.bills.reduce((sum, e) => sum + e.amount, 0)),
        items: s.bills.map((e) => ({ id: `bill:${e.id}`, label: e.name, amount: e.amount, detail: `${brl(e.amount)} · ${fixedWhere(e)}` })),
      },
    ];
    renderGraph(root, monthLabel(s.month).split(" ")[0] ?? s.month, groups, (id) => { if (id !== "fixed") void openCard(id); });
  } catch (err) {
    root.innerHTML = `<p class="muted small">${esc(errorMessage(err))}</p>`;
  }
}

// Página

function render(s: SummaryDTO) {
  summary = s;
  content.innerHTML = `
    ${cardsStrip(s)}
    ${fixedStrip(s)}
    <div class="grid grid-2 section map-row">
      <section class="card" aria-labelledby="t-mapa">
        <div class="section-head"><h2 id="t-mapa">Compras de ${esc(monthLabel(s.month).toLowerCase())}</h2><span class="muted small">Arraste os pontos · clique no banco para ver a lista</span></div>
        <div id="purchase-map" class="graph-wrap"><p class="muted small">Carregando…</p></div>
      </section>
      ${payPanel(s)}
    </div>
    <section class="section card" aria-labelledby="t-historico">
      <div class="section-head"><h2 id="t-historico">Faturas por mês</h2><span class="muted small">Valor total de cada fatura, pelo mês de vencimento</span></div>
      <div id="bill-chart"><p class="muted small">Carregando…</p></div>
    </section>`;
  void loadMap(s);
  void loadChart();
}

async function loadChart() {
  const root = content.querySelector<HTMLElement>("#bill-chart");
  if (!root) return;
  try {
    renderBillChart(root, await api<CardHistoryDTO>("/cards/history"));
  } catch (err) {
    root.innerHTML = `<p class="muted small">${esc(errorMessage(err))}</p>`;
  }
}

async function load(month = getMonth()) {
  try {
    render(await api<SummaryDTO>(`/summary?month=${month}`));
  } catch (err) {
    content.innerHTML = `<div class="empty">${esc(errorMessage(err))}</div>`;
  }
}

content.addEventListener("submit", async (event) => {
  const form = (event.target as HTMLElement).closest<HTMLFormElement>("[data-amount-form]");
  if (!form) return;
  event.preventDefault();
  const amount = parseMoney($<HTMLInputElement>("input", form).value);
  if (!Number.isFinite(amount) || amount < 0) return toast("Valor inválido.", "error");
  try {
    await api(`/entries/${form.dataset.amountForm}/amount`, "PUT", { amount });
    toast("Valor atualizado.");
    await load();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
});

content.addEventListener("click", async (event) => {
  const target = event.target as HTMLElement;
  const card = target.closest<HTMLElement>("[data-card]");
  if (card) return void openCard(card.dataset.card ?? "");
  const edit = target.closest<HTMLElement>("[data-edit-amount]");
  if (edit) return startEdit(Number(edit.dataset.editAmount));
  if (target.closest("[data-cancel-edit]") && summary) return render(summary);
  if (target.closest("[data-new-bill]")) return newBill();

  const del = target.closest<HTMLElement>("[data-delete-bill]");
  if (!del) return;
  const entry = summary?.bills.find((e) => e.id === Number(del.dataset.deleteBill));
  if (!entry || !confirm(`Excluir a conta “${entry.name}”?`)) return;
  try {
    await api(`/entries/${entry.id}`, "DELETE");
    toast("Conta excluída.");
    await load();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
});

void initShell({ page: "index", withMonth: true, onMonthChange: load, onSynced: () => load() });
void load();

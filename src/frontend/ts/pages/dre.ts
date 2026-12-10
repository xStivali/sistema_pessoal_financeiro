// DRE do mês: salário − faturas de cartão − contas fixas, com check-list do que já foi pago.

import type { DreDTO, DreLine } from "../../../shared/types";
import { api } from "../lib/api";
import { $, bankLogo, errorMessage, esc, toast } from "../lib/dom";
import { brl, monthLabel, moneyInput, parseMoney } from "../lib/format";
import { getMonth, initShell } from "../lib/shell";

const content = $("#content");
let current: DreDTO | null = null;

const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

function resultClass(n: number) {
  return n < 0 ? "delta-down" : "delta-up";
}

function resultLabel(n: number) {
  return n < 0 ? "▼ Falta" : "▲ Sobra";
}

function status(l: DreLine) {
  const title = l.auto ? "Pagamento identificado pelo banco" : l.paid ? "Pago" : "A pagar";
  return `<label class="dre-status" title="${title}">
    <input type="checkbox" class="check-box" data-line="${esc(l.id)}"${l.paid ? " checked" : ""}${l.auto ? " disabled" : ""} aria-label="${esc(l.name)} pago">
    <span class="small ${l.paid ? "delta-up" : "muted"}">${l.paid ? "Pago" : "A pagar"}</span>
  </label>`;
}

function line(l: DreLine, sign: "+" | "−", opts: { logo?: boolean; check?: boolean } = {}) {
  return `<tr${opts.check && l.paid ? ' class="is-paid"' : ""}>
    <td><span class="dre-name">${opts.logo ? bankLogo(l.name) : ""}<span>${esc(l.name)}${l.note ? `<span class="muted small">${esc(l.note)}</span>` : ""}</span></span></td>
    <td class="num money">${sign} ${brl(l.amount)}</td>
    <td class="num">${opts.check ? status(l) : ""}</td>
  </tr>`;
}

function group(title: string, total: number, sign: "+" | "−", lines: DreLine[] = []) {
  const paid = lines.filter((l) => l.paid).length;
  return `<tr class="dre-group"><th scope="rowgroup">${title}</th><th class="num money">${sign} ${brl(total)}</th>
    <th class="num">${lines.length ? `${paid}/${lines.length} pagos` : ""}</th></tr>`;
}

function render(d: DreDTO) {
  current = d;
  content.innerHTML = `
    <section class="grid grid-cards" aria-label="Resumo">
      <div class="card tile" id="income-tile">
        <div class="tile-head"><span class="tile-name">Renda</span>
          <button class="icon-btn" type="button" data-edit-salary title="Editar salário" aria-label="Editar salário">${PENCIL}</button></div>
        <span class="tile-value money" data-amount>${brl(d.incomeTotal)}</span>
        <span class="tile-foot"><span>Salário ${d.salary === null ? "não informado" : brl(d.salary)}</span><span>${esc(monthLabel(d.month))}</span></span></div>
      <div class="card tile"><span class="tile-name">Despesas a pagar</span><span class="tile-value money">${brl(d.remaining)}</span>
        <span class="tile-foot"><span>Pago ${brl(d.paidTotal)} de ${brl(d.expenses)}</span></span></div>
      <div class="card tile tile-total"><span class="tile-name">Resultado</span>
        ${d.allPaid
          ? `<span class="tile-value delta-up">✓ Tudo pago</span>
             <span class="tile-foot"><span>Resultado <strong class="${resultClass(d.result)}">${brl(d.result)}</strong></span></span>`
          : `<span class="tile-value money ${resultClass(d.result)}">${brl(d.result)}</span>
             <span class="tile-foot"><span class="${resultClass(d.result)}">${resultLabel(d.result)}</span></span>`}</div>
    </section>

    <section class="section card" aria-labelledby="t-dre">
      <div class="section-head"><h2 id="t-dre">Demonstrativo de ${esc(monthLabel(d.month).toLowerCase())}</h2></div>
      <div class="table-wrap"><table class="dre-table">
        <thead><tr><th>Item</th><th class="num">Valor</th><th class="num dre-status-col">Status</th></tr></thead>
        <tbody>
          ${group("Cartões de crédito", d.cardsTotal, "−", d.cards)}
          ${d.cards.length ? d.cards.map((l) => line(l, "−", { logo: true, check: true })).join("") : `<tr><td colspan="3" class="muted small">Nenhuma fatura vence neste mês.</td></tr>`}
        </tbody>
        <tbody>
          ${group("Contas fixas", d.billsTotal, "−", d.bills)}
          ${d.bills.length ? d.bills.map((l) => line(l, "−", { check: true })).join("") : `<tr><td colspan="3" class="muted small">Nenhuma conta fixa.</td></tr>`}
        </tbody>
        <tfoot><tr class="dre-result"><td>Total de despesas</td>
          <td class="num money">− ${brl(d.expenses)}</td>
          <td class="num">${d.allPaid ? '<span class="small delta-up">✓ Tudo pago</span>' : `<span class="small muted">Falta ${brl(d.remaining)}</span>`}</td></tr></tfoot>
      </table></div>
      <p class="muted small" style="margin-top:12px">Cartões entram pelo mês de vencimento da fatura. Fatura que ainda não fechou aparece com o valor parcial.</p>
    </section>`;
}

async function load(month = getMonth()) {
  try {
    render(await api<DreDTO>(`/dre?month=${month}`));
  } catch (err) {
    content.innerHTML = `<div class="empty">${esc(errorMessage(err))}</div>`;
  }
}

function editSalary() {
  const tile = content.querySelector<HTMLElement>("#income-tile");
  if (!tile || !current) return;
  $("[data-amount]", tile).outerHTML = `<form class="amount-edit" id="salary-form">
    <input id="salary" name="salary" inputmode="decimal" placeholder="0,00" value="${current.salary === null ? "" : moneyInput(current.salary)}" aria-label="Salário">
    <button class="btn btn-sm btn-primary" type="submit">OK</button>
    <button class="btn btn-sm btn-ghost" type="button" data-cancel-salary aria-label="Cancelar">✕</button>
  </form>`;
  const input = $<HTMLInputElement>("#salary", tile);
  input.focus();
  input.select();
}

content.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (target.closest("[data-edit-salary]")) return editSalary();
  if (target.closest("[data-cancel-salary]") && current) render(current);
});

content.addEventListener("submit", async (event) => {
  if ((event.target as HTMLElement).id !== "salary-form") return;
  event.preventDefault();
  const amount = parseMoney($<HTMLInputElement>("#salary").value);
  if (!Number.isFinite(amount) || amount < 0) return toast("Valor inválido.", "error");
  try {
    await api("/dre/salary", "PUT", { amount });
    toast("Salário salvo.");
    await load();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
});

content.addEventListener("change", async (event) => {
  const box = (event.target as HTMLElement).closest<HTMLInputElement>("[data-line]");
  if (!box) return;
  box.disabled = true;
  try {
    await api("/dre/checks", "PUT", { month: getMonth(), lineId: box.dataset.line, paid: box.checked });
    await load();
  } catch (err) {
    box.checked = !box.checked;
    box.disabled = false;
    toast(errorMessage(err), "error");
  }
});

void initShell({ page: "dre", withMonth: true, onMonthChange: load, onSynced: () => load() });
void load();

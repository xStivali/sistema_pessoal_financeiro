// DRE: salário do mês − o que vence no mês seguinte, conta por conta.

import type { DreDTO, DreLine } from "../../../shared/types";
import { api } from "../lib/api";
import { $, bankLogo, errorMessage, esc, toast } from "../lib/dom";
import { brl, dayMonth, monthLabel, moneyInput, parseMoney } from "../lib/format";
import { getMonth, initShell } from "../lib/shell";

const content = $("#content");
let current: DreDTO | null = null;

const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

const tone = (n: number) => (n < 0 ? "delta-down" : "delta-up");
const monthName = (month: string) => (monthLabel(month).split(" ")[0] ?? month).toLowerCase();

function row(l: DreLine) {
  return `<tr>
    <td><span class="dre-name">${l.kind === "card" ? bankLogo(l.name) : ""}<span>${esc(l.name)}<span class="muted small">${esc(l.note)}</span></span></span></td>
    <td class="num muted">${l.dueDate ? dayMonth(l.dueDate) : "—"}</td>
    <td class="num money">${brl(l.before)}</td>
    <td class="num money">− ${brl(l.amount)}</td>
    <td class="num money ${l.after < 0 ? "delta-down" : ""}">${brl(l.after)}</td>
  </tr>`;
}

function render(d: DreDTO) {
  current = d;
  const salaryMonth = monthName(d.month);
  const payMonth = monthName(d.payMonth);
  const salary = d.salary ?? 0;
  content.innerHTML = `
    <section class="grid grid-cards" aria-label="Resumo">
      <div class="card tile" id="income-tile">
        <div class="tile-head"><span class="tile-name">Salário</span>
          <button class="icon-btn" type="button" data-edit-salary title="Editar salário" aria-label="Editar salário">${PENCIL}</button></div>
        <span class="tile-value money" data-amount>${d.salary === null ? "Não informado" : brl(d.salary)}</span>
        <span class="tile-foot"><span>${esc(monthLabel(d.month))}</span></span></div>
      <div class="card tile"><span class="tile-name">A pagar em ${esc(payMonth)}</span><span class="tile-value money">${brl(d.total)}</span>
        <span class="tile-foot"><span>${d.lines.length} ${d.lines.length === 1 ? "conta" : "contas"}</span></span></div>
      <div class="card tile tile-total"><span class="tile-name">${d.result < 0 ? "Falta" : "Sobra"}</span>
        <span class="tile-value money ${tone(d.result)}">${brl(d.result)}</span>
        <span class="tile-foot"><span>Salário − contas de ${esc(payMonth)}</span></span></div>
    </section>

    <section class="section card" aria-labelledby="t-dre">
      <div class="section-head"><h2 id="t-dre">Salário de ${esc(salaryMonth)} − contas de ${esc(payMonth)}</h2></div>
      <div class="table-wrap"><table class="dre-table">
        <thead><tr><th>Conta</th><th class="num">Vence</th><th class="num">Saldo</th><th class="num">Valor</th><th class="num">Resta</th></tr></thead>
        <tbody>
          <tr class="dre-start">
            <td>Salário${d.salary === null ? '<span class="muted small">Cadastre no card acima</span>' : ""}</td>
            <td class="num muted">—</td><td class="num muted">—</td>
            <td class="num money">+ ${brl(salary)}</td>
            <td class="num money">${brl(salary)}</td>
          </tr>
          ${d.lines.length ? d.lines.map(row).join("") : `<tr><td colspan="5" class="muted small">Nada vence em ${esc(payMonth)}.</td></tr>`}
        </tbody>
        <tfoot><tr class="dre-result">
          <td colspan="3">${d.result < 0 ? "Falta" : "Sobra"}</td>
          <td class="num money">− ${brl(d.total)}</td>
          <td class="num money ${tone(d.result)}">${brl(d.result)}</td>
        </tr></tfoot>
      </table></div>
      <p class="muted small" style="margin-top:12px">Faturas entram pelo mês de vencimento. Fatura ainda aberta é estimada pelo saldo do cartão e pode aumentar até fechar.</p>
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

void initShell({ page: "dre", withMonth: true, onMonthChange: load, onSynced: () => load() });
void load();

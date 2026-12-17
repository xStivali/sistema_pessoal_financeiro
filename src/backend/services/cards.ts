// Fatura atual de cada cartão: a fechada ainda não paga, ou a aberta (saldo menos parcelas futuras).

import { and, eq, ilike, inArray, isNotNull, or } from "drizzle-orm";
import type { Month } from "../../shared/month.js";
import type { CardDTO, CardHistoryDTO } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { env } from "../env.js";
import { round2 } from "./money.js";

const { accounts, cardBills, cardPayments, transactions } = schema;

export interface BillRow {
  dueDate: string;
  closeDate: string | null;
  total: number;
  paid: number;
}

export type BillPick =
  | { kind: "closed"; bill: BillRow }
  | { kind: "open"; after: string | null; closeDate: string | null; dueDate: string | null; outstanding: number };

/** Mesmo dia N meses depois, limitado ao fim do mês ("2026-01-31" + 1 → "2026-02-28"). */
export function addMonthsToDate(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + n;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/**
 * Fatura a mostrar: a fechada que ainda não venceu nem foi paga; senão a próxima, aberta.
 * paidMonths: meses de vencimento marcados como pagos no check-list do DRE.
 */
export function pickBill(bills: BillRow[], today: string, paidMonths: Set<string> = new Set()): BillPick {
  const latest = [...bills].sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
  const marked = !!latest && paidMonths.has(latest.dueDate.slice(0, 7));
  if (latest && !marked && latest.dueDate >= today && latest.total > 0 && latest.paid < latest.total - 0.01) {
    return { kind: "closed", bill: latest };
  }
  if (!latest) return { kind: "open", after: null, closeDate: null, dueDate: null, outstanding: 0 };
  // Paga no check-list, mas o banco ainda não registrou: o saldo do cartão ainda inclui a fatura inteira.
  // (Usa o total, não "total − pago": no BB o pagamento informado é o da fatura anterior.)
  const outstanding = marked ? latest.total : 0;

  let closeDate = latest.closeDate ? addMonthsToDate(latest.closeDate, 1) : null;
  let dueDate = addMonthsToDate(latest.dueDate, 1);
  while (closeDate && closeDate < today) {
    closeDate = addMonthsToDate(closeDate, 1);
    dueDate = addMonthsToDate(dueDate, 1);
  }
  return { kind: "open", after: latest.closeDate ?? latest.dueDate, closeDate, dueDate, outstanding };
}

export interface InstallmentRow {
  date: string;
  description: string;
  amount: number;
  installment: number | null;
  installments: number | null;
  purchaseDate: string | null;
}

const PARC = /PARC\s*(\d{1,2})\/(\d{1,2})/i;

/** Parcela n de N: pelos dados do Pluggy ou, sem eles, pelo "PARC 06/12" da descrição. */
function installmentOf(r: InstallmentRow): [number, number] | null {
  if (r.installment && r.installments) return [r.installment, r.installments];
  const m = PARC.exec(r.description);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Parcelas que ainda vão cair depois da fatura aberta (o saldo do Pluggy já as inclui).
 * until: fechamento da fatura aberta. O Nubank já lista as parcelas futuras com data futura;
 * essas linhas não são "a última parcela lançada" e entram na contagem do que falta.
 * A anuidade parcelada não reserva limite: o saldo do cartão não inclui as parcelas futuras dela.
 */
export function futureInstallments(rows: InstallmentRow[], after: string | null, until: string | null = null): number {
  const latest = new Map<string, { row: InstallmentRow; n: number; of: number }>();
  for (const r of rows) {
    if (until && r.date > until) continue;
    if (/ANUIDADE/i.test(r.description)) continue;
    const parc = installmentOf(r);
    if (!parc) continue;
    const [n, of] = parc;
    const key = `${r.purchaseDate ?? ""}|${of}|${r.description.replace(/[\d/\s]+/g, "").toLowerCase()}`;
    const current = latest.get(key);
    if (!current || n > current.n) latest.set(key, { row: r, n, of });
  }
  let total = 0;
  for (const { row: r, n, of } of latest.values()) {
    const inOpenBill = !after || r.date > after;
    const remaining = of - n - (inOpenBill ? 0 : 1);
    if (remaining > 0) total += remaining * r.amount;
  }
  return round2(total);
}

export async function getCards(today: string): Promise<CardDTO[]> {
  const cardAccounts = await db().select().from(accounts).where(inArray(accounts.type, ["CREDIT"]));
  if (!cardAccounts.length) return [];
  const ids = cardAccounts.map((a) => a.id);

  const [bills, marks] = await Promise.all([
    db().select().from(cardBills).where(inArray(cardBills.accountId, ids)),
    db().select().from(cardPayments),
  ]);
  const paidMonths = (itemId: string) => new Set(marks.filter((m) => m.itemId === itemId).map((m) => m.month));
  const picks = new Map(cardAccounts.map((a) => [a.id, pickBill(bills.filter((b) => b.accountId === a.id), today, paidMonths(a.itemId))]));

  const [parcels, credits] = await Promise.all([
    db().select().from(transactions).where(and(
      inArray(transactions.accountId, ids),
      eq(transactions.direction, "DEBIT"),
      or(isNotNull(transactions.installments), ilike(transactions.description, "%PARC%")),
    )),
    db().select({ accountId: transactions.accountId, date: transactions.date, amount: transactions.amount })
      .from(transactions).where(and(inArray(transactions.accountId, ids), eq(transactions.direction, "CREDIT"))),
  ]);

  const order = env.pluggyItems.map((i) => i.id);
  const byItem = new Map<string, CardDTO & { main: number }>();

  for (const acc of cardAccounts) {
    const pick = picks.get(acc.id)!;
    let card: Omit<CardDTO, "itemId" | "name">;
    if (pick.kind === "closed") {
      card = { amount: pick.bill.total, paid: pick.bill.paid, status: "closed", closeDate: pick.bill.closeDate, dueDate: pick.bill.dueDate, estimated: false };
    } else {
      // Saldo do cartão = fatura aberta + parcelas futuras (+ o que falta da fatura marcada como paga)
      const future = futureInstallments(parcels.filter((t) => t.accountId === acc.id), pick.after, pick.closeDate ?? today);
      // Marcada como paga no check-list: o pagamento que o banco já lançou depois do fechamento já saiu do saldo
      const received = pick.outstanding > 0
        ? credits.filter((t) => t.accountId === acc.id && pick.after && t.date > pick.after).reduce((s, t) => s + t.amount, 0)
        : 0;
      const outstanding = Math.max(0, pick.outstanding - received);
      card = { amount: round2(Math.max(0, acc.balance - future - outstanding)), paid: 0, status: "open", closeDate: pick.closeDate, dueDate: pick.dueDate, estimated: true };
    }

    const current = byItem.get(acc.itemId);
    if (!current) {
      byItem.set(acc.itemId, { itemId: acc.itemId, name: acc.institution, ...card, main: card.amount });
      continue;
    }
    const total = round2(current.amount + card.amount);
    const takeDates = card.status === "closed" && current.status === "open" ? true : card.status === current.status && card.amount > current.main;
    const paid = round2(current.paid + card.paid);
    Object.assign(current, takeDates ? { ...card, main: card.amount } : {}, { amount: total, paid });
  }

  return [...byItem.values()]
    .map(({ main: _, ...c }) => c)
    .sort((a, b) => (order.indexOf(a.itemId) + 1 || 99) - (order.indexOf(b.itemId) + 1 || 99));
}

export interface MonthBill {
  total: number;
  paid: number;
  estimated: boolean;
  dueDate: string;
}

/** Total das faturas por banco e mês de vencimento; a fatura aberta entra como estimativa. */
export async function billsByMonth(today: string) {
  const cards = await getCards(today);
  const cardAccounts = await db().select({ id: accounts.id }).from(accounts).where(eq(accounts.type, "CREDIT"));
  const bills = cardAccounts.length
    ? await db().select().from(cardBills).where(inArray(cardBills.accountId, cardAccounts.map((a) => a.id)))
    : [];

  const byItem = new Map<string, Map<Month, MonthBill>>();
  const add = (itemId: string, dueDate: string, total: number, paid: number, estimated: boolean) => {
    const months = byItem.get(itemId) ?? new Map<Month, MonthBill>();
    const month = dueDate.slice(0, 7);
    const current = months.get(month);
    months.set(month, {
      total: round2((current?.total ?? 0) + total),
      paid: round2((current?.paid ?? 0) + paid),
      estimated: estimated || (current?.estimated ?? false),
      dueDate: current && current.dueDate < dueDate ? current.dueDate : dueDate,
    });
    byItem.set(itemId, months);
  };

  for (const b of bills) add(b.itemId, b.dueDate, b.total, b.paid, false);
  for (const c of cards) {
    if (c.status === "open" && c.dueDate && !byItem.get(c.itemId)?.has(c.dueDate.slice(0, 7))) {
      add(c.itemId, c.dueDate, c.amount, 0, true);
    }
  }
  return { banks: cards.map(({ itemId, name }) => ({ itemId, name })), byItem };
}

export async function getCardHistory(today: string, count = 12): Promise<CardHistoryDTO> {
  const { banks, byItem } = await billsByMonth(today);
  const all = [...new Set([...byItem.values()].flatMap((m) => [...m.keys()]))].sort();
  const months = all.slice(-count).map((month) => {
    const cells = banks.map((b) => byItem.get(b.itemId)?.get(month) ?? null);
    return { month, values: cells.map((c) => c?.total ?? null), estimated: cells.map((c) => c?.estimated ?? false) };
  });
  return { banks, months };
}

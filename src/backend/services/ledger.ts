// Leitura dos dados brutos: gastos dos bancos e lançamentos manuais.

import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { addMonths, monthRange, monthOf, type Month } from "../../shared/month.js";
import type { CategoryTotal, EntryDTO } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { isSpending, translateCategory } from "../pluggy/categories.js";
import { round2 } from "./plan.js";
import { internalTransfers } from "./transfers.js";

const { accounts, transactions, investments, entries, entryPayments, goalAllocations } = schema;

export const AVERAGE_MONTHS = 3;

export interface Spending {
  id: string;
  accountId: string;
  date: string;
  month: Month;
  description: string;
  amount: number;
  category: string;
  itemId: string;
  institution: string;
  accountName: string;
}

export type EntryRow = typeof entries.$inferSelect;

function addDays(isoDate: string, n: number): string {
  return new Date(Date.parse(isoDate) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Gastos dos bancos entre [from, to) — já sem transferências próprias, faturas e aplicações. */
export async function loadSpending(from: Month, to: Month): Promise<Spending[]> {
  const { start, end } = { start: addDays(monthRange(from).start, -3), end: addDays(monthRange(to).start, 3) };
  const rows = await db()
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      direction: transactions.direction,
      category: transactions.category,
      itemId: transactions.itemId,
      institution: accounts.institution,
      accountName: accounts.name,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(and(gte(transactions.date, start), lt(transactions.date, end)))
    .orderBy(desc(transactions.date));

  const internal = internalTransfers(rows);
  return rows
    .filter((r) => r.date >= monthRange(from).start && r.date < monthRange(to).start)
    .filter((r) => !internal.has(r.id) && isSpending(r.direction, r.category, r.description))
    .map(({ direction: _, ...r }) => ({ ...r, month: monthOf(r.date), category: translateCategory(r.category, r.description) }));
}

export async function loadEntries(): Promise<EntryRow[]> {
  return db().select().from(entries).orderBy(asc(entries.dueDay), asc(entries.name));
}

export async function loadPaidIds(month: Month): Promise<Set<number>> {
  const rows = await db().select({ id: entryPayments.entryId }).from(entryPayments).where(eq(entryPayments.month, month));
  return new Set(rows.map((r) => r.id));
}

export async function loadInstitutions(): Promise<Map<string, string>> {
  const rows = await db().selectDistinct({ itemId: accounts.itemId, name: accounts.institution }).from(accounts);
  const invRows = await db().selectDistinct({ itemId: investments.itemId, name: investments.institution }).from(investments);
  return new Map([...rows, ...invRows].map((r) => [r.itemId, r.name]));
}

export async function loadInvestments() {
  const [invs, allocs] = await Promise.all([
    db().select().from(investments).orderBy(desc(investments.balance)),
    db().select().from(goalAllocations),
  ]);
  const reservedBy = new Map<string, number>();
  for (const a of allocs) reservedBy.set(a.investmentId, (reservedBy.get(a.investmentId) ?? 0) + a.amount);
  return invs.map((i) => ({
    id: i.id, itemId: i.itemId, institution: i.institution, name: i.name, type: i.type,
    balance: i.balance, reserved: round2(reservedBy.get(i.id) ?? 0),
  }));
}

export function appliesTo(entry: EntryRow, month: Month): boolean {
  return entry.recurring ? entry.month === null || entry.month <= month : entry.month === month;
}

export function toEntryDTO(e: EntryRow, paid: Set<number>, institutions: Map<string, string>): EntryDTO {
  return {
    id: e.id,
    kind: e.kind,
    name: e.name,
    amount: e.amount,
    dueDay: e.dueDay,
    category: e.category,
    paidByItemId: e.paidByItemId,
    paidByName: e.paidByItemId ? institutions.get(e.paidByItemId) ?? "Banco removido" : null,
    recurring: e.recurring,
    locked: e.locked,
    month: e.month,
    paid: paid.has(e.id),
  };
}

export function sumBy<T>(list: T[], value: (item: T) => number): number {
  return round2(list.reduce((s, i) => s + value(i), 0));
}

export function groupByCategory(items: { category: string; amount: number }[], divisor = 1): CategoryTotal[] {
  const map = new Map<string, number>();
  for (const i of items) map.set(i.category, (map.get(i.category) ?? 0) + i.amount);
  return [...map].map(([category, total]) => ({ category, total: round2(total / divisor) }))
    .sort((a, b) => b.total - a.total);
}

/** Renda, gasto total e sobra de um mês. Contas pagas por banco conectado não somam de novo. */
export function monthTotals(month: Month, spending: Spending[], allEntries: EntryRow[]) {
  const active = allEntries.filter((e) => appliesTo(e, month));
  const income = sumBy(active.filter((e) => e.kind === "income"), (e) => e.amount);
  const offBank = active.filter((e) => e.kind === "expense" && !e.paidByItemId);
  const offBankTotal = sumBy(offBank, (e) => e.amount);
  const bankTotal = sumBy(spending.filter((s) => s.month === month), (s) => s.amount);
  const spent = round2(bankTotal + offBankTotal);
  return { income, offBank, offBankTotal, bankTotal, spent, surplus: round2(income - spent) };
}

/** Médias dos últimos meses completos (antes de `month`). */
export async function averages(month: Month) {
  const from = addMonths(month, -AVERAGE_MONTHS);
  const [spending, allEntries] = await Promise.all([loadSpending(from, month), loadEntries()]);
  const months = Array.from({ length: AVERAGE_MONTHS }, (_, i) => addMonths(from, i));
  const surplusAverage = round2(months.reduce((s, m) => s + monthTotals(m, spending, allEntries).surplus, 0) / AVERAGE_MONTHS);
  const categoryAverages = groupByCategory(spending, AVERAGE_MONTHS);
  return { surplusAverage, categoryAverages };
}

// Visão geral de um mês: totais, gastos por banco e por categoria.

import { addMonths, currentMonth, type Month } from "../../shared/month.js";
import { eq } from "drizzle-orm";
import type { BankSummary, CardTransactionsDTO, MonthPurchasesDTO, SummaryDTO, TransactionDTO } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { env } from "../env.js";
import { getCards } from "./cards.js";
import { getGoals } from "./goals.js";
import {
  appliesTo, groupByCategory, loadEntries, loadInstitutions, loadInvestments, loadPaidIds, loadSpending,
  monthTotals, sumBy, toEntryDTO, type Spending,
} from "./ledger.js";
import { round2 } from "./plan.js";
import { getState } from "./state.js";

const SUBTYPE_LABEL: Record<string, string> = {
  CREDIT_CARD: "Cartão de crédito",
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Poupança",
};

const RECENT = 5;

const share = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export function toTransactionDTO(s: Spending): TransactionDTO {
  return { id: s.id, date: s.date, description: s.description, category: s.category, amount: s.amount, accountName: s.accountName };
}

export async function getSummary(month: Month): Promise<SummaryDTO> {
  const today = new Date().toISOString().slice(0, 10);
  const [spending, allEntries, paid, institutions, invs, accountRows, goalsData, lastSync, cards] = await Promise.all([
    loadSpending(month, addMonths(month, 1)),
    loadEntries(),
    loadPaidIds(month),
    loadInstitutions(),
    loadInvestments(),
    db().select().from(schema.accounts),
    getGoals(),
    getState("last_sync"),
    getCards(today),
  ]);

  const totals = monthTotals(month, spending, allEntries);
  const dto = (e: (typeof allEntries)[number]) => toEntryDTO(e, paid, institutions);

  const banks: BankSummary[] = [...institutions].map(([itemId, name]) => {
    const own = spending.filter((s) => s.itemId === itemId);
    const bankInvs = invs.filter((i) => i.itemId === itemId);
    const kinds = new Set(accountRows.filter((a) => a.itemId === itemId).map((a) => SUBTYPE_LABEL[a.subtype ?? ""] ?? a.type));
    if (bankInvs.length) kinds.add("Investimentos");
    const spent = sumBy(own, (s) => s.amount);
    return {
      itemId,
      name,
      accounts: [...kinds].join(" · "),
      spent,
      share: share(spent, totals.spent),
      count: own.length,
      categories: groupByCategory(own),
      recent: own.slice(0, RECENT).map(toTransactionDTO),
      investments: bankInvs.map(({ itemId: _, ...i }) => i),
      invested: sumBy(bankInvs, (i) => i.balance),
    };
  }).sort((a, b) => b.spent - a.spent || b.invested - a.invested);

  const bills = allEntries.filter((e) => e.kind === "expense" && appliesTo(e, month)).map(dto);

  const nextMonth = addMonths(currentMonth(), 1);
  const nextCards = cards.filter((c) => c.dueDate?.slice(0, 7) === nextMonth);
  const nextBills = allEntries.filter((e) => e.kind === "expense" && appliesTo(e, nextMonth)).map(dto);

  const categories = groupByCategory([
    ...spending,
    ...totals.offBank.map((e) => ({ category: e.category, amount: e.amount })),
  ]);

  return {
    month,
    cards,
    cardsTotal: sumBy(cards, (c) => c.amount),
    income: totals.income,
    spent: totals.spent,
    surplus: totals.surplus,
    surplusPct: share(totals.surplus, totals.income),
    invested: goalsData.invested,
    reserved: goalsData.reserved,
    receivable: sumBy(allEntries.filter((e) => e.kind === "receivable"), (e) => e.amount),
    banks,
    offBank: { total: totals.offBankTotal, share: share(totals.offBankTotal, totals.spent), entries: totals.offBank.map(dto) },
    categories,
    bills,
    next: {
      month: nextMonth,
      cards: nextCards,
      bills: nextBills,
      total: round2(sumBy(nextCards, (c) => c.amount) + sumBy(nextBills, (e) => e.amount)),
      outside: cards.filter((c) => !nextCards.includes(c)),
    },
    goals: goalsData.goals.map((g) => ({ id: g.id, name: g.name, target: g.target, saved: g.saved, pct: g.pct, status: g.status })),
    lastSync,
  };
}

export async function getBankTransactions(itemId: string, month: Month): Promise<TransactionDTO[]> {
  const spending = await loadSpending(month, addMonths(month, 1));
  return spending.filter((s) => s.itemId === itemId).map(toTransactionDTO);
}


/** Compras de cartão de crédito no mês, agrupadas por banco (ordem do PLUGGY_ITEM_IDS). */
export async function getMonthPurchases(month: Month): Promise<MonthPurchasesDTO> {
  const [spending, cardAccounts, institutions] = await Promise.all([
    loadSpending(month, addMonths(month, 1)),
    db().select({ id: schema.accounts.id, itemId: schema.accounts.itemId }).from(schema.accounts).where(eq(schema.accounts.type, "CREDIT")),
    loadInstitutions(),
  ]);
  const order = env.pluggyItems.map((i) => i.id);
  const items = [...new Set(cardAccounts.map((a) => a.itemId))]
    .sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  return {
    month,
    groups: items.map((itemId) => {
      const ids = new Set(cardAccounts.filter((a) => a.itemId === itemId).map((a) => a.id));
      const own = spending.filter((s) => ids.has(s.accountId));
      return { itemId, name: institutions.get(itemId) ?? "Cartão", total: sumBy(own, (x) => x.amount), transactions: own.map(toTransactionDTO) };
    }),
  };
}

export async function getCardTransactions(itemId: string, month: Month): Promise<CardTransactionsDTO> {
  const group = (await getMonthPurchases(month)).groups.find((g) => g.itemId === itemId);
  return {
    itemId,
    name: group?.name ?? "Cartão",
    month,
    total: group?.total ?? 0,
    transactions: group?.transactions ?? [],
    categories: groupByCategory(group?.transactions ?? []),
  };
}

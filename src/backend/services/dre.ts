// DRE do mês: renda menos faturas de cartão e contas fixas, com check-list do que já foi pago.

import { and, asc, eq } from "drizzle-orm";
import type { Month } from "../../shared/month.js";
import type { DreDTO, DreLine } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { billsByMonth } from "./cards.js";
import { setPaid } from "./entries.js";
import { appliesTo, loadEntries, loadInstitutions, loadPaidIds, sumBy } from "./ledger.js";
import { round2 } from "./plan.js";

const { entries, cardPayments } = schema;
const SALARY = "Salário";

/** Ids das linhas: "c:<itemId>" para cartões, "e:<id>" para lançamentos. */
const cardLine = (itemId: string) => `c:${itemId}`;
const entryLine = (id: number) => `e:${id}`;

export async function getDre(month: Month, today: string): Promise<DreDTO> {
  const [all, institutions, paidIds, cardChecks, { banks, byItem }] = await Promise.all([
    loadEntries(),
    loadInstitutions(),
    loadPaidIds(month),
    db().select().from(cardPayments).where(eq(cardPayments.month, month)),
    billsByMonth(today),
  ]);
  const active = all.filter((e) => appliesTo(e, month)).sort((a, b) => a.id - b.id);
  const checked = new Set(cardChecks.map((c) => c.itemId));

  const income: DreLine[] = active.filter((e) => e.kind === "income").map((e) => ({
    id: entryLine(e.id), name: e.name, amount: e.amount, note: e.category === SALARY ? "salary" : null, paid: false, auto: false,
  }));
  const cards: DreLine[] = banks.flatMap((b) => {
    const bill = byItem.get(b.itemId)?.get(month);
    if (!bill) return [];
    const auto = !bill.estimated && bill.total > 0 && bill.paid >= bill.total - 0.01;
    return [{
      id: cardLine(b.itemId), name: b.name, amount: bill.total,
      note: bill.estimated ? "Fatura aberta (parcial)" : auto ? "Pagamento identificado pelo banco" : null,
      paid: auto || checked.has(b.itemId), auto,
    }];
  });
  const bills: DreLine[] = active.filter((e) => e.kind === "expense").map((e) => ({
    id: entryLine(e.id), name: e.name, amount: e.amount,
    note: e.paidByItemId ? `pago pelo ${institutions.get(e.paidByItemId) ?? "banco"}` : "fora de banco",
    paid: paidIds.has(e.id), auto: false,
  }));

  const incomeTotal = sumBy(income, (l) => l.amount);
  const cardsTotal = sumBy(cards, (l) => l.amount);
  const billsTotal = sumBy(bills, (l) => l.amount);
  const expenses = round2(cardsTotal + billsTotal);
  const outgoing = [...cards, ...bills];
  const paidTotal = sumBy(outgoing.filter((l) => l.paid), (l) => l.amount);
  const salary = active.find((e) => e.kind === "income" && e.category === SALARY);

  return {
    month, salary: salary?.amount ?? null,
    income, incomeTotal, cards, cardsTotal, bills, billsTotal, expenses,
    paidTotal,
    remaining: round2(expenses - paidTotal),
    allPaid: outgoing.length > 0 && outgoing.every((l) => l.paid),
    result: round2(incomeTotal - expenses),
  };
}

export async function setDreCheck(month: Month, lineId: string, paid: boolean): Promise<boolean> {
  const entry = /^e:(\d+)$/.exec(lineId);
  if (entry) {
    await setPaid(Number(entry[1]), month, paid);
    return true;
  }
  const card = /^c:(.+)$/.exec(lineId);
  if (!card) return false;
  const itemId = card[1]!;
  if (paid) await db().insert(cardPayments).values({ itemId, month }).onConflictDoNothing();
  else await db().delete(cardPayments).where(and(eq(cardPayments.itemId, itemId), eq(cardPayments.month, month)));
  return true;
}

/** Salário é um lançamento de renda recorrente; cria na primeira vez. */
export async function setSalary(amount: number) {
  const [row] = await db().select().from(entries)
    .where(and(eq(entries.kind, "income"), eq(entries.category, SALARY), eq(entries.recurring, true)))
    .orderBy(asc(entries.id)).limit(1);
  if (row) await db().update(entries).set({ amount }).where(eq(entries.id, row.id));
  else await db().insert(entries).values({ kind: "income", name: SALARY, amount, category: SALARY, recurring: true });
}

// DRE: salário do mês menos o que vence no mês seguinte, conta por conta (quanto sobra depois de cada uma).

import { and, asc, eq } from "drizzle-orm";
import { addMonths, type Month } from "../../shared/month.js";
import type { DreDTO, DreLine } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { billsByMonth } from "./cards.js";
import { appliesTo, loadEntries, loadInstitutions } from "./ledger.js";
import { round2 } from "./money.js";

const { entries } = schema;
const SALARY = "Salário";

/** Dia do vencimento dentro do mês, limitado ao último dia ("2027-02" + 31 → "2027-02-28"). */
function dayIn(month: Month, day: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export async function getDre(month: Month, today: string): Promise<DreDTO> {
  const payMonth = addMonths(month, 1);
  const [all, institutions, { banks, byItem }] = await Promise.all([loadEntries(), loadInstitutions(), billsByMonth(today)]);
  const salary = all.find((e) => e.kind === "income" && e.category === SALARY && appliesTo(e, month))?.amount ?? null;

  const cards = banks.flatMap((b) => {
    const bill = byItem.get(b.itemId)?.get(payMonth);
    if (!bill || bill.total <= 0) return [];
    return [{
      id: `c:${b.itemId}`, kind: "card" as const, name: b.name, amount: bill.total, dueDate: bill.dueDate,
      note: bill.estimated ? "Fatura aberta, pode aumentar" : "Fatura fechada",
    }];
  });
  const bills = all.filter((e) => e.kind === "expense" && appliesTo(e, payMonth)).map((e) => ({
    id: `e:${e.id}`, kind: "bill" as const, name: e.name, amount: e.amount, dueDate: e.dueDay ? dayIn(payMonth, e.dueDay) : null,
    note: e.paidByItemId ? `Conta fixa · pago pelo ${institutions.get(e.paidByItemId) ?? "banco"}` : "Conta fixa",
  }));

  // Pela ordem de vencimento; sem dia vai para o fim (a ordenação é estável: cartões antes das contas)
  const items = [...cards, ...bills].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  let balance = salary ?? 0;
  const lines: DreLine[] = items.map((item) => {
    const before = balance;
    balance = round2(balance - item.amount);
    return { ...item, before, after: balance };
  });

  return {
    month, payMonth, salary, lines,
    total: round2(items.reduce((s, i) => s + i.amount, 0)),
    result: balance,
  };
}

/** Salário é um lançamento de renda recorrente; cria na primeira vez. */
export async function setSalary(amount: number) {
  const [row] = await db().select().from(entries)
    .where(and(eq(entries.kind, "income"), eq(entries.category, SALARY), eq(entries.recurring, true)))
    .orderBy(asc(entries.id)).limit(1);
  if (row) await db().update(entries).set({ amount }).where(eq(entries.id, row.id));
  else await db().insert(entries).values({ kind: "income", name: SALARY, amount, category: SALARY, recurring: true });
}

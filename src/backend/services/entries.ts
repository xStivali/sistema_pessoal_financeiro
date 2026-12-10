import { and, eq } from "drizzle-orm";
import type { Month } from "../../shared/month.js";
import type { EntriesDTO, EntryInput } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { appliesTo, loadEntries, loadInstitutions, loadPaidIds, toEntryDTO } from "./ledger.js";

const { entries, entryPayments } = schema;

export const ENTRY_CATEGORIES = [
  "Salário", "Renda extra", "Educação", "Moradia", "Serviços", "Consórcio", "Saúde",
  "Transporte", "Seguros", "Empréstimo", "Outros",
];

export async function listEntries(month: Month): Promise<EntriesDTO> {
  const [all, paid, institutions] = await Promise.all([loadEntries(), loadPaidIds(month), loadInstitutions()]);
  return {
    month,
    entries: all.filter((e) => e.kind === "receivable" || appliesTo(e, month)).map((e) => toEntryDTO(e, paid, institutions)),
    banks: [...institutions].map(([itemId, name]) => ({ itemId, name })),
    categories: ENTRY_CATEGORIES,
  };
}

function values(input: EntryInput) {
  return {
    kind: input.kind,
    name: input.name,
    amount: input.amount,
    dueDay: input.kind === "expense" ? input.dueDay : null,
    category: input.category,
    paidByItemId: input.kind === "expense" ? input.paidByItemId : null,
    recurring: input.kind === "receivable" ? false : input.recurring,
    locked: input.locked,
    month: input.recurring && input.kind !== "receivable" ? null : input.month,
  };
}

export async function createEntry(input: EntryInput) {
  const [row] = await db().insert(entries).values(values(input)).returning();
  return row;
}

export async function updateEntry(id: number, input: EntryInput) {
  const [row] = await db().update(entries).set(values(input)).where(eq(entries.id, id)).returning();
  return row ?? null;
}

export async function updateAmount(id: number, amount: number) {
  const [row] = await db().select().from(entries).where(eq(entries.id, id)).limit(1);
  if (!row) return "not_found" as const;
  if (row.locked) return "locked" as const;
  await db().update(entries).set({ amount }).where(eq(entries.id, id));
  return "ok" as const;
}

export async function deleteEntry(id: number) {
  const rows = await db().delete(entries).where(eq(entries.id, id)).returning({ id: entries.id });
  return rows.length > 0;
}

export async function setPaid(id: number, month: Month, paid: boolean) {
  if (paid) {
    await db().insert(entryPayments).values({ entryId: id, month }).onConflictDoNothing();
  } else {
    await db().delete(entryPayments).where(and(eq(entryPayments.entryId, id), eq(entryPayments.month, month)));
  }
}

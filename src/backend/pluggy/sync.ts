// Busca contas, transações e investimentos no Pluggy e grava no banco.

import { and, eq, getTableColumns, gte, notInArray, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Investment, Transaction } from "pluggy-sdk";
import { db, schema } from "../db/client.js";
import { env } from "../env.js";
import { getState, setState } from "../services/state.js";
import { pluggy } from "./client.js";

const { accounts, transactions, investments, cardBills } = schema;

const FIRST_SYNC_DAYS = 365;
const OVERLAP_DAYS = 10;
const CHUNK = 500;

export interface SyncResult {
  items: { itemId: string; institution: string; accounts: number; transactions: number; investments: number; error?: string }[];
  finishedAt: string;
}

function isoDate(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10);
}

function daysAgo(days: number, from = new Date()): string {
  return isoDate(new Date(from.getTime() - days * 86_400_000));
}

/** Monta o "set" do upsert com os valores novos (excluded.*). */
function excluded<T extends PgTable>(table: T, keys: (keyof T["_"]["columns"] & string)[]): Record<string, SQL> {
  const columns = getTableColumns(table);
  return Object.fromEntries(keys.map((k) => [k, sql.raw(`excluded."${columns[k]!.name}"`)]));
}

async function inChunks<T>(rows: T[], fn: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await fn(rows.slice(i, i + CHUNK));
}

async function fetchAllInvestments(itemId: string): Promise<Investment[]> {
  const all: Investment[] = [];
  for (let page = 1; ; page++) {
    const res = await pluggy().fetchInvestments(itemId, undefined, { page, pageSize: 500 });
    all.push(...res.results);
    if (page >= res.totalPages) return all;
  }
}

export function transactionRow(t: Transaction, itemId: string) {
  return {
    id: t.id,
    accountId: t.accountId,
    itemId,
    date: isoDate(t.date),
    description: t.description,
    // Compra em moeda estrangeira: amount vem em dólar; o valor cobrado em reais fica em amountInAccountCurrency
    amount: Math.abs(t.amountInAccountCurrency ?? t.amount),
    direction: t.type,
    category: t.category,
    status: t.status ?? null,
    installment: t.creditCardMetadata?.installmentNumber ?? null,
    installments: t.creditCardMetadata?.totalInstallments ?? null,
    purchaseDate: t.creditCardMetadata?.purchaseDate ? isoDate(t.creditCardMetadata.purchaseDate) : null,
  };
}

async function syncItem(itemId: string, label: string | undefined) {
  const client = pluggy();
  const last = await getState(`last_sync:${itemId}`);
  const dateFrom = last ? daysAgo(OVERLAP_DAYS, new Date(last)) : daysAgo(FIRST_SYNC_DAYS);
  const startedAt = new Date().toISOString();
  const item = await client.fetchItem(itemId);
  const institution = label || item.connector.name;

  const { results: accs } = await client.fetchAccounts(itemId);
  if (accs.length) {
    await db().insert(accounts).values(accs.map((a) => ({
      id: a.id, itemId, institution, name: a.marketingName ?? a.name,
      type: a.type, subtype: a.subtype, balance: a.balance, updatedAt: new Date(),
    }))).onConflictDoUpdate({
      target: accounts.id,
      set: excluded(accounts, ["institution", "name", "type", "subtype", "balance", "updatedAt"]),
    });
  }

  let txCount = 0;
  for (const acc of accs) {
    const rows = (await client.fetchAllTransactions(acc.id, { dateFrom })).map((t) => transactionRow(t, itemId));
    txCount += rows.length;
    await inChunks(rows, (chunk) => db().insert(transactions).values(chunk).onConflictDoUpdate({
      target: transactions.id,
      set: excluded(transactions, ["accountId", "itemId", "date", "description", "amount", "direction", "category", "status", "installment", "installments", "purchaseDate"]),
    }));
    // Remove o que sumiu no banco (ex.: pendente que virou definitiva com outro id)
    const stale = [eq(transactions.accountId, acc.id), gte(transactions.date, dateFrom)];
    if (rows.length) stale.push(notInArray(transactions.id, rows.map((r) => r.id)));
    await db().delete(transactions).where(and(...stale));
  }

  for (const acc of accs.filter((a) => a.type === "CREDIT")) {
    const { results: bills } = await client.fetchCreditCardBills(acc.id, { pageSize: 12 }).catch(() => ({ results: [] }));
    if (!bills.length) continue;
    await db().insert(cardBills).values(bills.map((b) => ({
      id: b.id, accountId: acc.id, itemId,
      dueDate: isoDate(b.dueDate),
      closeDate: b.billClosingDate ? isoDate(b.billClosingDate) : null,
      total: Math.round(b.totalAmount * 100) / 100,
      paid: Math.round(b.payments.reduce((s, p) => s + p.amount, 0) * 100) / 100,
    }))).onConflictDoUpdate({
      target: cardBills.id,
      set: excluded(cardBills, ["accountId", "itemId", "dueDate", "closeDate", "total", "paid"]),
    });
  }

  let invs: Investment[] = [];
  try {
    invs = (await fetchAllInvestments(itemId)).filter((i) => i.status !== "TOTAL_WITHDRAWAL" && i.balance > 0);
  } catch {
    invs = [];
  }
  if (invs.length) {
    await db().insert(investments).values(invs.map((i) => ({
      id: i.id, itemId, institution, name: i.name, type: i.type,
      balance: i.balance, status: i.status, updatedAt: new Date(),
    }))).onConflictDoUpdate({
      target: investments.id,
      set: excluded(investments, ["institution", "name", "type", "balance", "status", "updatedAt"]),
    });
  }
  const invStale = [eq(investments.itemId, itemId)];
  if (invs.length) invStale.push(notInArray(investments.id, invs.map((i) => i.id)));
  await db().delete(investments).where(and(...invStale));

  await setState(`last_sync:${itemId}`, startedAt);
  return { itemId, institution, accounts: accs.length, transactions: txCount, investments: invs.length };
}

export async function syncAll(): Promise<SyncResult> {
  const items: SyncResult["items"] = [];
  for (const { id, label } of env.pluggyItems) {
    try {
      items.push(await syncItem(id, label));
    } catch (err) {
      items.push({ itemId: id, institution: label ?? id, accounts: 0, transactions: 0, investments: 0, error: (err as Error).message });
    }
  }

  // Item reautorizado ganha novo itemId: remove o que ficou do antigo
  if (items.every((i) => !i.error)) {
    const ids = env.pluggyItems.map((i) => i.id);
    await db().delete(accounts).where(notInArray(accounts.itemId, ids));
    await db().delete(investments).where(notInArray(investments.itemId, ids));
  }

  const finishedAt = new Date().toISOString();
  if (items.some((i) => !i.error)) await setState("last_sync", finishedAt);
  return { items, finishedAt };
}

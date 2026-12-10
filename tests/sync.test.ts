import { describe, expect, it } from "vitest";
import type { Transaction } from "pluggy-sdk";
import { transactionRow } from "../src/backend/pluggy/sync.js";

const base = { id: "t1", accountId: "a1", date: new Date("2026-12-02T12:00:00Z"), description: "Assinatura", type: "DEBIT", category: "Digital services", status: "POSTED" };

describe("transactionRow", () => {
  it("compra em dólar usa o valor cobrado em reais", () => {
    const row = transactionRow({ ...base, amount: 19.77, currencyCode: "USD", amountInAccountCurrency: 114.4 } as unknown as Transaction, "item");
    expect(row.amount).toBe(114.4);
  });

  it("compra em real mantém o valor", () => {
    const row = transactionRow({ ...base, amount: -40, currencyCode: "BRL", amountInAccountCurrency: null } as unknown as Transaction, "item");
    expect(row.amount).toBe(40);
  });
});

import { describe, expect, it } from "vitest";
import { isSpending, translateCategory } from "../src/backend/pluggy/categories.js";
import { internalTransfers, type MovementRow } from "../src/backend/services/transfers.js";

const row = (id: string, accountId: string, date: string, amount: number, direction: string, category: string | null): MovementRow =>
  ({ id, accountId, date, amount, direction, category });

describe("internalTransfers", () => {
  it("fatura paga pela conta e recebida no cartão", () => {
    const rows = [
      row("conta", "nu-conta", "2026-12-04", 278.81, "DEBIT", "Transfers"),
      row("cartao", "nu-cartao", "2026-12-04", 278.81, "CREDIT", "Credit card payment"),
    ];
    expect([...internalTransfers(rows)]).toEqual(["conta"]);
  });

  it("transferência entre contas da mesma instituição, com 1 dia de diferença", () => {
    const rows = [
      row("saida", "xp-invest", "2026-12-04", 250, "DEBIT", "Transfers"),
      row("entrada", "xp-digital", "2026-12-05", 250, "CREDIT", "Transfers"),
    ];
    expect(internalTransfers(rows).has("saida")).toBe(true);
  });

  it("não marca compra comum nem transferência sem contrapartida", () => {
    const rows = [
      row("compra", "cartao", "2026-12-04", 50, "DEBIT", "Groceries"),
      row("pix", "conta", "2026-12-04", 80, "DEBIT", "Transfers"),
      row("recebido", "outra", "2026-12-04", 50, "CREDIT", "Transfers"),
      row("longe", "outra", "2026-12-10", 80, "CREDIT", "Transfers"),
    ];
    expect(internalTransfers(rows).size).toBe(0);
  });

  it("cada entrada casa com uma saída só", () => {
    const rows = [
      row("a", "c1", "2026-12-04", 100, "DEBIT", "Transfers"),
      row("b", "c1", "2026-12-04", 100, "DEBIT", "Transfers"),
      row("in", "c2", "2026-12-04", 100, "CREDIT", "Transfers"),
    ];
    expect(internalTransfers(rows).size).toBe(1);
  });
});

describe("isSpending", () => {
  it("ignora pagamento de fatura pela descrição", () => {
    expect(isSpending("DEBIT", "Transfers", "Pagamento de fatura")).toBe(false);
    expect(isSpending("DEBIT", "Groceries", "MERCADO BOA VISTA")).toBe(true);
    expect(isSpending("CREDIT", "Groceries")).toBe(false);
  });

  it("consórcio conta como gasto mesmo quando o Pluggy chama de fundo", () => {
    expect(isSpending("DEBIT", "Mutual funds", "BB Consórcio - Prestação")).toBe(true);
    expect(translateCategory("Mutual funds", "BB Consórcio - Prestação")).toBe("Consórcio");
    expect(isSpending("DEBIT", "Mutual funds", "Aplicação fundo DI")).toBe(false);
  });
});

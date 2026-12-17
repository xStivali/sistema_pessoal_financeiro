import { describe, expect, it } from "vitest";
import { addMonthsToDate, futureInstallments, pickBill } from "../src/backend/services/cards.js";

const bill = (dueDate: string, closeDate: string, total: number, paid = 0) => ({ dueDate, closeDate, total, paid });

describe("addMonthsToDate", () => {
  it("respeita o fim do mês", () => {
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToDate("2026-12-09", 1)).toBe("2027-01-09");
  });
});

describe("pickBill", () => {
  it("fatura fechada e ainda não vencida", () => {
    const pick = pickBill([bill("2026-11-12", "2026-10-30", 121.36), bill("2026-12-12", "2026-12-02", 654.53)], "2026-12-10");
    expect(pick).toEqual({ kind: "closed", bill: bill("2026-12-12", "2026-12-02", 654.53) });
  });

  it("vence hoje ainda é a fatura atual", () => {
    expect(pickBill([bill("2026-12-10", "2026-12-03", 1376.41)], "2026-12-10").kind).toBe("closed");
  });

  it("fatura paga passa para a próxima, aberta", () => {
    const pick = pickBill([bill("2026-12-09", "2026-12-02", 278.81, 278.81)], "2026-12-05");
    expect(pick).toEqual({ kind: "open", after: "2026-12-02", closeDate: "2027-01-02", dueDate: "2027-01-09", outstanding: 0 });
  });

  it("fatura vencida passa para a próxima e as datas avançam até o futuro", () => {
    const pick = pickBill([bill("2026-10-09", "2026-10-02", 230)], "2026-12-10");
    expect(pick).toMatchObject({ kind: "open", closeDate: "2027-01-02", dueDate: "2027-01-09" });
  });

  it("fatura marcada como paga no check-list passa para a próxima", () => {
    const pick = pickBill([bill("2026-12-12", "2026-12-02", 654.53, 201.77)], "2026-12-10", new Set(["2026-12"]));
    expect(pick).toEqual({ kind: "open", after: "2026-12-02", closeDate: "2027-01-02", dueDate: "2027-01-12", outstanding: 654.53 });
  });

  it("sem faturas", () => {
    expect(pickBill([], "2026-12-10")).toEqual({ kind: "open", after: null, closeDate: null, dueDate: null, outstanding: 0 });
  });
});

const parc = (date: string, description: string, amount: number, installment: number, installments: number, purchaseDate: string) =>
  ({ date, description, amount, installment, installments, purchaseDate });

describe("futureInstallments", () => {
  it("conta só as parcelas depois da fatura aberta", () => {
    const rows = [
      parc("2026-10-20", "DNA*GENEVE", 592.58, 2, 12, "2026-09-19"),
      parc("2026-11-10", "DNA*GENEVE", 592.58, 3, 12, "2026-09-19"),
      parc("2026-11-10", "STEAM", 11.82, 3, 3, "2026-09-08"),
    ];
    expect(futureInstallments(rows, "2026-12-03")).toBeCloseTo(4740.64, 2);
  });

  it("parcela já lançada na fatura aberta não conta de novo", () => {
    const rows = [parc("2026-12-05", "LOJA PARC 01/05", 80, 1, 5, "2026-12-05")];
    expect(futureInstallments(rows, "2026-12-03")).toBe(320);
  });

  it("compras diferentes no mesmo dia não se misturam", () => {
    const rows = [
      parc("2026-11-09", "MP*MERCADOLIV PARC 01/06", 120.74, 1, 6, "2026-11-09"),
      parc("2026-11-09", "BATERIAS PARC 01/05", 80, 1, 5, "2026-11-09"),
    ];
    expect(futureInstallments(rows, "2026-12-02")).toBeCloseTo(4 * 120.74 + 3 * 80, 2);
  });

  it("sem dados de parcela, lê o PARC da descrição", () => {
    const row = { date: "2026-12-01", description: "OTICA VISAO PARC 06/12 BR", amount: 34, installment: null, installments: null, purchaseDate: null };
    expect(futureInstallments([row], "2026-12-02")).toBe(170);
  });

  it("parcelas futuras já listadas pelo banco (Nubank) contam como futuras", () => {
    const rows = [
      parc("2026-12-15", "Boa Vista Fit 1/5", 107.94, 1, 5, "2026-12-15"),
      parc("2027-01-15", "Boa Vista Fit 2/5", 107.94, 2, 5, "2026-12-15"),
      parc("2027-02-15", "Boa Vista Fit 3/5", 107.94, 3, 5, "2026-12-15"),
      parc("2027-03-15", "Boa Vista Fit 4/5", 107.94, 4, 5, "2026-12-15"),
      parc("2027-04-15", "Boa Vista Fit 5/5", 107.94, 5, 5, "2026-12-15"),
    ];
    expect(futureInstallments(rows, "2026-12-02", "2027-01-02")).toBeCloseTo(431.76, 2);
  });

  it("parcela futura listada dentro da fatura aberta não conta como futura", () => {
    const rows = [
      parc("2026-11-25", "Loja 1/3", 50, 1, 3, "2026-11-25"),
      parc("2026-12-25", "Loja 2/3", 50, 2, 3, "2026-11-25"),
      parc("2027-01-25", "Loja 3/3", 50, 3, 3, "2026-11-25"),
    ];
    expect(futureInstallments(rows, "2026-12-02", "2027-01-02")).toBe(50);
  });

  it("anuidade parcelada não conta (não reserva limite)", () => {
    const row = { date: "2026-12-01", description: "ANUIDADE DIFERENCIADA TIT-PARC 06/12 BR", amount: 34, installment: null, installments: null, purchaseDate: null };
    expect(futureInstallments([row], "2026-12-02")).toBe(0);
  });

  it("sem parcelas restantes", () => {
    expect(futureInstallments([parc("2026-11-02", "Donni 6/6", 83, 6, 6, "2026-06-08")], "2026-12-02")).toBe(0);
  });
});

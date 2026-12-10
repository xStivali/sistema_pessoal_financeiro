import { describe, expect, it } from "vitest";
import { addMonths, monthsBetween } from "../src/shared/month.js";
import { buildPlan, suggestCuts, type PlanInput } from "../src/backend/services/plan.js";

const essential = new Set(["Educação", "Mercado"]);
const categoryAverages = [
  { category: "Educação", total: 650 },
  { category: "Mercado", total: 534.2 },
  { category: "Alimentação", total: 486.3 },
  { category: "Transporte", total: 388.9 },
  { category: "Lazer", total: 189.9 },
  { category: "Assinaturas", total: 55.8 },
];

const base: PlanInput = {
  today: "2026-12",
  surplusAverage: 675,
  categoryAverages,
  freeInvested: 29_100,
  essential,
  goals: [
    { id: 1, name: "Reserva", target: 30_000, saved: 18_000, deadline: "2027-12", priority: 1 },
    { id: 2, name: "Viagem", target: 8_000, saved: 5_200, deadline: "2027-07", priority: 2 },
  ],
};

describe("month", () => {
  it("soma e subtrai meses atravessando o ano", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-12", 18)).toBe("2028-06");
    expect(monthsBetween("2026-12", "2027-07")).toBe(7);
  });
});

describe("buildPlan", () => {
  const [reserva, viagem] = buildPlan(base);

  it("calcula o aporte necessário e o prazo realista", () => {
    expect(reserva?.remaining).toBe(12_000);
    expect(reserva?.monthsLeft).toBe(12);
    expect(reserva?.requiredMonthly).toBe(1_000);
    expect(reserva?.availableMonthly).toBe(675);
    expect(reserva?.status).toBe("behind");
    expect(reserva?.gap).toBe(325);
    expect(reserva?.realisticMonths).toBe(18);
    expect(reserva?.realisticMonth).toBe("2028-06");
    expect(reserva?.canUseFree).toBe(true);
  });

  it("sugere cortes que cobrem a diferença, sem tocar em essenciais", () => {
    const total = reserva!.cuts.reduce((s, c) => s + c.cut, 0);
    expect(Math.round(total * 100) / 100).toBe(325);
    expect(reserva?.cutsCoverGap).toBe(true);
    expect(reserva?.cuts.map((c) => c.category)).not.toContain("Educação");
    for (const c of reserva!.cuts) expect(c.cut).toBeLessThanOrEqual(c.average * 0.3 + 0.01);
  });

  it("meta de menor prioridade espera a sobra da anterior", () => {
    expect(viagem?.status).toBe("waiting");
    expect(viagem?.availableMonthly).toBe(0);
    expect(viagem?.requiredMonthly).toBe(400);
    expect(viagem?.cuts).toEqual([]);
  });

  it("marca como no ritmo quando a sobra cobre o aporte", () => {
    const [g] = buildPlan({ ...base, surplusAverage: 2_000, goals: base.goals.slice(0, 1) });
    expect(g?.status).toBe("on_track");
    expect(g?.gap).toBe(0);
    expect(g?.canUseFree).toBe(false);
  });

  it("meta concluída", () => {
    const [g] = buildPlan({ ...base, goals: [{ ...base.goals[0]!, saved: 30_000 }] });
    expect(g?.status).toBe("done");
    expect(g?.pct).toBe(100);
  });

  it("sem sobra a primeira meta fica atrasada, não aguardando", () => {
    const [g] = buildPlan({ ...base, surplusAverage: -200 });
    expect(g?.status).toBe("behind");
    expect(g?.realisticMonth).toBeNull();
  });

  it("prazo vencido conta como 1 mês", () => {
    const [g] = buildPlan({ ...base, goals: [{ ...base.goals[0]!, deadline: "2026-06" }] });
    expect(g?.monthsLeft).toBe(1);
    expect(g?.requiredMonthly).toBe(12_000);
  });
});

describe("suggestCuts", () => {
  it("avisa quando nem 30% das categorias cobre a diferença", () => {
    const { covers, cuts } = suggestCuts(5_000, categoryAverages, essential);
    expect(covers).toBe(false);
    expect(cuts.length).toBeGreaterThan(0);
  });
});

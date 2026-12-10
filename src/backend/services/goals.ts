import { and, asc, eq } from "drizzle-orm";
import { addMonths, currentMonth, type Month } from "../../shared/month.js";
import type { GoalInput, GoalPlanDTO, GoalsDTO } from "../../shared/types.js";
import { db, schema } from "../db/client.js";
import { ESSENTIAL } from "../pluggy/categories.js";
import { averages, loadInvestments, sumBy } from "./ledger.js";
import { buildPlan, round2 } from "./plan.js";

const { goals, goalAllocations, goalChecks } = schema;

const startMonth = (createdAt: Date) => currentMonth(createdAt);

export class GoalError extends Error {}

export async function getGoals(): Promise<GoalsDTO> {
  const today = currentMonth();
  const [goalRows, allocRows, checkRows, invs, avg] = await Promise.all([
    db().select().from(goals).orderBy(asc(goals.priority), asc(goals.id)),
    db().select().from(goalAllocations),
    db().select().from(goalChecks).orderBy(asc(goalChecks.month)),
    loadInvestments(),
    averages(today),
  ]);

  const invName = new Map(invs.map((i) => [i.id, i.name]));
  const invested = sumBy(invs, (i) => i.balance);
  const reserved = sumBy(allocRows, (a) => a.amount);
  const free = round2(Math.max(invested - reserved, 0));

  const plan = buildPlan({
    today,
    goals: goalRows.map((g) => {
      const checks = checkRows.filter((c) => c.goalId === g.id);
      return {
        id: g.id, name: g.name, target: g.target, deadline: g.deadline, priority: g.priority,
        saved: round2(sumBy(allocRows.filter((a) => a.goalId === g.id), (a) => a.amount) + sumBy(checks, (c) => c.amount)),
        // mês atual já guardado: o que falta se divide a partir do próximo
        from: checks.some((c) => c.month === today) ? addMonths(today, 1) : today,
      };
    }),
    surplusAverage: avg.surplusAverage,
    categoryAverages: avg.categoryAverages,
    freeInvested: free,
    essential: ESSENTIAL,
  });

  const created = new Map(goalRows.map((g) => [g.id, startMonth(g.createdAt)]));
  const result: GoalPlanDTO[] = plan.map(({ from: _, ...p }) => ({
    ...p,
    start: created.get(p.id) ?? today,
    checks: checkRows.filter((c) => c.goalId === p.id).map((c) => ({ month: c.month, amount: c.amount })),
    allocations: allocRows.filter((a) => a.goalId === p.id).map((a) => ({
      investmentId: a.investmentId,
      investmentName: invName.get(a.investmentId) ?? "Investimento resgatado",
      amount: a.amount,
    })),
  }));

  return {
    surplusAverage: avg.surplusAverage,
    invested,
    reserved,
    free,
    goals: result,
    investments: invs.map(({ itemId: _, ...i }) => i),
  };
}

/** Garante que nenhum investimento fique com mais reserva do que saldo. */
async function validateAllocations(input: GoalInput, goalId?: number) {
  const [invs, allocRows] = await Promise.all([loadInvestments(), db().select().from(goalAllocations)]);
  for (const a of input.allocations) {
    const inv = invs.find((i) => i.id === a.investmentId);
    if (!inv) throw new GoalError("Investimento não encontrado.");
    const others = sumBy(allocRows.filter((r) => r.investmentId === a.investmentId && r.goalId !== goalId), (r) => r.amount);
    if (round2(others + a.amount) > inv.balance) {
      throw new GoalError(`${inv.name}: só há R$ ${(inv.balance - others).toFixed(2)} livres.`);
    }
  }
}

async function saveAllocations(goalId: number, input: GoalInput) {
  await db().delete(goalAllocations).where(eq(goalAllocations.goalId, goalId));
  const rows = input.allocations.filter((a) => a.amount > 0).map((a) => ({ goalId, investmentId: a.investmentId, amount: a.amount }));
  if (rows.length) await db().insert(goalAllocations).values(rows);
}

export async function createGoal(input: GoalInput) {
  await validateAllocations(input);
  const [goal] = await db().insert(goals).values({
    name: input.name, target: input.target, deadline: input.deadline, priority: input.priority,
  }).returning();
  await saveAllocations(goal!.id, input);
  return goal;
}

export async function updateGoal(id: number, input: GoalInput) {
  await validateAllocations(input, id);
  const [goal] = await db().update(goals).set({
    name: input.name, target: input.target, deadline: input.deadline, priority: input.priority,
  }).where(eq(goals.id, id)).returning();
  if (!goal) return null;
  await saveAllocations(id, input);
  return goal;
}

export async function deleteGoal(id: number) {
  const rows = await db().delete(goals).where(eq(goals.id, id)).returning({ id: goals.id });
  return rows.length > 0;
}

/** Marca ou desmarca o mês como guardado, registrando o valor previsto naquele momento. */
export async function setGoalCheck(id: number, month: Month, done: boolean) {
  if (!done) {
    await db().delete(goalChecks).where(and(eq(goalChecks.goalId, id), eq(goalChecks.month, month)));
    return true;
  }
  const goal = (await getGoals()).goals.find((g) => g.id === id);
  if (!goal) return false;
  const amount = goal.requiredMonthly > 0 ? goal.requiredMonthly : 0;
  await db().insert(goalChecks).values({ goalId: id, month, amount }).onConflictDoNothing();
  return true;
}

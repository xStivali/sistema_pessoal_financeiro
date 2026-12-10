// Plano de ação das metas — funções puras, sem acesso a banco.

import { addMonths, monthsBetween, type Month } from "../../shared/month.js";
import type { CategoryTotal, CutSuggestion, GoalStatus } from "../../shared/types.js";

export const MAX_CUT_RATIO = 0.3;
const TOP_CATEGORIES = 4;

export interface PlanGoal {
  id: number;
  name: string;
  target: number;
  saved: number;
  deadline: Month;
  priority: number;
  /** Mês a partir do qual o que falta é dividido (padrão: hoje). */
  from?: Month;
}

export interface PlanInput {
  today: Month;
  goals: PlanGoal[];
  surplusAverage: number;
  categoryAverages: CategoryTotal[];
  freeInvested: number;
  essential: Set<string>;
}

export interface GoalPlan extends PlanGoal {
  pct: number;
  status: GoalStatus;
  remaining: number;
  monthsLeft: number;
  requiredMonthly: number;
  availableMonthly: number;
  gap: number;
  realisticMonths: number | null;
  realisticMonth: Month | null;
  cuts: CutSuggestion[];
  cutsCoverGap: boolean;
  canUseFree: boolean;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Distribui o corte entre as categorias não essenciais, proporcional ao gasto médio. */
export function suggestCuts(gap: number, averages: CategoryTotal[], essential: Set<string>): { cuts: CutSuggestion[]; covers: boolean } {
  if (gap <= 0) return { cuts: [], covers: true };

  const candidates = averages
    .filter((c) => c.total > 0 && !essential.has(c.category))
    .sort((a, b) => b.total - a.total);

  const top = candidates.slice(0, TOP_CATEGORIES);
  const sum = (list: CategoryTotal[]) => list.reduce((s, c) => s + c.total, 0);
  const pool = sum(top) * MAX_CUT_RATIO >= gap ? top : candidates;
  const poolTotal = sum(pool);
  if (poolTotal === 0) return { cuts: [], covers: false };

  const ratio = Math.min(gap / poolTotal, MAX_CUT_RATIO);
  const cuts = pool.map((c) => {
    const cut = round2(c.total * ratio);
    return { category: c.category, average: round2(c.total), newLimit: round2(c.total - cut), cut };
  });

  // Ajusta centavos de arredondamento na maior categoria
  const diff = round2(Math.min(gap, poolTotal * MAX_CUT_RATIO) - cuts.reduce((s, c) => s + c.cut, 0));
  if (diff !== 0 && cuts[0]) {
    cuts[0].cut = round2(cuts[0].cut + diff);
    cuts[0].newLimit = round2(cuts[0].average - cuts[0].cut);
  }

  const filtered = cuts.filter((c) => c.cut >= 1);
  const total = round2(filtered.reduce((s, c) => s + c.cut, 0));
  return { cuts: filtered, covers: total >= round2(gap) };
}

export function buildPlan(input: PlanInput): GoalPlan[] {
  const ordered = [...input.goals].sort((a, b) => a.priority - b.priority || a.id - b.id);
  let surplusLeft = Math.max(input.surplusAverage, 0);
  let cutsGiven = false;

  return ordered.map((goal) => {
    const remaining = round2(Math.max(goal.target - goal.saved, 0));
    const monthsLeft = Math.max(monthsBetween(goal.from ?? input.today, goal.deadline), 1);
    const requiredMonthly = remaining > 0 ? round2(remaining / monthsLeft) : 0;
    const availableMonthly = round2(surplusLeft);
    const allocated = Math.min(requiredMonthly, availableMonthly);
    surplusLeft = round2(surplusLeft - allocated);

    let status: GoalStatus;
    if (remaining === 0) status = "done";
    else if (availableMonthly >= requiredMonthly) status = "on_track";
    else if (availableMonthly <= 0 && input.surplusAverage > 0) status = "waiting";
    else status = "behind";

    const gap = status === "behind" || status === "waiting" ? round2(requiredMonthly - allocated) : 0;
    const realisticMonths = remaining > 0 && availableMonthly > 0 ? Math.ceil(remaining / availableMonthly) : null;

    let cuts: CutSuggestion[] = [];
    let cutsCoverGap = gap === 0;
    if (gap > 0 && !cutsGiven) {
      const suggestion = suggestCuts(gap, input.categoryAverages, input.essential);
      cuts = suggestion.cuts;
      cutsCoverGap = suggestion.covers;
      cutsGiven = true;
    }

    return {
      ...goal,
      pct: goal.target > 0 ? Math.min(Math.round((goal.saved / goal.target) * 100), 100) : 0,
      status,
      remaining,
      monthsLeft,
      requiredMonthly,
      availableMonthly,
      gap,
      realisticMonths,
      realisticMonth: realisticMonths === null ? null : addMonths(input.today, realisticMonths),
      cuts,
      cutsCoverGap,
      canUseFree: status !== "done" && status !== "on_track" && input.freeInvested >= remaining,
    };
  });
}

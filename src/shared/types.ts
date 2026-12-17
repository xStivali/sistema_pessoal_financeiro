// Contratos da API, usados pelo backend e pelo frontend.

import type { Month } from "./month.js";

export type EntryKind = "income" | "expense" | "receivable";
export type GoalStatus = "done" | "on_track" | "behind" | "waiting";

export interface CategoryTotal {
  category: string;
  total: number;
}

export interface TransactionDTO {
  id: string;
  date: string;
  description: string;
  category: string;
  amount: number;
  accountName: string;
}

export interface InvestmentDTO {
  id: string;
  institution: string;
  name: string;
  type: string;
  balance: number;
  reserved: number;
}

export interface BankSummary {
  itemId: string;
  name: string;
  accounts: string;
  spent: number;
  share: number;
  count: number;
  categories: CategoryTotal[];
  recent: TransactionDTO[];
  investments: InvestmentDTO[];
  invested: number;
}

export interface CardDTO {
  itemId: string;
  name: string;
  amount: number;
  paid: number;
  status: "closed" | "open";
  closeDate: string | null;
  dueDate: string | null;
  estimated: boolean;
}

export interface CardHistoryDTO {
  banks: { itemId: string; name: string }[];
  months: { month: Month; values: (number | null)[]; estimated: boolean[] }[];
}

export interface CardTransactionsDTO {
  itemId: string;
  name: string;
  month: Month;
  total: number;
  transactions: TransactionDTO[];
  categories: CategoryTotal[];
}

export interface MonthPurchasesDTO {
  month: Month;
  groups: { itemId: string; name: string; total: number; transactions: TransactionDTO[] }[];
}

export interface DreLine {
  id: string;
  kind: "card" | "bill";
  name: string;
  note: string;
  /** Vencimento (AAAA-MM-DD); null para conta fixa sem dia. */
  dueDate: string | null;
  amount: number;
  /** Saldo antes e depois de pagar esta conta. */
  before: number;
  after: number;
}

export interface DreDTO {
  /** Mês do salário. */
  month: Month;
  /** Mês em que as contas vencem (o seguinte). */
  payMonth: Month;
  salary: number | null;
  lines: DreLine[];
  total: number;
  result: number;
}

export interface EntryDTO {
  id: number;
  kind: EntryKind;
  name: string;
  amount: number;
  dueDay: number | null;
  category: string;
  paidByItemId: string | null;
  paidByName: string | null;
  recurring: boolean;
  locked: boolean;
  month: Month | null;
  paid: boolean;
}

export interface GoalProgressDTO {
  id: number;
  name: string;
  target: number;
  saved: number;
  pct: number;
  status: GoalStatus;
}

export interface SummaryDTO {
  month: Month;
  cards: CardDTO[];
  cardsTotal: number;
  income: number;
  spent: number;
  surplus: number;
  surplusPct: number;
  invested: number;
  reserved: number;
  receivable: number;
  banks: BankSummary[];
  offBank: { total: number; share: number; entries: EntryDTO[] };
  categories: CategoryTotal[];
  bills: EntryDTO[];
  /** O que vence no mês que vem: faturas e contas fixas. */
  next: { month: Month; cards: CardDTO[]; bills: EntryDTO[]; total: number; outside: CardDTO[] };
  goals: GoalProgressDTO[];
  lastSync: string | null;
}

export interface CutSuggestion {
  category: string;
  average: number;
  newLimit: number;
  cut: number;
}

export interface GoalAllocationDTO {
  investmentId: string;
  investmentName: string;
  amount: number;
}

export interface GoalPlanDTO extends GoalProgressDTO {
  deadline: Month;
  priority: number;
  remaining: number;
  monthsLeft: number;
  requiredMonthly: number;
  availableMonthly: number;
  gap: number;
  realisticMonth: Month | null;
  realisticMonths: number | null;
  cuts: CutSuggestion[];
  cutsCoverGap: boolean;
  canUseFree: boolean;
  allocations: GoalAllocationDTO[];
  start: Month;
  checks: { month: Month; amount: number }[];
}

export interface GoalsDTO {
  surplusAverage: number;
  invested: number;
  reserved: number;
  free: number;
  goals: GoalPlanDTO[];
  investments: InvestmentDTO[];
}

export interface EntriesDTO {
  month: Month;
  entries: EntryDTO[];
  banks: { itemId: string; name: string }[];
  categories: string[];
}

export interface EntryInput {
  kind: EntryKind;
  name: string;
  amount: number;
  dueDay: number | null;
  category: string;
  paidByItemId: string | null;
  recurring: boolean;
  locked: boolean;
  month: Month | null;
}

export interface GoalInput {
  name: string;
  target: number;
  deadline: Month;
  priority: number;
  allocations: { investmentId: string; amount: number }[];
}

export interface MeDTO {
  email: string;
  lastSync: string | null;
}

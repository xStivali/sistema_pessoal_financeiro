import {
  boolean, date, index, integer, numeric, pgTable, primaryKey, serial, text, timestamp,
} from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Dados vindos do Pluggy

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  itemId: text("item_id").notNull(),
  institution: text("institution").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  subtype: text("subtype"),
  balance: money("balance").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const transactions = pgTable("transactions", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  description: text("description").notNull(),
  amount: money("amount").notNull(),
  direction: text("direction").notNull(),
  category: text("category"),
  status: text("status"),
  installment: integer("installment"),
  installments: integer("installments"),
  purchaseDate: date("purchase_date", { mode: "string" }),
}, (t) => [index("transactions_date_idx").on(t.date)]);

export const cardBills = pgTable("card_bills", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  closeDate: date("close_date", { mode: "string" }),
  total: money("total").notNull(),
  paid: money("paid").notNull().default(0),
});

export const investments = pgTable("investments", {
  id: text("id").primaryKey(),
  itemId: text("item_id").notNull(),
  institution: text("institution").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  balance: money("balance").notNull(),
  status: text("status"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Lançamentos manuais (renda, contas fixas, valores a receber)

export const entries = pgTable("entries", {
  id: serial("id").primaryKey(),
  kind: text("kind").$type<"income" | "expense" | "receivable">().notNull(),
  name: text("name").notNull(),
  amount: money("amount").notNull(),
  dueDay: integer("due_day"),
  category: text("category").notNull().default("Outros"),
  paidByItemId: text("paid_by_item_id"),
  recurring: boolean("recurring").notNull().default(true),
  locked: boolean("locked").notNull().default(false),
  month: text("month"),
  createdAt: createdAt(),
});

export const cardPayments = pgTable("card_payments", {
  itemId: text("item_id").notNull(),
  month: text("month").notNull(),
}, (t) => [primaryKey({ columns: [t.itemId, t.month] })]);

export const entryPayments = pgTable("entry_payments", {
  entryId: integer("entry_id").notNull().references(() => entries.id, { onDelete: "cascade" }),
  month: text("month").notNull(),
}, (t) => [primaryKey({ columns: [t.entryId, t.month] })]);

// Metas

export const goals = pgTable("goals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  target: money("target").notNull(),
  deadline: text("deadline").notNull(),
  priority: integer("priority").notNull().default(1),
  createdAt: createdAt(),
});

export const goalAllocations = pgTable("goal_allocations", {
  goalId: integer("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
  investmentId: text("investment_id").notNull(),
  amount: money("amount").notNull(),
}, (t) => [primaryKey({ columns: [t.goalId, t.investmentId] })]);

export const goalChecks = pgTable("goal_checks", {
  goalId: integer("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
  month: text("month").notNull(),
  amount: money("amount").notNull(),
}, (t) => [primaryKey({ columns: [t.goalId, t.month] })]);

// Controle interno

export const loginAttempts = pgTable("login_attempts", {
  id: serial("id").primaryKey(),
  ip: text("ip").notNull(),
  success: boolean("success").notNull(),
  createdAt: createdAt(),
}, (t) => [index("login_attempts_ip_idx").on(t.ip, t.createdAt)]);

export const syncState = pgTable("sync_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// Testa a API inteira com Postgres em memória (PGlite) e Pluggy simulado.

import { describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { generate, generateSecret } from "otplib";

const totpSecret = generateSecret();
Object.assign(process.env, {
  APP_EMAIL: "eu@teste.com",
  APP_PASSWORD_HASH: bcrypt.hashSync("senha-super-forte", 4),
  APP_TOTP_SECRET: totpSecret,
  SESSION_SECRET: "x".repeat(40),
  CRON_SECRET: "cron123",
  PLUGGY_CLIENT_ID: "id",
  PLUGGY_CLIENT_SECRET: "secret",
  PLUGGY_ITEM_IDS: "Nubank:item-nu,item-xp",
});

vi.mock("../src/backend/db/client.js", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const schema = await import("../src/backend/db/schema.js");
  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const client = new PGlite();
  for (const stmt of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))) await client.exec(stmt);
  const instance = drizzle(client, { schema });
  return { db: () => instance, schema };
});

const now = new Date();
const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(now);
const d = (day: number) => new Date(`${thisMonth}-${String(day).padStart(2, "0")}T12:00:00Z`);

vi.mock("../src/backend/pluggy/client.js", () => {
  const tx = (id: string, accountId: string, day: number, amount: number, type: "DEBIT" | "CREDIT", category: string | null, description = id) =>
    ({ id, accountId, date: d(day), description, amount, type, category, status: "POSTED" });
  const client = {
    fetchItem: async (id: string) => ({ id, status: "UPDATED", connector: { name: id === "item-xp" ? "XP" : "Nu Pagamentos" } }),
    fetchAccounts: async (id: string) => ({
      results: id === "item-nu"
        ? [{ id: "acc-card", itemId: id, type: "CREDIT", subtype: "CREDIT_CARD", name: "Cartão", marketingName: null, balance: 1000 },
           { id: "acc-check", itemId: id, type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Conta", marketingName: null, balance: 500 }]
        : [],
    }),
    fetchAllTransactions: async (accountId: string) => accountId === "acc-card"
      ? [tx("t1", accountId, 2, 100, "DEBIT", "Eating out", "Restaurante <b>"), tx("t2", accountId, 3, 50.5, "DEBIT", "Groceries"),
         tx("t3", accountId, 4, 99.9, "DEBIT", "Internet"), tx("t4", accountId, 5, 300, "CREDIT", "Credit card payment")]
      : [tx("t5", accountId, 6, -300, "DEBIT", "Credit card payment"), tx("t6", accountId, 7, -40, "DEBIT", "Leisure"),
         tx("t7", accountId, 8, 2000, "CREDIT", "Salary"), tx("t8", accountId, 9, -1000, "DEBIT", "Same person transfer")],
    fetchCreditCardBills: async (accountId: string) => ({
      results: accountId === "acc-card" ? [{ id: "bill-1", dueDate: new Date(Date.now() + 20 * 86_400_000), billClosingDate: new Date(Date.now() - 5 * 86_400_000), totalAmount: 250.4, payments: [] }] : [],
    }),
    fetchInvestments: async (id: string) => id === "item-xp"
      ? { results: [{ id: "inv-1", name: "Tesouro Selic", type: "FIXED_INCOME", balance: 10000, status: "ACTIVE" },
                    { id: "inv-2", name: "CDB", type: "FIXED_INCOME", balance: 5000, status: "ACTIVE" }], totalPages: 1 }
      : { results: [], totalPages: 1 },
  };
  return { pluggy: () => client };
});

const { app } = await import("../src/backend/app.js");
let cookie = "";

async function call(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0]!;
  return { status: res.status, body: await res.json() as any };
}

describe("API ponta a ponta", () => {
  it("bloqueia sem login", async () => {
    expect((await call("/summary")).status).toBe(401);
    expect((await call("/sync")).status).toBe(401);
    expect((await call("/sync", "GET", undefined, { authorization: "Bearer errado" })).status).toBe(401);
  });

  it("recusa senha errada e aceita a certa com TOTP", async () => {
    const bad = await call("/auth/login", "POST", { email: "eu@teste.com", password: "errada", otp: "123456" });
    expect(bad.status).toBe(401);
    cookie = "";
    const ok = await call("/auth/login", "POST", { email: "EU@teste.com", password: "senha-super-forte", otp: await generate({ secret: totpSecret }) });
    expect(ok.status).toBe(200);
    expect(cookie).toMatch(/^mf_session=/);
    const me = await call("/auth/me");
    expect(me.body.email).toBe("eu@teste.com");
  });

  it("não aceita o mesmo código TOTP duas vezes", async () => {
    const saved = cookie;
    cookie = "";
    const replay = await call("/auth/login", "POST", { email: "eu@teste.com", password: "senha-super-forte", otp: await generate({ secret: totpSecret }) });
    expect(replay.status).toBe(401);
    cookie = saved;
  });

  it("sincroniza via cron", async () => {
    const res = await call("/sync", "GET", undefined, { authorization: "Bearer cron123" });
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items.every((i: any) => !i.error)).toBe(true);
    const again = await call("/sync", "POST");
    expect(again.status).toBe(200);
  });

  it("cria lançamentos e valida entrada", async () => {
    expect((await call("/entries", "POST", { kind: "income", name: "", amount: 1, dueDay: null, category: "Salário", paidByItemId: null, recurring: true, month: null })).status).toBe(400);
    const base = { dueDay: null, paidByItemId: null, recurring: true, month: null };
    expect((await call("/entries", "POST", { ...base, kind: "income", name: "Salário", amount: 3500, category: "Salário" })).status).toBe(201);
    expect((await call("/entries", "POST", { ...base, kind: "expense", name: "Consórcio", amount: 420, category: "Consórcio", dueDay: 20 })).status).toBe(201);
    const internet = await call("/entries", "POST", { ...base, kind: "expense", name: "Internet", amount: 99.9, category: "Serviços", dueDay: 15, paidByItemId: "item-nu" });
    expect(internet.status).toBe(201);
    expect((await call("/entries", "POST", { ...base, kind: "receivable", name: "Empréstimo", amount: 10000, category: "Empréstimo", recurring: false })).status).toBe(201);
    expect((await call(`/entries/${internet.body.id}/paid`, "PUT", { month: thisMonth, paid: true })).status).toBe(200);

    const list = await call(`/entries?month=${thisMonth}`);
    expect(list.body.entries).toHaveLength(4);
    expect(list.body.banks.map((b: any) => b.name).sort()).toEqual(["Nubank", "XP"]);
    expect(list.body.entries.find((e: any) => e.name === "Internet").paid).toBe(true);

    const locked = await call("/entries", "POST", { ...base, kind: "expense", name: "Faculdade", amount: 719.1, category: "Educação", locked: true });
    expect((await call(`/entries/${locked.body.id}/amount`, "PUT", { amount: 1 })).status).toBe(403);
    expect((await call(`/entries/${internet.body.id}/amount`, "PUT", { amount: 109.9 })).status).toBe(200);
    await call(`/entries/${locked.body.id}`, "DELETE");
    await call(`/entries/${internet.body.id}/amount`, "PUT", { amount: 99.9 });
  });

  it("resumo do mês não conta duas vezes nem transferências", async () => {
    const s = (await call(`/summary?month=${thisMonth}`)).body;
    // gastos de banco: 100 + 50,50 + 99,90 + 40 = 290,40 ; fora de banco: 420
    expect(s.spent).toBe(710.4);
    expect(s.income).toBe(3500);
    expect(s.surplus).toBe(2789.6);
    expect(s.invested).toBe(15000);
    expect(s.receivable).toBe(10000);
    const nu = s.banks.find((b: any) => b.name === "Nubank");
    expect(nu.spent).toBe(290.4);
    expect(nu.count).toBe(4);
    expect(nu.accounts).toContain("Cartão de crédito");
    expect(nu.categories[0]).toEqual({ category: "Restaurantes", total: 100 });
    const xp = s.banks.find((b: any) => b.name === "XP");
    expect(xp.invested).toBe(15000);
    expect(s.offBank.total).toBe(420);
    expect(s.bills).toHaveLength(2);
    expect(s.lastSync).toBeTruthy();
    expect(s.cards).toHaveLength(1);
    expect(s.cards[0].name).toBe("Nubank");
    expect(s.cards[0].amount).toBe(250.4);
    expect(s.cardsTotal).toBe(250.4);
    expect(s.next.total).toBe(Math.round((s.next.cards.reduce((t: number, c: any) => t + c.amount, 0) + s.next.bills.reduce((t: number, e: any) => t + e.amount, 0)) * 100) / 100);
    expect(s.next.cards.length + s.next.outside.length).toBe(1);
    const all = await call(`/banks/item-nu/transactions?month=${thisMonth}`);
    expect(all.body).toHaveLength(4);
  });

  it("metas: reserva, limite do investimento e plano", async () => {
    const over = await call("/goals", "POST", { name: "X", target: 1000, deadline: "2099-01", priority: 1, allocations: [{ investmentId: "inv-2", amount: 6000 }] });
    expect(over.status).toBe(400);
    expect(over.body.error).toContain("livres");

    const g1 = await call("/goals", "POST", { name: "Reserva", target: 30000, deadline: "2099-01", priority: 1, allocations: [{ investmentId: "inv-1", amount: 8000 }] });
    expect(g1.status).toBe(201);
    const g2 = await call("/goals", "POST", { name: "Viagem", target: 8000, deadline: "2099-01", priority: 2, allocations: [{ investmentId: "inv-1", amount: 2000 }, { investmentId: "inv-2", amount: 1000 }] });
    expect(g2.status).toBe(201);
    const full = await call("/goals", "POST", { name: "Z", target: 100, deadline: "2099-01", priority: 3, allocations: [{ investmentId: "inv-1", amount: 1 }] });
    expect(full.status).toBe(400);

    const goals = (await call("/goals")).body;
    expect(goals.reserved).toBe(11000);
    expect(goals.free).toBe(4000);
    expect(goals.goals.map((g: any) => g.name)).toEqual(["Reserva", "Viagem"]);
    expect(goals.goals[0].saved).toBe(8000);
    expect(goals.investments.find((i: any) => i.id === "inv-1").reserved).toBe(10000);

    const upd = await call(`/goals/${g2.body.id}`, "PUT", { name: "Viagem", target: 8000, deadline: "2099-01", priority: 2, allocations: [{ investmentId: "inv-1", amount: 2000 }] });
    expect(upd.status).toBe(200);
    expect((await call(`/goals/${g2.body.id}`, "DELETE")).status).toBe(200);
    expect((await call("/goals")).body.reserved).toBe(8000);
  });

  it("cartões: histórico de faturas e compras do mês", async () => {
    const history = (await call("/cards/history")).body;
    expect(history.banks).toEqual([{ itemId: "item-nu", name: "Nubank" }]);
    expect(history.months).toHaveLength(1);
    expect(history.months[0].values).toEqual([250.4]);
    expect(history.months[0].estimated).toEqual([false]);

    const card = (await call(`/cards/item-nu/transactions?month=${thisMonth}`)).body;
    expect(card.total).toBe(250.4);
    expect(card.transactions).toHaveLength(3);
    expect(card.categories[0]).toEqual({ category: "Restaurantes", total: 100 });

    const purchases = (await call(`/cards/purchases?month=${thisMonth}`)).body;
    expect(purchases.groups.map((g: any) => [g.name, g.total, g.transactions.length])).toEqual([["Nubank", 250.4, 3]]);
  });

  it("DRE: salário menos faturas e contas fixas", async () => {
    const dueMonth = (await call("/cards/history")).body.months[0].month;
    const dre = (await call(`/dre?month=${dueMonth}`)).body;
    expect(dre.salary).toBe(3500);
    expect(dre.cardsTotal).toBe(250.4);
    expect(dre.billsTotal).toBe(519.9);
    expect(dre.result).toBe(2729.7);

    expect((await call("/dre/salary", "PUT", { amount: 4000 })).status).toBe(200);
    const after = (await call(`/dre?month=${dueMonth}`)).body;
    expect(after.income).toHaveLength(1);
    expect(after.result).toBe(3229.7);

    const lines = [...after.cards, ...after.bills];
    for (const l of lines) {
      expect((await call("/dre/checks", "PUT", { month: dueMonth, lineId: l.id, paid: true })).status).toBe(200);
    }
    const paid = (await call(`/dre?month=${dueMonth}`)).body;
    expect(paid.allPaid).toBe(true);
    expect(paid.remaining).toBe(0);
    expect(paid.paidTotal).toBe(770.3);

    await call("/dre/checks", "PUT", { month: dueMonth, lineId: after.cards[0].id, paid: false });
    const partial = (await call(`/dre?month=${dueMonth}`)).body;
    expect(partial.allPaid).toBe(false);
    expect(partial.remaining).toBe(250.4);
    expect((await call("/dre/checks", "PUT", { month: dueMonth, lineId: "x:1", paid: true })).status).toBe(404);
  });

  it("metas: check-list mensal soma ao guardado", async () => {
    const goal = (await call("/goals")).body.goals[0];
    expect(goal.start).toBe(thisMonth);
    expect((await call(`/goals/${goal.id}/checks`, "PUT", { month: thisMonth, done: true })).status).toBe(200);
    const checked = (await call("/goals")).body.goals[0];
    expect(checked.checks).toEqual([{ month: thisMonth, amount: goal.requiredMonthly }]);
    expect(checked.saved).toBe(Math.round((goal.saved + goal.requiredMonthly) * 100) / 100);
    expect((await call(`/goals/${goal.id}/checks`, "PUT", { month: thisMonth, done: false })).status).toBe(200);
    expect((await call("/goals")).body.goals[0].saved).toBe(goal.saved);
    expect((await call("/goals/999/checks", "PUT", { month: thisMonth, done: true })).status).toBe(404);
  });

  it("logout encerra a sessão", async () => {
    await call("/auth/logout", "POST");
    cookie = "";
    expect((await call("/summary")).status).toBe(401);
  });
});

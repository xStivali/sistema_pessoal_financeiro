// Rotas de dados: visão geral, cartões, DRE, lançamentos manuais e metas.

import { Hono } from "hono";
import { z } from "zod";
import { createEntry, deleteEntry, listEntries, setPaid, updateAmount, updateEntry } from "../services/entries.js";
import { getCardHistory } from "../services/cards.js";
import { getDre, setDreCheck, setSalary } from "../services/dre.js";
import { createGoal, deleteGoal, GoalError, getGoals, setGoalCheck, updateGoal } from "../services/goals.js";
import { getBankTransactions, getCardTransactions, getMonthPurchases, getSummary } from "../services/summary.js";
import { amountBody, checkBody, dreCheckBody, entryBody, goalBody, idParam, monthQuery, paidBody, validate } from "./validation.js";

const itemParam = z.object({ itemId: z.string().min(1).max(100) });
const today = () => new Date().toISOString().slice(0, 10);

const notFound = { error: "Não encontrado." };

export const summaryRoutes = new Hono()
  .get("/", validate("query", monthQuery), async (c) => c.json(await getSummary(c.req.valid("query").month)));

export const bankRoutes = new Hono()
  .get("/:itemId/transactions", validate("param", itemParam), validate("query", monthQuery), async (c) =>
    c.json(await getBankTransactions(c.req.valid("param").itemId, c.req.valid("query").month)));

export const cardRoutes = new Hono()
  .get("/history", async (c) => c.json(await getCardHistory(today())))
  .get("/purchases", validate("query", monthQuery), async (c) => c.json(await getMonthPurchases(c.req.valid("query").month)))
  .get("/:itemId/transactions", validate("param", itemParam), validate("query", monthQuery), async (c) =>
    c.json(await getCardTransactions(c.req.valid("param").itemId, c.req.valid("query").month)));

export const dreRoutes = new Hono()
  .get("/", validate("query", monthQuery), async (c) => c.json(await getDre(c.req.valid("query").month, today())))
  .put("/salary", validate("json", amountBody), async (c) => {
    await setSalary(c.req.valid("json").amount);
    return c.json({ ok: true });
  })
  .put("/checks", validate("json", dreCheckBody), async (c) => {
    const { month, lineId, paid } = c.req.valid("json");
    return (await setDreCheck(month, lineId, paid)) ? c.json({ ok: true }) : c.json(notFound, 404);
  });

export const entryRoutes = new Hono()
  .get("/", validate("query", monthQuery), async (c) => c.json(await listEntries(c.req.valid("query").month)))
  .post("/", validate("json", entryBody), async (c) => c.json(await createEntry(c.req.valid("json")), 201))
  .put("/:id", validate("param", idParam), validate("json", entryBody), async (c) => {
    const row = await updateEntry(c.req.valid("param").id, c.req.valid("json"));
    return row ? c.json(row) : c.json(notFound, 404);
  })
  .put("/:id/amount", validate("param", idParam), validate("json", amountBody), async (c) => {
    const result = await updateAmount(c.req.valid("param").id, c.req.valid("json").amount);
    if (result === "not_found") return c.json(notFound, 404);
    if (result === "locked") return c.json({ error: "Este valor é travado." }, 403);
    return c.json({ ok: true });
  })
  .put("/:id/paid", validate("param", idParam), validate("json", paidBody), async (c) => {
    const { month, paid } = c.req.valid("json");
    await setPaid(c.req.valid("param").id, month, paid);
    return c.json({ ok: true });
  })
  .delete("/:id", validate("param", idParam), async (c) =>
    (await deleteEntry(c.req.valid("param").id)) ? c.json({ ok: true }) : c.json(notFound, 404));

export const goalRoutes = new Hono()
  .get("/", async (c) => c.json(await getGoals()))
  .post("/", validate("json", goalBody), async (c) => c.json(await createGoal(c.req.valid("json")), 201))
  .put("/:id", validate("param", idParam), validate("json", goalBody), async (c) => {
    const goal = await updateGoal(c.req.valid("param").id, c.req.valid("json"));
    return goal ? c.json(goal) : c.json(notFound, 404);
  })
  .put("/:id/checks", validate("param", idParam), validate("json", checkBody), async (c) => {
    const { month, done } = c.req.valid("json");
    return (await setGoalCheck(c.req.valid("param").id, month, done)) ? c.json({ ok: true }) : c.json(notFound, 404);
  })
  .delete("/:id", validate("param", idParam), async (c) =>
    (await deleteGoal(c.req.valid("param").id)) ? c.json({ ok: true }) : c.json(notFound, 404));

export { GoalError };

import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { readSession } from "../auth/session.js";
import { env } from "../env.js";
import { syncAll } from "../pluggy/sync.js";

function isCron(header: string | undefined): boolean {
  const expected = Buffer.from(`Bearer ${env.cronSecret}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const syncRoutes = new Hono()
  // Vercel Cron (GET com Authorization: Bearer CRON_SECRET)
  .get("/", async (c) => {
    if (!isCron(c.req.header("authorization"))) return c.json({ error: "Não autorizado." }, 401);
    return c.json(await syncAll());
  })
  // Botão "Atualizar"
  .post("/", async (c) => {
    if (!(await readSession(c))) return c.json({ error: "Não autenticado." }, 401);
    return c.json(await syncAll());
  });

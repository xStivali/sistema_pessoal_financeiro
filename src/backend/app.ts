// Aplicação HTTP: todas as rotas ficam sob /api.

import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { readSession } from "./auth/session.js";
import { authRoutes } from "./routes/auth.js";
import { bankRoutes, cardRoutes, dreRoutes, entryRoutes, GoalError, goalRoutes, summaryRoutes } from "./routes/finance.js";
import { syncRoutes } from "./routes/sync.js";

const PUBLIC = new Set(["/api/auth/login", "/api/auth/logout", "/api/auth/me", "/api/sync"]);

export const app = new Hono().basePath("/api");

app.use(secureHeaders());

app.use(async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (PUBLIC.has(c.req.path.replace(/\/$/, ""))) return next();
  if (!(await readSession(c))) return c.json({ error: "Não autenticado." }, 401);
  return next();
});

app.route("/auth", authRoutes);
app.route("/sync", syncRoutes);
app.route("/summary", summaryRoutes);
app.route("/banks", bankRoutes);
app.route("/cards", cardRoutes);
app.route("/dre", dreRoutes);
app.route("/entries", entryRoutes);
app.route("/goals", goalRoutes);

app.notFound((c) => c.json({ error: "Rota não encontrada." }, 404));

app.onError((err, c) => {
  if (err instanceof GoalError) return c.json({ error: err.message }, 400);
  console.error(err);
  return c.json({ error: "Erro interno." }, 500);
});

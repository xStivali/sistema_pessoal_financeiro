import { Hono } from "hono";
import { checkCredentials, isBlocked, recordAttempt } from "../auth/login.js";
import { clearSession, createSession, readSession } from "../auth/session.js";
import { getState } from "../services/state.js";
import { clientIp } from "./ip.js";
import { loginBody, validate } from "./validation.js";

export const authRoutes = new Hono()
  .post("/login", validate("json", loginBody), async (c) => {
    const ip = clientIp(c);
    if (await isBlocked(ip)) {
      return c.json({ error: "Muitas tentativas. Tente novamente em 15 minutos." }, 429);
    }
    const { email, password, otp } = c.req.valid("json");
    const ok = await checkCredentials(email, password, otp);
    await recordAttempt(ip, ok);
    if (!ok) return c.json({ error: "E-mail, senha ou código inválidos." }, 401);
    await createSession(c, email.trim().toLowerCase());
    return c.json({ ok: true });
  })
  .post("/logout", (c) => {
    clearSession(c);
    return c.json({ ok: true });
  })
  .get("/me", async (c) => {
    const email = await readSession(c);
    if (!email) return c.json({ error: "Não autenticado." }, 401);
    return c.json({ email, lastSync: await getState("last_sync") });
  });

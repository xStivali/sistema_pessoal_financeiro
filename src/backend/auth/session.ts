// Sessão em cookie httpOnly assinado (JWT HS256).

import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { sign, verify } from "hono/jwt";
import { env } from "../env.js";

const COOKIE = "mf_session";
const MAX_AGE = 60 * 60 * 24 * 7;

export async function createSession(c: Context, email: string) {
  const now = Math.floor(Date.now() / 1000);
  const token = await sign({ sub: email, iat: now, exp: now + MAX_AGE }, env.sessionSecret, "HS256");
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "Strict",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function readSession(c: Context): Promise<string | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  try {
    const payload = await verify(token, env.sessionSecret, "HS256");
    return typeof payload.sub === "string" && payload.sub === env.appEmail ? payload.sub : null;
  } catch {
    return null;
  }
}

export function clearSession(c: Context) {
  deleteCookie(c, COOKIE, { path: "/" });
}

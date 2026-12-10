// Verificação de e-mail + senha + código TOTP, com bloqueio por tentativas.

import bcrypt from "bcryptjs";
import { and, count, eq, gte } from "drizzle-orm";
import { verify as verifyTotp } from "otplib";
import { db, schema } from "../db/client.js";
import { env } from "../env.js";
import { getState, setState } from "../services/state.js";

const { loginAttempts } = schema;

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_GLOBAL = 20;
const TOTP_STEP = 30;

export async function isBlocked(ip: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS);
  const failed = and(eq(loginAttempts.success, false), gte(loginAttempts.createdAt, since));
  const [[byIp], [global]] = await Promise.all([
    db().select({ n: count() }).from(loginAttempts).where(and(failed, eq(loginAttempts.ip, ip))),
    db().select({ n: count() }).from(loginAttempts).where(failed),
  ]);
  return (byIp?.n ?? 0) >= MAX_PER_IP || (global?.n ?? 0) >= MAX_GLOBAL;
}

export async function recordAttempt(ip: string, success: boolean) {
  await db().insert(loginAttempts).values({ ip, success });
}

async function checkTotp(token: string): Promise<boolean> {
  const last = await getState("totp_last_step");
  const result = await verifyTotp({
    secret: env.appTotpSecret,
    token,
    epochTolerance: TOTP_STEP,
    ...(last ? { afterTimeStep: Number(last) } : {}),
  });
  if (!result.valid) return false;
  const step = "epoch" in result
    ? Math.floor((result.epoch > 1e11 ? result.epoch / 1000 : result.epoch) / TOTP_STEP)
    : Math.floor(Date.now() / 1000 / TOTP_STEP) + result.delta;
  await setState("totp_last_step", String(step));
  return true;
}

export async function checkCredentials(email: string, password: string, otp: string): Promise<boolean> {
  const emailOk = email.trim().toLowerCase() === env.appEmail;
  const passwordOk = await bcrypt.compare(password, env.appPasswordHash);
  if (!emailOk || !passwordOk) return false;
  return checkTotp(otp.trim());
}

import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { currentMonth, isMonth } from "../../shared/month.js";
import { round2 } from "../services/money.js";

const money = z.number().finite().nonnegative().max(1_000_000_000).transform(round2);
const month = z.string().refine(isMonth, "Mês inválido (use AAAA-MM).");

export const monthQuery = z.object({
  month: month.optional().transform((m) => m ?? currentMonth()),
});

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const loginBody = z.object({
  email: z.string().max(200),
  password: z.string().max(200),
  otp: z.string().regex(/^\d{6}$/, "Código deve ter 6 dígitos."),
});

export const entryBody = z.object({
  kind: z.enum(["income", "expense", "receivable"]),
  name: z.string().trim().min(1).max(80),
  amount: money,
  dueDay: z.number().int().min(1).max(31).nullable(),
  category: z.string().trim().min(1).max(40),
  paidByItemId: z.string().max(100).nullable(),
  recurring: z.boolean(),
  locked: z.boolean().default(false),
  month: month.nullable(),
}).refine((e) => e.recurring || e.kind === "receivable" || e.month !== null, {
  message: "Informe o mês de um lançamento que não se repete.",
});

export const amountBody = z.object({ amount: money });

export const paidBody = z.object({ month, paid: z.boolean() });

/** Validador que responde { error } com a primeira mensagem do zod. */
export const validate = <T extends z.ZodType>(target: "json" | "query" | "param", schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return c.json({ error: result.error.issues[0]?.message ?? "Dados inválidos." }, 400);
    }
  });

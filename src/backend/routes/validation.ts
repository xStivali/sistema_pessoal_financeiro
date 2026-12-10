import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { currentMonth, isMonth } from "../../shared/month.js";
import { round2 } from "../services/plan.js";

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

export const checkBody = z.object({ month, done: z.boolean() });

export const dreCheckBody = z.object({ month, lineId: z.string().min(3).max(120), paid: z.boolean() });

export const goalBody = z.object({
  name: z.string().trim().min(1).max(80),
  target: money.refine((n) => n > 0, "Valor alvo deve ser maior que zero."),
  deadline: month,
  priority: z.number().int().min(1).max(99),
  allocations: z.array(z.object({ investmentId: z.string().min(1).max(100), amount: money })).max(50),
});

/** Validador que responde { error } com a primeira mensagem do zod. */
export const validate = <T extends z.ZodType>(target: "json" | "query" | "param", schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return c.json({ error: result.error.issues[0]?.message ?? "Dados inválidos." }, 400);
    }
  });

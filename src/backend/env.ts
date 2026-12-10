// Variáveis de ambiente, lidas sob demanda (scripts usam só parte delas).

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

export const env = {
  get pluggyClientId() { return required("PLUGGY_CLIENT_ID"); },
  get pluggyClientSecret() { return required("PLUGGY_CLIENT_SECRET"); },
  /** "Nubank:uuid,BB:uuid" — o nome antes de ":" é opcional. */
  get pluggyItems(): { id: string; label?: string }[] {
    return required("PLUGGY_ITEM_IDS").split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
      const i = s.lastIndexOf(":");
      return i === -1 ? { id: s } : { id: s.slice(i + 1).trim(), label: s.slice(0, i).trim() };
    });
  },
  get databaseUrl() { return required("DATABASE_URL"); },
  get appEmail() { return required("APP_EMAIL").toLowerCase(); },
  get appPasswordHash() { return required("APP_PASSWORD_HASH"); },
  get appTotpSecret() { return required("APP_TOTP_SECRET"); },
  get sessionSecret() { return required("SESSION_SECRET"); },
  get cronSecret() { return required("CRON_SECRET"); },
  get isProduction() { return process.env.NODE_ENV === "production" || !!process.env.VERCEL; },
};

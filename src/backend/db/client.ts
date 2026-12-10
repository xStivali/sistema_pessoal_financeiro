import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env.js";
import * as schema from "./schema.js";

let instance: ReturnType<typeof create> | undefined;

// Funciona com qualquer Postgres (Supabase, Neon...). prepare: false para poolers em modo transação.
function create() {
  return drizzle(postgres(env.databaseUrl, { prepare: false, max: 1 }), { schema });
}

export function db() {
  instance ??= create();
  return instance;
}

export { schema };

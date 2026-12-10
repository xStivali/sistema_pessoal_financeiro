import { eq } from "drizzle-orm";
import { db, schema } from "../db/client.js";

const { syncState } = schema;

export async function getState(key: string): Promise<string | null> {
  const [row] = await db().select().from(syncState).where(eq(syncState.key, key)).limit(1);
  return row?.value ?? null;
}

export async function setState(key: string, value: string): Promise<void> {
  await db().insert(syncState).values({ key, value })
    .onConflictDoUpdate({ target: syncState.key, set: { value } });
}

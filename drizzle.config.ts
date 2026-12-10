import { defineConfig } from "drizzle-kit";

process.loadEnvFile?.("src/backend/.env");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/backend/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});

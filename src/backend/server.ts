// Servidor local para desenvolvimento (na Vercel quem roda é api/index.ts).

import { serve } from "@hono/node-server";
import { app } from "./app.js";

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port }, () => {
  console.log(`API em http://localhost:${port}/api`);
});

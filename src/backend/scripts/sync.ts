// npm run sync — sincroniza Pluggy → banco de dados pelo terminal.

import { syncAll } from "../pluggy/sync.js";

const result = await syncAll();
console.table(result.items);
process.exit(0);

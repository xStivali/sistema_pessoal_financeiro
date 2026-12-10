// npm run pluggy:check — confere a conexão com o Pluggy sem gravar nada.

import { env } from "../env.js";
import { pluggy } from "../pluggy/client.js";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

for (const { id, label } of env.pluggyItems) {
  try {
    const item = await pluggy().fetchItem(id);
    console.log(`\n■ ${label ?? item.connector.name}  (status: ${item.status})`);

    const { results: accounts } = await pluggy().fetchAccounts(id);
    for (const a of accounts) {
      const txs = await pluggy().fetchAllTransactions(a.id, { dateFrom: since });
      console.log(`  ${a.subtype.padEnd(16)} ${a.marketingName ?? a.name}  saldo ${brl(a.balance)}  · ${txs.length} transações em 30 dias`);
      for (const t of txs.slice(0, 3)) {
        console.log(`      ${new Date(t.date).toISOString().slice(0, 10)}  ${t.type.padEnd(6)} ${brl(Math.abs(t.amount)).padStart(14)}  ${t.category ?? "-"}  ${t.description}`);
      }
    }

    const { results: investments } = await pluggy().fetchInvestments(id).catch(() => ({ results: [] }));
    for (const i of investments) console.log(`  INVESTIMENTO     ${i.name}  ${brl(i.balance)}`);
  } catch (err) {
    console.error(`\n✕ item ${id}: ${(err as Error).message}`);
  }
}

// Detecta dinheiro que só mudou de conta (fatura paga, transferência entre contas próprias).

const TRANSFER_LIKE = new Set([
  "Transfers", "Same person transfer", "Transfer - PIX", "Transfer - TED", "Credit card payment",
]);

const MAX_DAYS = 2;

export interface MovementRow {
  id: string;
  accountId: string;
  date: string;
  amount: number;
  direction: string;
  category: string | null;
}

const isTransferLike = (category: string | null) => category === null || TRANSFER_LIKE.has(category);
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** Ids das saídas que têm uma entrada de mesmo valor em outra conta própria, em até 2 dias. */
export function internalTransfers(rows: MovementRow[]): Set<string> {
  const credits = rows.filter((r) => r.direction === "CREDIT" && isTransferLike(r.category));
  const used = new Set<string>();
  const internal = new Set<string>();

  for (const debit of rows) {
    if (debit.direction !== "DEBIT" || !isTransferLike(debit.category)) continue;
    const match = credits.find((c) => !used.has(c.id)
      && c.accountId !== debit.accountId
      && Math.abs(c.amount - debit.amount) < 0.005
      && days(c.date, debit.date) <= MAX_DAYS);
    if (match) {
      used.add(match.id);
      internal.add(debit.id);
    }
  }
  return internal;
}

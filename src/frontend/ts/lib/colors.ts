// Cores de identidade dos bancos, usadas em todos os gráficos.

/** Roxo levemente clareado para ter contraste no fundo escuro. */
const BANK_COLORS: { match: RegExp; color: string }[] = [
  { match: /\bxp\b/i, color: "#f2f2f2" },
  { match: /nubank|\bnu\b/i, color: "#9b3df0" },
  { match: /banco do brasil|\bbb\b/i, color: "#f5e23a" },
];

/** Bancos sem cor própria usam a paleta categórica, na ordem. */
const FALLBACK = ["#338ced", "#e76624"];

export const FIXED_COLOR = "#00a888";

export function bankColors(names: string[]): string[] {
  let next = 0;
  return names.map((n) => BANK_COLORS.find((b) => b.match.test(n))?.color ?? FALLBACK[next++ % FALLBACK.length]!);
}

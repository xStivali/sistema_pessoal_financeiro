import type { GoalStatus } from "../../../shared/types";

const brlFormat = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const brl = (n: number) => brlFormat.format(n);

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(y ?? 2000, (m ?? 1) - 1, 1).toLocaleDateString("pt-BR", { month: "long" });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

export function monthShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(y ?? 2000, (m ?? 1) - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return `${name}/${y}`;
}

export function dayMonth(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return `${d}/${m}`;
}

export function syncLabel(iso: string | null): string {
  if (!iso) return "Nunca";
  const date = new Date(iso);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const today = new Date().toDateString() === date.toDateString();
  return today ? `Hoje, ${time}` : `${date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${time}`;
}

/** "1.234,56" ou "1234.56" → 1234.56 */
export function parseMoney(text: string): number {
  const clean = text.trim().replace(/[^\d,.-]/g, "");
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : NaN;
}

export function moneyInput(n: number): string {
  return n.toFixed(2).replace(".", ",");
}

export const GOAL_STATUS: Record<GoalStatus, { label: string; badge: string }> = {
  done: { label: "Concluída", badge: "badge-good" },
  on_track: { label: "No ritmo", badge: "badge-good" },
  behind: { label: "Não cabe no prazo", badge: "badge-critical" },
  waiting: { label: "Aguardando sobra", badge: "badge-warning" },
};

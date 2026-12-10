// Mês no formato "YYYY-MM", sempre no fuso de São Paulo.

export type Month = string;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonth(value: unknown): value is Month {
  return typeof value === "string" && MONTH_RE.test(value);
}

export function currentMonth(date = new Date()): Month {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).format(date);
}

function parts(month: Month): [number, number] {
  const [y, m] = month.split("-").map(Number);
  return [y ?? 0, m ?? 1];
}

export function addMonths(month: Month, n: number): Month {
  const [y, m] = parts(month);
  const total = y * 12 + (m - 1) + n;
  const year = Math.floor(total / 12);
  const mon = (total % 12) + 1;
  return `${year}-${String(mon).padStart(2, "0")}`;
}

export function monthsBetween(from: Month, to: Month): number {
  const [fy, fm] = parts(from);
  const [ty, tm] = parts(to);
  return (ty - fy) * 12 + (tm - fm);
}

/** Primeiro dia do mês e primeiro dia do mês seguinte ("YYYY-MM-DD"). */
export function monthRange(month: Month): { start: string; end: string } {
  return { start: `${month}-01`, end: `${addMonths(month, 1)}-01` };
}

export function monthOf(isoDate: string): Month {
  return isoDate.slice(0, 7);
}

// Estrutura comum das páginas logadas: menu, seletor de mês, atualizar e sair.

import { addMonths, currentMonth, isMonth } from "../../../shared/month";
import type { MeDTO } from "../../../shared/types";
import { api } from "./api";
import { $, errorMessage, esc, toast } from "./dom";
import { monthLabel, syncLabel } from "./format";

const NAV = [
  { href: "/index.html", page: "index", label: "Visão geral", icon: '<path d="M3 13h8V3H3zM13 21h8v-8h-8zM13 3v6h8V3zM3 21h8v-4H3z"/>' },
  { href: "/dre.html", page: "dre", label: "DRE", icon: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>' },
  { href: "/metas.html", page: "metas", label: "Metas", icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>' },
];

const SYNC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';

interface ShellOptions {
  page: "index" | "dre" | "metas";
  /** Botões extras, à esquerda de "Atualizar". */
  actions?: string;
  withMonth?: boolean;
  onMonthChange?: (month: string) => void;
  onSynced?: () => void;
}

export function getMonth(): string {
  const param = new URLSearchParams(location.search).get("month");
  return isMonth(param) ? param : currentMonth();
}

function setMonth(month: string) {
  const url = new URL(location.href);
  url.searchParams.set("month", month);
  history.replaceState(null, "", url);
}

export async function initShell(opts: ShellOptions) {
  const sidebar = $(".sidebar");
  sidebar.innerHTML = `
    <a class="brand" href="/index.html"><span class="brand-mark">MF</span> Meu Financeiro</a>
    <nav class="nav" aria-label="Principal">
      ${NAV.map((n) => `<a href="${n.href}"${n.page === opts.page ? ' aria-current="page"' : ""}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${n.icon}</svg>${n.label}</a>`).join("")}
    </nav>
    <div class="sidebar-footer"><div class="muted">Última sincronização</div><div id="last-sync">…</div></div>`;

  const actions = $(".topbar-actions");
  actions.innerHTML = `
    ${opts.withMonth ? `<div class="month-picker" aria-label="Mês">
      <button type="button" data-step="-1" aria-label="Mês anterior">‹</button>
      <span id="month-label"></span>
      <button type="button" data-step="1" aria-label="Próximo mês">›</button>
    </div>` : ""}
    ${opts.actions ?? ""}
    <button class="btn" type="button" id="sync-btn">${SYNC_ICON} Atualizar</button>
    <button class="btn btn-ghost" type="button" id="logout-btn">Sair</button>`;

  if (opts.withMonth) {
    const label = $("#month-label");
    label.textContent = monthLabel(getMonth());
    actions.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const month = addMonths(getMonth(), Number(btn.dataset.step));
        setMonth(month);
        label.textContent = monthLabel(month);
        opts.onMonthChange?.(month);
      }));
  }

  const syncBtn = $<HTMLButtonElement>("#sync-btn");
  syncBtn.addEventListener("click", async () => {
    syncBtn.disabled = true;
    syncBtn.classList.add("is-loading");
    try {
      const result = await api<{ items: { institution: string; error?: string }[]; finishedAt: string }>("/sync", "POST");
      const failed = result.items.filter((i) => i.error);
      $("#last-sync").textContent = syncLabel(result.finishedAt);
      if (failed.length) toast(`Falha ao atualizar: ${failed.map((f) => f.institution).join(", ")}`, "error");
      else toast("Dados atualizados.");
      opts.onSynced?.();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      syncBtn.disabled = false;
      syncBtn.classList.remove("is-loading");
    }
  });

  $("#logout-btn").addEventListener("click", async () => {
    await api("/auth/logout", "POST").catch(() => undefined);
    location.href = "/login.html";
  });

  try {
    const me = await api<MeDTO>("/auth/me");
    $("#last-sync").textContent = syncLabel(me.lastSync);
  } catch {
    location.href = "/login.html";
  }
}


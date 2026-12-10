// Utilitários de DOM. Todo texto vindo da API passa por esc().

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

export function $<T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Elemento não encontrado: ${selector}`);
  return el;
}

export function toast(message: string, kind: "success" | "error" = "success") {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.remove(), 4000);
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Erro inesperado.";
}

const LOGOS: { match: RegExp; file: string; cls: string }[] = [
  { match: /nubank|\bnu\b/i, file: "nubank.svg", cls: "logo-nubank" },
  { match: /\bxp\b/i, file: "xp.svg", cls: "logo-xp" },
  { match: /banco do brasil|\bbb\b/i, file: "bb.svg", cls: "logo-bb" },
];

/** Logo do banco pelo nome; sem logo conhecido, mostra as iniciais. */
export function bankLogo(name: string, extraClass = ""): string {
  const logo = LOGOS.find((l) => l.match.test(name));
  if (logo) return `<span class="logo ${logo.cls} ${extraClass}"><img src="/img/bancos/${logo.file}" alt="${esc(name)}"></span>`;
  const words = name.split(/\s+/).filter((w) => w.length > 2);
  const initials = (words.length > 1 ? words.map((w) => w[0]).join("") : name).slice(0, 2).toUpperCase();
  return `<span class="logo ${extraClass}">${esc(initials)}</span>`;
}

export function bars(items: { category: string; total: number }[], total: number, scope: string): string {
  const max = Math.max(...items.map((i) => i.total), 0);
  if (!items.length) return `<p class="muted small">Sem gastos.</p>`;
  return `<ul class="bars">${items.map((i) => {
    const pct = total > 0 ? Math.round((i.total / total) * 100) : 0;
    const width = max > 0 ? ((i.total / max) * 100).toFixed(1) : "0";
    const value = i.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    return `<li class="bar-row" data-tip="${esc(`${i.category} · ${value} · ${pct}% ${scope}`)}">
      <span class="bar-name">${esc(i.category)}</span>
      <span class="bar-track"><span class="bar-fill" style="--w:${width}%"></span></span>
      <span class="bar-value money">${esc(value)}</span>
    </li>`;
  }).join("")}</ul>`;
}

/** Janela modal (<dialog>). titleHtml já deve vir escapado. */
export function openModal(titleHtml: string, bodyHtml: string, wide = false): HTMLDialogElement {
  const dialog = document.createElement("dialog");
  dialog.className = `modal${wide ? " modal-wide" : ""}`;
  dialog.innerHTML = `<div class="modal-box">
    <div class="modal-head"><h2>${titleHtml}</h2><button class="icon-btn" type="button" data-close aria-label="Fechar">✕</button></div>
    <div class="modal-body">${bodyHtml}</div>
  </div>`;
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target === dialog || target.closest("[data-close]")) dialog.close();
  });
  dialog.showModal();
  return dialog;
}

# Meu Financeiro

Sistema pessoal de controle financeiro. Junta os gastos dos bancos (via [Pluggy](https://pluggy.ai) / Open Finance) com contas lançadas à mão, mostra para onde o dinheiro vai e calcula um plano de ação para cada meta. Feito para um único usuário, com login protegido por senha + código do autenticador.

## Funcionalidades

- **Visão geral** — fatura atual de cada cartão (fechada ou aberta, com datas de fechamento e vencimento); clique no cartão para ver as compras do mês, em lista ou por categoria.
- **Contas fixas manuais** (faculdade, consórcio…) com valor editável direto no card, ou travado.
- **Histórico de faturas** — gráfico de barras por mês, uma barra por banco.
- **DRE do mês** — salário menos faturas de cartão e contas fixas, com o resultado em verde ou vermelho.
- **Metas** com plano de ação calculado (sem IA): aporte necessário, prazo realista no ritmo atual, cortes sugeridos por categoria e check-list mensal do que foi guardado.
- Sincronização diária automática (Vercel Cron) e botão "Atualizar".

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | HTML + CSS + TypeScript, Vite (multi-página) |
| Backend | TypeScript, Hono, funções da Vercel |
| Banco | Postgres (Supabase) + Drizzle ORM |
| Dados bancários | Pluggy SDK (Meu Pluggy) |
| Autenticação | bcrypt + TOTP (otplib) + cookie JWT httpOnly |
| Testes | Vitest + PGlite (Postgres em memória) |

## Estrutura

```
api/index.ts                 Entrada da função na Vercel (repassa /api/* para o Hono)
src/
  shared/                    Código usado pelo front e pelo back
    month.ts                 Datas no formato AAAA-MM (fuso de São Paulo)
    types.ts                 Contratos da API
  backend/
    app.ts                   App Hono: middlewares, rotas e erros
    server.ts                Servidor local de desenvolvimento
    env.ts                   Variáveis de ambiente
    db/                      Schema e conexão (Drizzle + postgres.js)
    auth/                    Sessão (cookie) e login (senha, TOTP, bloqueio)
    pluggy/                  Cliente, sincronização e categorias
    services/                Regras de negócio
      ledger.ts              Leitura de gastos e lançamentos, totais do mês
      summary.ts             Visão geral e compras de cada cartão
      cards.ts               Fatura atual e histórico de faturas
      dre.ts                 DRE do mês e salário
      entries.ts             Lançamentos manuais
      goals.ts               Metas, reservas e check-list mensal
      plan.ts                Cálculo do plano de ação (funções puras)
    routes/                  Rotas HTTP e validação (zod)
    scripts/                 Utilitários de terminal
  frontend/
    *.html                   Páginas: login, visão geral, DRE, metas
    css/style.css            Tema escuro
    ts/lib/                  API, formatação, DOM, janela modal, gráfico e layout comum
    ts/pages/                Script de cada página
tests/                       Testes do plano e da API ponta a ponta
```

## Rodando localmente

Requisitos: Node 22+, conta no Pluggy, banco Postgres no [Supabase](https://supabase.com) (plano gratuito; qualquer Postgres serve).

```bash
npm install
cp src/backend/.env.example src/backend/.env
```

1. **Pluggy** — no painel, adicione o conector *MeuPluggy* e autorize cada banco. Coloque os itemIds em `PLUGGY_ITEM_IDS` (ex.: `Nubank:uuid,XP:uuid`). Confira com `npm run pluggy:check`.
2. **Banco de dados** — preencha `DATABASE_URL` (no Supabase: Connect → Session pooler) e crie as tabelas com `npm run db:push`.
3. **Login** — `npm run credenciais` gera o hash da senha, o segredo do autenticador e os segredos de sessão e cron. Adicione a chave no app autenticador do celular.
4. **Primeira sincronização** — `npm run sync` (busca até 12 meses de histórico).
5. `npm run dev` → http://localhost:5173

| Script | O que faz |
|---|---|
| `npm run dev` | API (porta 3000) + frontend (porta 5173) |
| `npm test` | Testes |
| `npm run typecheck` | Checagem de tipos do back e do front |
| `npm run build` | Gera o frontend em `dist/` |

## Deploy na Vercel

1. Importe o repositório na Vercel (as configurações vêm do `vercel.json`).
2. Cadastre as mesmas variáveis do `.env` em *Settings → Environment Variables* (o hash da senha sem aspas).
3. O cron chama `/api/sync` todo dia às 06:00 (horário de Brasília).

## Segurança

- Credenciais só em variáveis de ambiente; o frontend nunca fala com o Pluggy.
- Senha com bcrypt, código TOTP de uso único, bloqueio após 5 erros em 15 minutos.
- Sessão em cookie `httpOnly`, `Secure`, `SameSite=Strict`.
- Os dados deste repositório e dos testes são fictícios.

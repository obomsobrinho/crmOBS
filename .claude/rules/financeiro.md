---
paths:
  - "features/financeiro/**"
  - "app/api/financeiro/**"
  - "app/**/financeiro/**"
  - "lib/financeiro*.ts"
  - "supabase/migrations/*financeiro*"
  - "lib/agenda-leitura.ts"
  - "app/api/agenda/config/**"
  - "components/agenda/**"
  - "features/agenda/**"
---
# Financeiro (the tenant's own receivables and payables, `docs/plano-financeiro.md`; `docs/plano-financeiro-tabelas.md` wins over `docs/plano-financeiro-servico-unico.md`, which wins over the first)

Not the Atenda subscription (`billing.md`). Every name is prefixed `financeiro_`.

- The charging rules live in `lib/financeiro.ts`; SQL repeats only what its header lists. Change both together.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- Money is integer cents; due and payment dates are civil dates in Sao Paulo. Installment state is derived, never stored.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- A write happens only in a `financeiro_*` SQL function called by a route with `service_role`: lock, then the browser's key, then act, then one `financeiro_eventos` row. No delete path except the company purge and no browser write grant.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- `financeiro_eventos.detalhe` holds only ids, cents, dates, kinds and method. Never a name, phone, description, reference, note, reason or file path.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- A new refusal is `raise exception '<code>'` plus its line in `features/financeiro/erros.ts`.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- Owner only (403, `revalidar`): undo, discount (at creation too), renegotiate, cancel, "Corrigir", replacing a receipt, payables, creating, renaming, pricing and removing a service, and the payment methods. Totals and events are also refused by the database. Writes pass `ativa: true`.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- Every read takes `p_client_id` first and filters by it on top of RLS; lists also leave out the notices number (`p_fora`).  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- Who creates or cancels money tied to a contact takes `financeiro_travar_contato` BEFORE any row lock (creation, correction, contact deletion).  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- A screen shows the CURRENT contact name; the copy is refreshed by the trigger on `dados_cliente`, never by joining at read time. The naming rule lives in `lib/inbox.ts` and `financeiro_nome_do_contato`: change both.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- A rule or refusal changed in SQL or in a route changes in `features/financeiro/api/memoria.ts` too; the parity test of `testes/ponta-a-ponta.sql.test.ts` checks it, and a new `FonteFinanceiro` method enters that script.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- The AI never reads `financeiro_*` (`features/financeiro/ia-nao-le.test.ts`).  (why: docs/plano-financeiro.md)
- A new table with a phone column enters `lib/apagar-contato.ts`; money of a deleted contact stays, anonymized, by `apagar_contato_e_financeiro`.  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- A lançamento is items minus ONE discount on the whole; its parts are simple ("n de N", no "Entrada" label, no monthly charge).  (why: docs/adr/2026-12-27-financeiro-ledger-written-only-by-sql-functions.md)
- A service exists once, in `agenda_servicos` (also the only price list). NEVER add `preco` to `lerAgendaDoTenant` (`lib/agenda-leitura.ts`): it is the agent's read; screens read the price apart (`features/agenda/api/precos.ts`).  (why: docs/adr/2026-12-29-one-service-table-for-agenda-and-charges.md)
- A service that leaves the agenda is `na_agenda = false`, never `ativo = false` (that is removal). The `nucleo_*` functions check only `ativo`, so every agenda read filters `na_agenda`.  (why: docs/adr/2026-12-29-one-service-table-for-agenda-and-charges.md)
- Payment methods (ready and custom, labels, card installments) come only from `lib/financeiro.ts` (`FORMAS`, `opcoesDeForma`, `rotuloDaForma`) plus the company's settings; a custom one is turned off, never deleted.  (why: docs/plano-financeiro-servico-unico.md)
- A money field is `CampoDeValor` (`features/financeiro/components/pecas.tsx`), which fills from the cents. Never a second money input.  (why: docs/plano-financeiro.md)
- Items of table 2b of the spec are PROVISIONAL: never describe them as the owner's decision.  (why: docs/plano-financeiro.md)
- A charge is the service being done: it holds many appointments, installments and payments. "incluso" takes a past or future appointment and survives a move; "faltou" is past only. `financeiro_previstos` and its total leave included ones out: change both.  (why: docs/adr/2026-12-30-the-service-holds-appointments-installments-and-payments.md)
- Rescheduling cancels the appointment and writes a new one with `remarcado_de`: "incluso" follows it by trigger (`financeiro_levar_incluso`) once confirmed; whatever else hangs on an appointment follows the same way.  (why: docs/adr/2026-12-30-the-service-holds-appointments-installments-and-payments.md)
- Services are managed only on `/servicos` and by the montagem, both through the Serviços routes; the agenda settings never write them. A charge only saves a typed name or fills a missing price.  (why: docs/adr/2026-12-30-the-service-holds-appointments-installments-and-payments.md)
- The tables take `p_pular` and an exact total; a page function and its total share one WHERE: change both. The sheet, timeline, history and pickers stay incremental feeds.  (why: docs/adr/2026-12-30-management-tables-use-numbered-pages.md)
- Money in the contact card and list: `financeiro_abertos` and `financeiro_devedores` decide who owes and change together; a write that moves a balance invalidates the contact lists (`useAtualizarFinanceiro`). A money form is one component, opened over the page or in place through `NoLugar`, never copied. The service texts (`descricao`, `inclui`, `combinar_antes`) never reach the agent.  (why: docs/adr/2026-12-30-contact-card-in-tabs-and-money-in-the-contact-list.md)

# The service holds appointments, installments and payments

Date: 2026-12-30. Status: accepted, built on branch `claude/financeiro`, NOT released (migrations not applied).

## Context
A charge already held items, installments and payments, but an appointment could only be attached after it
happened. The owner decided that the appointment is part of the service (treatment), not the other way round.
Quotes are not part of this. Services also left the settings dialogs for a page of their own.

## Decision
- A charge (`financeiro_cobrancas`) IS the service being done for a contact. It has many appointments, many
  installments and many payments.
- An appointment past or future can be included (`situacao = 'incluso'`). "Faltou" stays past only. Moving an
  appointment drops only "Faltou": "incluso" is about the service, not the time.
- A reschedule is a canceled row plus a new one with `remarcado_de`, so a trigger on `agendamentos` moves the
  "incluso" answer to the new one once it is confirmed. Left behind, the new one showed in "Previstos" and later in
  "A confirmar", where the same service could be charged twice.
- `financeiro_previstos` and its total leave out an appointment included in a live charge, whose value is
  already in that charge.
- The contact card has a "Financeiro" block (`financeiro_contato_aberto`): one row per charge with a balance,
  and the lead is the sum of the rows.
- Services are managed on `/servicos` (owner only) through `financeiro_salvar_servico` and
  `financeiro_remover_servico`; the montagem writes through the same routes, line by line
  (`features/agenda/api/servicos-da-montagem.ts`). The one other writer is `financeiro_criar_cobranca`, which
  saves a typed name outside the agenda and fills a missing price.
- `agenda_salvar_servicos` is gone: saving the agenda settings writes only the rules, and turning the agenda on
  with no service in it is refused.

## Consequences
- The known limit "last save wins" of the agenda settings is gone.
- The montagem is no longer one transaction over the list: a failure can leave part of it saved, and a second
  try writes only what is missing.
- A canceled charge shows only the appointment that created it; the included ones are free again.

## Evidence
`features/financeiro/testes/ponta-a-ponta.sql.test.ts`, `features/financeiro/testes/leitura.sql.test.ts`,
`features/financeiro/testes/agenda-config.sql.test.ts`, `features/agenda/config-rota.test.ts` (local Postgres
where SQL).

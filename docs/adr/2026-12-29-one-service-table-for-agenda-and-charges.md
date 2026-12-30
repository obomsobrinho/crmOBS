# One service table for the agenda and the charges

Date: 2026-12-29. Status: accepted, built, NOT released (migrations not applied).

## Context
The agenda had its services (`agenda_servicos`) and the Financeiro had a second list
(`financeiro_servicos`) with the price. The same service was registered twice, and an appointment's value
was found by matching names. The owner decided that a service exists once: name, duration, value and whether
the agenda offers it. He also decided that the agent never tells the value of a service because of this work:
it follows only its prompt (`docs/plano-financeiro-servico-unico.md`, sections 1 and 2).

## Decision
- `agenda_servicos` is the single table. It gains `preco` (cents, null) and `na_agenda` (default true);
  `duracao_min` is required only while `na_agenda`. `financeiro_servicos` left the migrations (never applied,
  no data to move).
- Not the other way round (`financeiro_servicos` as the one table): `agendamentos.servico_id` and the live
  core functions already point at `agenda_servicos`, which is in production.
- A service leaves the agenda with `na_agenda = false` and stays chargeable; `ativo = false` is removal. A
  service typed in a charge is born outside the agenda.
- The price never reaches the agent: `lerAgendaDoTenant` (`lib/agenda-leitura.ts`) filters `na_agenda` and
  selects `id, nome, duracao_min` only. The agenda screens read the price apart
  (`features/agenda/api/precos.ts`).
- The core functions (`nucleo_*`) are not edited. `nucleo_inserir_horario` checks only `ativo`, so the app's
  filter is the guard: the agent can only offer and book what `lerAgendaDoTenant` returned.
- The value of an appointment that was not charged is the CURRENT price of its service, not a copy taken at
  booking.

## Consequences
- A new read of `agenda_servicos` for the agent or for the agenda must filter `na_agenda`. The database does
  not refuse a booking on a service outside the agenda.
- The change is additive on a production table, but the migrations go BEFORE the code: without `na_agenda`
  the new read fails and the live agent loses its agenda.
- The unique index on active names fails while a company has two active services with the same name. The
  release lists them first and the owner solves them by hand (`docs/plano-financeiro.md`, section 12).
- Changing a price changes what the past, unanswered appointments are expected to be worth. No charge changes.

## Evidence
`features/financeiro/testes/servico-unico.sql.test.ts` (local Postgres), `lib/agenda-leitura.test.ts` (the
exact fields the agent receives) and `features/agenda/config-rota.test.ts` (saving without a price keeps it).

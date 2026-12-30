# The contact card opens in tabs and the contact list says who owes

- Date: 2026-12-30
- Status: Accepted
- Areas: ui, data

## Context
The contact card was one long column: fields, money, notes, files and a timeline that grows without end. Who owed money was only visible inside the Financeiro page. The owner compared two prototypes and chose "Direção A".

## Decision
- Contatos shows the card in tabs, with the tab in the URL. "Resumo" answers "what do I have to do about this person". The conversation keeps the stacked card, because there the card is a side column read while answering; both use the same blocks.
- Money forms open in place inside the card (`NoLugar` around the same `Dialogo`), so there is one form, not two.
- The list reads the balances of the page's phones in a read of its own (`financeiro_abertos`), after the page. The filters "Em aberto" and "Com atraso" are part of the SQL of the page and of its total.
- Serviços is a list with the open service beside it. The new texts are for the team and never enter `lerAgendaDoTenant`, like the price.

## Consequences
- A payment invalidates the contact lists too.
- A field added to a card block appears in both cards.
- The filters by debt compare the phone spellings of the contact with the charges, so `financeiro_devedores` and `financeiro_abertos` change together.

## Evidence
`e2e/ficha-em-abas.design.spec.ts`, `e2e/servicos.design.spec.ts`, `features/contatos/testes/listas-em-paginas.sql.test.ts`, `features/financeiro/testes/ponta-a-ponta.sql.test.ts`.

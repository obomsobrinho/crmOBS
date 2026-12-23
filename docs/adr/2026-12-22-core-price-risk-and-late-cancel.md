# Core: registered price, person at risk, late cancel, and two bookings the code got wrong

- Date: 2026-12-22
- Status: Accepted (owner decisions of 2026-12-22; the date reading is technical)
- Area: agent-ai

## Context
Building the attendance sheet (clinic and law office) showed that four behaviors were undecided or wrong for a normal
company. The core refused to state any price, a rule born from OBS alone (2026-12-15). Nothing said what to do with a
person at risk, nor with a cancel under the company's notice period. And the core cancelled without telling the team,
which today's engine does.

## Decision
- **Price.** A price registered by the company is stated when asked. Not registered: no estimate, no range, call the
  team. A company that does not want to talk price says so in its own prompt. The OBS prompt gets "não falar preço"
  BEFORE its core goes `real`. The final check (`applyGuardrail`) still holds any value that is in no source.
- **Person at risk, every company.** Before anything else: one welcoming sentence, the immediate help (192 or emergency
  room, 188, 190, 180) and the team, with no diagnosis, slot or promise.
- **Late cancel or move.** Done anyway, after the person confirms. The AI never says it counts as a no-show, nor that
  there is or is not a charge; asked, it calls the team. After the appointment time it does not touch the agenda and
  calls the team.
- **Notice.** Every cancel by the core sends `textoDoAvisoDaAgenda` to the team, and under 24 hours it says so
  (`emCimaDaHora`, `lib/agenda.ts`). A late move carries the same note in the "Conversa marcada" notice. The worker
  builds the cancel notice from the round's own `cancelar` action, so a restarted round keeps it.
- **Law office preset.** The team is called to negotiate value or to hire, no longer to say the price. Only new offices
  get it; existing ones keep their text.
- **Date reading (`horario-pedido.ts`).** The dry run booked by code two appointments the person did not ask for:
  "marca quarta 9h" followed by "quarta não posso, quinta 9h" booked Wednesday, and "qui 26/02" (a Friday) booked the
  26th. Now a newer message whose day cannot be settled never falls back to an older one, and a weekday that does not
  match the date is never booked by code: the model asks.

## Consequences
- Regression cases C03, C17 and C24 refuse the OBS price. They only pass with "não falar preço" in the OBS prompt.
  Cases and graders were not changed.
- The four prompt rules are not proven with the real model yet: the paid run of the attendance sheet does that.
- Today's engine is unchanged: it already sends the cancel notice, without the 24 hour note.

## Evidence
`pensar.test.ts`, `horario-pedido.test.ts`, `worker.sql.test.ts` (cancel notice), `ferramentas.sql.test.ts` (late move),
`lib/agenda.test.ts`.

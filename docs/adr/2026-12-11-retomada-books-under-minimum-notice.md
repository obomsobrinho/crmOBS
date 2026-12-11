# The retomada turn books a slot under the minimum notice: the team already decided

Status: Accepted (owner said yes on 11/12/2026, item H1 of the agent core spec, `docs/plano-core-agente.md`, a draft not in git yet)
Area: agent-ai, agenda

## Context

With the agenda on, a slot inside the minimum notice (`antecedenciaMin`, default 120 minutes) is not booked by the AI: `decidirAgenda` (`lib/agenda.ts`) returns `escalar`, the reply becomes "Esse horário é bem em cima. Vou confirmar com a equipe..." and a help request opens. When the team answers that request through `/api/conversations/orientar` ("pode encaixar às 13h"), the `retomada` turn goes through the same `decidirAgenda`. It escalated again: the customer heard "vou confirmar com a equipe" a second time, nothing was booked, and since the `retomada` never opens a request (docs/adr/2026-09-27-orientar-resolves-request-immediately.md) and `/orientar` had already closed the first one, nobody was told. The customer waited forever.

Found by reading the code while writing the agent core spec. Proven on 11/12/2026 with the real model in `dryRun` on the OBS tenant (writes blocked), fixed clock Monday 11h30, slot 13h, notice 120 minutes, team order "Pode encaixar hoje às 13h": without the fix the turn answered the escalation text with `decisao = escalar`; with the fix it answered "Dá pra encaixar hoje às 13h sim" with `action = agendar` and `decisao = marcar`.

## Decision

- `decidirAgenda` takes `liberadoPeloTime`. When true, a slot whose only problem is the minimum notice is booked (`marcar` or `remarcar`). Grid, opening hours, holidays, a slot already taken and a slot in the past are refused exactly as before, and a consultation still offers only slots outside the notice.
- `aplicarAgenda` (`lib/agent-turn.ts`) passes `liberadoPeloTime = true` only in the `retomada` turn. A customer turn never lifts the notice.
- Test: `e2e/agenda-lib.design.spec.ts` (fails without the change, passes with it).

## Consequences

- The lift covers the whole `retomada` turn, not only the slot the team named: if the model books another free slot under the notice in that turn, it goes through. Accepted for the current engine because the `retomada` only exists to carry out the team's order and the guardrail checks the time against the order text. The planned agent core narrows it to the slot of the request (spec section 12.3).
- The `retomada` reply goes out through the "CRM Envio IA" n8n flow, which has no "Notifica grupo": a booking made there does not send the agenda notice to the team. The team gave the order, so it already knows.
- A consultation in the `retomada` whose only free slots are under the notice still answers "vou confirmar com a equipe" without opening a request. Not changed here; the core spec covers it (section 12.3).

# Turn agent resolver: the campaign that gave birth to the contact picks the agent, the default otherwise, never silence

Status: Accepted (delivery 1 of `docs/plano-agentes-por-campanha.md`, 27/11/2026, branch `claude/agentes-por-campanha`, not merged yet)
Area: agent-ai, data

## Context

With several agents per company (`docs/adr/2026-11-27-agent-as-entity-default-stays-in-clients.md`) each turn needs one rule deciding who answers. The campaign already reaches the turn: `origemDaCampanha` (`features/campanhas/server/origem.ts`) finds the company's most recent campaign send to the phone, fixed on 24/11/2026 (`docs/adr/2026-11-24-campaign-origin-embed-and-first-reply-window.md`). It runs after the persona is assembled and does not return the campaign id.

DeskcommCRM (MIT, read on 26/11/2026, `lib/agent-engine/agent/resolve-turn-agent.ts` and `agente-da-campanha.ts`) puts the campaign rung above everything, reads it on every turn (a one-shot stamp lost the agent when a turn was postponed), keeps a reactivated customer with whoever attended, and caps the read at 500 ms with `Promise.race`. Two gaps found there: a paused campaign agent SILENCES the conversation (the query does not filter `paused_at` and the turn stops), and campaign decisions never reach the database.

Our conversations have no link to a campaign (the send is not a `chat_messages` row, `.claude/rules/agent-ai.md`), so "the conversation the campaign created" must be derived.

## Decision

- One pure rule, `lib/agente-do-turno.ts` (`escolherAgente`, no I/O), used by `processTurn` and the bench.
- **Born from the campaign** = the most recent campaign send of THIS company to the phone whose `enviado_em` is before the contact's first message in this company. A contact who talked before the send keeps whoever attended (`reativacao`).
- **Fixed order**: the campaign agent (active, not archived, compiles) -> the company default. Valid on every turn, forever (owner, D4). A campaign agent off, archived or failing to compile falls to the default; routing never silences a turn.
- **Timing**: the origin read starts in the same `Promise.all` as the `clients` read; the resolver waits at most 500 ms and then uses the default (`lento`); a failed read uses the default (`erro`). The same promise is still awaited later for the bot lock and ORIGEM, unchanged.
- **Recorded**: `agent_turns.agente_id` and `agente_motivo` (`padrao`, `campanha`, `campanha_desativado`, `campanha_arquivado`, `campanha_nao_compila`, `reativacao`, `lento`, `erro`) on every turn, without customer text; `handoffs.agente_id` when a request opens.
- **Switch per agent** (owner, D8): the gate checks the chosen agent's switch, so the default off silences only who falls on it.
- Out (phase 2): intent router, routing by sender number, manual transfer.

## Consequences

- One extra indexed read (the contact's first message time) only when the phone is a lead; non leads pay nothing new.
- A lead whose origin read is slow on one turn is attended by the default on that turn and by the campaign agent again on the next. Accepted: never silent beats always consistent; `agente_motivo = lento` makes it visible.
- Tests: pure cases for every reason; the real query in `e2e/campanhas-origem.auth.spec.ts`; `dryRun` scenarios (campaign lead, non lead, reactivation, agent off); `test:e2e:n8n` campaign scenario with its own agent.

## Evidence

- `lib/agent-turn.ts`: persona at :488-497, `origemDaCampanha` at :574 inside the history `Promise.all` (main `72644cf`).
- DeskcommCRM: campaign query by `campaign_recipients.conversation_id`, `comTeto` at 500 ms, `loadPublishedAgentConfigById` without a `paused_at` filter and `inbound-turn.ts` returning on `pausedAt` (silence); `'campanha'` outcomes not written to `ai_router_decisions`.
- Delivery 1 (27/11/2026): `lib/agente-do-turno.ts` (`escolherAgente`, `personaDoAgente`, `TETO_DA_ORIGEM_MS`), `origemDaCampanha` returns `nascimento` (embed `agentes!prospeccao_campanhas_agente_fkey`, first message read in parallel with the send read, a second send read only when the latest send came after the first message), checked against the real schema by `scripts/conferir-origem.mjs` (`nascimentoLido: true`). The origin read now starts before the gates, so a turn silenced by account, notices number or subscription also pays that read (one indexed read for a non lead).

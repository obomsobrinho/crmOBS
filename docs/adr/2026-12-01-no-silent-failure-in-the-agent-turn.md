# No silent failure in the agent turn: every degradation is recorded in `agent_turns.falhas`

Status: Accepted (owner released "agente sólido A" on 30/11/2026; built on 01/12/2026, branch `claude/agente-solido`, not merged yet)
Area: agent-ai, data

## Context

From 07 to 23/11/2026 the campaign origin read failed on every turn (ambiguous embed) and `processTurn` swallowed it with `console.error`: the bot lock never ran and Tony sent the fixed "Não consegui entender direito, pode repetir?" to five bots of the Lajinha campaign (`docs/adr/2026-11-24-campaign-origin-embed-and-first-reply-window.md`). Only that one read got a column (`agent_turns.origem_erro`). The audit of 01/12/2026 found the same pattern everywhere in the turn: 12 catches in `lib/agent-turn.ts`, the empty catches of `lib/agente-do-turno.ts` (persona), `lib/guardrail.ts`, `lib/agenda-leitura.ts` and `lib/agenda-servidor.ts` (agenda read returning null, indistinguishable from "agenda off"), `lib/consumo-ia.ts`, and seven Supabase calls whose `error` was never read (conversation, resolved and open requests, knowledge count and match, media already sent, pipeline stages and the stage update).

## Decision

- One list, `ETAPAS_DO_TURNO` (`lib/falhas-do-turno.ts`, pure): every step that may fail without failing the turn, with what the turn does instead (the purposeful degradation). The turn collects `{ etapa, erro }` (error message only, never customer text, 300 chars, 20 per turn).
- `registrarTurno` writes the list to `agent_turns.falhas` (jsonb, null = nothing failed; migration `20261201033928_agent_turns_falhas.sql`) and returns it in `diagnostics.falhas`. Failures after the reply (the WhatsApp notices, run by `after`) rewrite the column of the turn's row (`anotarTardia`). A failed `agent_turns` insert is itself returned as `registro` in the diagnostics.
- What fails the turn visibly stays as it was: the tenant read (500), the history read (500) and the model (502). Everything else degrades on purpose and is recorded; the choice per step is the text in `ETAPAS_DO_TURNO`.
- A crashed guardrail HOLDS the reply (owner, 01/12/2026): it degrades exactly like a block (neutral sentence, help request) and records `guardrail`.
- Lint (`regrasDoTurno`, `eslint.config.mjs`, ERROR in the turn files): no empty catch, no catch without a named error, no `.catch(() => ...)` without a parameter, no `console.*`. A real exception carries a disable comment with the reason (one today: the late write that itself failed).
- The owner gets ONE daily summary on WhatsApp (owner, 01/12/2026), only on days with failures: `/api/falhas/resumo` (Vercel Cron 11h UTC, `CRON_SECRET`), summed in SQL by `falhas_do_dia` (migration `20261201140000`, to be applied outside attendance hours), text `textoDoResumoDeFalhas`, to `destinosDoDono`. No alert per failure.

## Consequences

- `logTurn` now awaits the monthly sum before inserting the row (a sum failure lands in the same row): one RPC round trip in series after the reply is ready (tens of ms on a turn of seconds).
- `agent_turns.falhas` answers "how often did X fail" with SQL; there is no screen yet (Conversas does not show turn diagnostics).
- Not covered by a scenario: the agenda write paths (`agenda`), `pedido_atualizar` and `aviso_agenda` (they need a full agenda and an open request); they follow the same code path and the lint.

## Evidence

- `scripts/conferir-falhas.mjs` runs the real `processTurn` against a fake database, Evolution and model (nothing leaves the machine), one scenario per step: 22 steps fail and the client still gets the reply with the failure recorded (`e2e/falhas-do-turno.design.spec.ts`, `sem-login`).
- Migration applied in production on 01/12/2026 at 00h39 (São Paulo), additive nullable column.

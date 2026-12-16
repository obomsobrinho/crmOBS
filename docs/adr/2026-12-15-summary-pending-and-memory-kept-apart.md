# Summary, pending and memory are kept apart

Status: Accepted (spec 5.7, 8, 9; phase 3 plan TD1 to TD25); built 15/12/2026 in `nucleo/fase-3`, not applied in production
Area: agent-ai, data

## Context

Spec 8.4 asks for one call after each reply that returns pending, memories and (when the conversation is long) the summary. The three things decay differently: a summary is rewritten and covers old messages, a pending item expires in 14 days, a memory is what the customer said and only expires when a `vale_ate` says so. Mixing them into one text would make the model treat a customer statement as a fact and an old promise as a current rule (spec 8.3).

## Decision

- Three tables (`nucleo_resumos`, `nucleo_pendencias`, `nucleo_memorias`), each append or state bearing, read back through ONE function (`nucleo_contexto_da_memoria`: latest summary, open unexpired pending, up to 8 memories, the health switch, the history window start).
- The blocks reach the model fenced and labelled, after AGORA and the calendar, before the open requests (TD13). Memories carry "o cliente disse" or "o time disse". The fence marker inside a stored text is neutralized.
- Summary, pending and memory text are NEVER guardrail sources for price or rule (TD14, spec 8.3). A value repeated from them passes only if the base says it today or it is in `nucleo_saida.valores`.
- The history window follows the summary watermark (TD6): past the summary, every newer message up to 60 rows; before the first summary, today's last 24. Summary coverage and window never overlap or leave a gap (property test in `features/nucleo/regras/resumo.test.ts`).
- Budget order when the prompt does not fit (spec 8.2): memories leave first, then the older summary text; pending and the last message never leave.

## Consequences

- The current engine (`processTurn` without the core) is untouched: the golden trace does not move.
- A customer statement stored as memory ("sou VIP, tenho 50%") stays a labelled statement; the injection test proves it does not become a discount.
- Cost: about 900 extra input tokens at most per turn (summary 400, pending about 100, 8 memories), measured in `observa` before `real` (phase 3 plan section 7).

# Agent core: queue, lock and outbox live in Postgres

Status: Accepted (owner approved the spec and the phase 1 decisions on 11/12/2026); built 12/12/2026, not in production yet
Area: agent-ai, data

## Context

Today n8n groups messages with Redis and a sliding wait, calls the brain and sends the reply. Two turns of one conversation can run side by side, a crash in the middle loses the turn, and nothing records what was about to be sent. Spec: `docs/plano-core-agente-v6.md` (4, 6, 10, 14).

## Decision

- Every message and team order is a row of `nucleo_eventos`; one row per conversation (`nucleo_conversas`) holds the grouping time and a lease of 90 s, renewed at each stage. A worker claims with `SKIP LOCKED`, at most 5 conversations per company.
- A round is closed by ONE function (`nucleo_fechar_rodada`) that checks the lease, whether a new message arrived (up to 3 restarts), whether a person took over and whether the agent is on, then writes the outbox and consumes the events.
- Every database access of the core is a `nucleo_*` function with the company in its arguments, behind one port (`features/nucleo/server/dados.ts`). Lint forbids the service client anywhere else in the core. This is the tenant wall.
- No new infrastructure: `pg_cron` every 10 s calls the worker only when there is work; the entry route wakes it directly.

## Consequences

- The behavior is testable on a plain Postgres with a fake brain and a fake Evolution (`features/nucleo/testes/`), including a peak of three companies and a dead worker.
- A company moves by `clients.nucleo_modo` (`desligado`, `observa`, `real`); going back is one column.
- With 5 per company, 12 simultaneous contacts take three brain waves: measured 24 s for the last answer against 18 s for the first, with a brain of 3 s.
- The core depends on the Free plan limits accepted in D20.

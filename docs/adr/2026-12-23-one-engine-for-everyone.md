# One engine for every company: the old one is removed, and the test screen runs the core

Status: Accepted

## Context
The core answered OBS since the early hours of 2026-12-23, Giovanna's company ran in `observa`, and everybody else (and the owner's test screen) used the first engine: one model call in `processTurn`, reached by `POST /api/agent`. On the same 40 new situations, 3 times each, the old engine got 76 of 120 right and the core 101, before the last fixes. The owner decided on the same day: Giovanna follows the same engine, `gpt-6-luna` is the model, the privacy text is published, and everything goes up in one deploy with the old engine removed.

## Decision
- **Every company is `real`.** The column default is `real`, the trigger stamps `nucleo_real_desde` on insert too, and the companies that were not `real` move in the same migration (`20261223210126_nucleo_um_motor_so.sql`). `observa` still works, to look at a company without answering it. There is no engine left behind `desligado`: a company in it gets no answer.
- **`processTurn` requires the core** (`params.nucleo`). It keeps the gates, who answers, the robot lock, SAIR, the hourly ceiling, the knowledge read, the guardrail, the qualification, the funnel, the media and the measurement. The tools of the core are the only ones that book, open or update a request, or tell the team. The one request the turn still opens is the hourly ceiling.
- **Removed**: `POST /api/agent`, the single call and its agenda and queue decisions (`decidirAgenda`, `consultaDeSeguranca`, `entraNaFila`, `atualizacaoDoPedido`, `avisoDoPedidoAberto` and what only they used), the golden trace of the old engine, and `N8N_IA_SEND_WEBHOOK_URL`.
- **The test screen runs the same core over a conversation in memory** (`features/nucleo/server/bancada.ts`, `simulacao.ts`). What it opened, offered or booked goes back to the browser as `conversa` and comes again in the next turn, checked by `conversaDeTesteSchema`. The paid cases and the prompt rehearsal use the same simulation.
- **The model is `gpt-6-luna`** (`lib/agent.ts`), always with `reasoning_effort: "none"` (`esforcoDoModelo`): Chat Completions refuses tools on it otherwise. This covers the turn, the conversation summary and the test screen.

## Consequences
- Going back to the old engine is a `git revert`, no longer a change of column.
- The branch "Atendente" of the n8n flow and the flow "CRM Envio IA" have no caller. They were left as they are: n8n is production and changing it needs its own yes.
- `/api/playground` may take 120 s (the core may use 45 s plus the reads).
- The two paid journeys that used the removed route run on the test screen (`e2e/orientar.ia.spec.ts`), and the silent gates they shared are proven for free in `e2e/falhas-do-turno.design.spec.ts`.

## Evidence
- Old engine against the core, and `gpt-5.4-mini` against `gpt-6-luna`: `docs/adr/2026-12-23-core-second-round-of-agenda-fixes-and-luna.md`.
- Free tests only for this change: the turn with a fake model in every failure step, the test conversation going back and forth (`features/nucleo/testes/bancada.test.ts`), the core with the database.

## Proven later the same day
The OpenAI balance was out at the deploy (429 `credit_balance_exhausted`). After the recharge, production n8n messages on OBS (DDD 00 phones) were answered by this code: battery, a 20 message conversation, booking, moving, cancelling and media.

## Not proven
Arrival on a real phone (DDD 00 never reaches WhatsApp) and the paid `ia` suite.

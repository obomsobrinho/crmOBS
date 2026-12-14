# Agent core: phase 2 plan (draft, 2026-12-12)

Made on 2026-12-12 from the read only mapping of the code against row "2" of section 19 of `docs/plano-core-agente-v6.md`, after phase 1 was merged and `observa` was turned on for OBS. The spec wins over this file. Status: PLAN ONLY. No code, no migration applied, nothing committed. Line numbers quoted from the mapping are of 2026-12-12; check them again before editing. Shape copied from `docs/nucleo-plano-fase-1.md`.

Owner decisions in force: the 25 cases and O1 to O14 of `docs/nucleo-casos-de-teste.md` (section "Decisions of the owner (2026-12-12)") and item 11 of section 25 of the spec. The five pieces still waiting on the owner are in section 3.

## 1. Scope

Phase 2 is row "2" of section 19: tool loop, actions with proposal, calling a person (D3 to D6, D11, D14), gate 12.5, plus the clock-driven pieces (D5 return of the AI, held slot D11, daily list D3). The phone replies of the team (D5 input, 12.4) are already phase 1.

Today there is no tool calling anywhere: `lib/agent.ts` makes one `chat/completions` call with a strict `json_schema` answer, and `processTurn` (`lib/agent-turn.ts`, 2,323 lines) owns booking, requests, notices and the reply. The loop is a new capability, not an adjustment.

Out of phase 2: `buscar_conversa_antiga` and everything of row 3 (memory, summaries, old-conversation search, health switch, deleting one contact); row 4 (documents and contradictions, C20); row 5 (backup vendor, breaker, alerts); Follow-up (the product, its daily cap, random interval and the "recent conversation" window number).

## 2. Technical decisions (final, not open)

Taken by the orchestrator on 2026-12-12. Each has its reason; change one only by an explicit new decision.

- T1. The tool loop lives BESIDE `processTurn`, in `features/nucleo/server/pensar.ts`. `runAgent` in `lib/agent.ts` gains an optional `tools` parameter; with no tools the request is byte-identical to today. Shared business rules stay in their pure `lib/` modules and `pensar.ts` calls them, never copies them. Reason: a loop inside `processTurn` moves the golden trace and every reader of it; a second brain is safe only if it shares the rules.
- T2. Every write tool (`marcar`, `remarcar`, `cancelar`, `confirmar_presenca`, `chamar_pessoa` with a held slot) runs inside ONE `nucleo_*` SQL function that also inserts the `nucleo_acoes` row with its natural key, in the same transaction. No booking through two separate client calls. Reason: a Supabase client call cannot share a transaction with an RPC; the double booking guard needs one.
- T3. A write tool that times out (10 s, F4) has result `desconhecida`: never retried, looked up by its natural key on the next round. Reason: the write may have committed.
- T4. A tool argument validation failure returns a structured error object to the model and counts toward the call limit. Reason: a model that keeps sending bad arguments must hit the limit.
- T5. Limits per customer message: 6 model calls, 45 s of model plus tools, US$ 0.03, enforced in `observa` AND `real` as a safety cap; the values used are recorded per execution in `observa` so they can be tuned later. At the limit the loop stops and goes to `chamar_pessoa` with origin `falha` plus the fixed customer sentence (W3). Reason: an unbounded paid loop in `real` is worse than a late tuning.
- T6. `buscar_conversa_antiga` is phase 3 (the section 19 phases table wins over the 10.1 tool table). Not in phase 2. T2-06 of the mapping is dropped. Reason: the spec contradicts itself; the phases table is the schedule.
- T7. The core keeps today's notice text builder `textoDoAviso` (`lib/avisos.ts`) unchanged for requests opened by `chamar_pessoa`. Reason: one team-facing wording, no new text to approve.
- T8. The messages after a held slot is released, after the team says "não pode", and the confirmations of cancel and reschedule are written by the model in a normal turn (the event context is given to it), not fixed texts. The D35 lines are tone examples in the prompt. Only D19 "Horário agendado: ..." and D28 "tudo bem, obrigado pelo retorno" are fixed. Reason: those are the only two the owner quoted as fixed.
- T9. `segurado_ate` = the slot start time (D11: released when the slot time arrives).
- T10. Clock: extend `nucleo_tem_trabalho()` so the 10 s cron also wakes for due timers (`volta_da_ia_em <= now`, `segurado_ate <= now`, daily list due). Every timer is idempotent; up to about 10 s late is accepted. In TS the time zone comes only from `lib/fuso.ts` (America/Sao_Paulo). Reason: one existing cron, no second scheduler.
- T11. Daily list: sent at the opening time of that day's business hours; not sent on closed days nor when there are no open requests; idempotency key company + date (`nucleo_lista_enviada`).
- T12. D5: a team message after the customer's message cancels the 10 minute timer; the next customer message starts it again.
- T13. D10 "ignored" exactly as 12.5 says: no customer message after the AI-started message; no time window.
- T14. `nucleo_saida.valores` jsonb is an array of `{valor, origem, fonte}` with `origem` in `prompt`, `conhecimento`, `agenda`, `pessoa`. A value typed by a person stays a valid source after the request is closed (O12).
- T15. `handoffs.origem` check values: `cliente`, `falha`, `ia` (O7). Existing rows stay NULL (never invented).
- T16. Migrations: two files, `nucleo_fase_2` and `nucleo_agenda_segurado` (the second alone, for review: keep the `client_id` term in the exclusion constraint, review the 3 partial indexes of `20261028193508` and every query that filters `agendamentos.status`). Applied only on the local test database (Postgres 17, port 5433, db `nucleo_teste`, URL in `.env.pgteste.local`); the production apply needs the owner's explicit order. Every new table enters `TABELAS_DO_CLIENTE` in `lib/admin-purga.ts`.
- T17. The FIRST task (T2-00, before the loop): `observa` records the reply text the core WOULD send, in a status that is never sent, so the two engines can be compared. Same task investigates `primeira_em` and `pronta_em` staying NULL and `resultado` being `quieta`/`observa` while the saida step says "enviaria = 1".
- T18. Observa production numbers so far (for the record, 2026-12-12): OBS 2 events, 2 runs, run duration about 2.8 s, event to run start about 15 s, cost US$ 0.0051 per run; Giovanna Karolynna 0 customer events (2 team events consumed, by design). Only counts were recorded, so the text was not comparable.

Derived choices of this plan (consequences of the above, not new decisions):
- The schema additions for the core (`parou_de_puxar`, the new prompt rules) are sent only on the call made with `tools`, so the request of the current engine stays byte-identical and its golden trace does not move (T1). If a rule must also reach the current engine, that is a separate meant re-record (`GRAVAR_TRACO=1`, read the diff) and the owner is told.
- The mapping's "origem" rule (`cliente` or `falha`) becomes three values by O7: the `chamar_pessoa` tool writes `cliente` when the customer asked for a person in words and `ia` when the AI decided by its own judgment; the failure paths write `falha`.

## 3. Waiting on owner

DECIDED on 2026-12-12: the owner accepted every recommendation below (W1 to W5). Block L is no longer waiting; build it with these values.

Tasks that depend on these go LAST (block L) and are built so the answer is one constant or one text to fill, in `features/nucleo/regras/textos.ts` or `constantes.ts`.

- W1. The message to the customer when a held slot is released by the clock (`pedido_venceu`, possibly days after the request): does it pass the 12.5 "recent conversation" gate? Recommendation: no, treat it like the appointment reminder (D15), because it answers the customer's own request; business hours still apply. Built as one boolean constant `PEDIDO_VENCEU_PASSA_NO_GATE` (default per the recommendation, shown to the owner before use).
- W2. Daily cap and random interval for AI-started messages in phase 2. Recommendation: none in phase 2 (the only AI-started message is W1, tied to the customer's request); cap, interval and the number of the "recent conversation" window come with Follow-up. Built so `pode-puxar` takes `janelaRecenteMs` and `tetoDiario` as nullable inputs: `null` means "not applied", never a default invented.
- W3. The fixed sentence when the per-message limit is hit (T5). Recommendation: "Vou chamar alguém da equipe para te ajudar com isso." followed by the D6 sentence when outside business hours. One constant.
- W4. The text of the daily list sent to the company group (D3). Recommendation, exactly:

```
Pedidos de ajuda em aberto (2):
1. Desconto no pacote, desde ontem às 15:40.
https://<crm>/pedidos?abrir=<id>
2. Horário de sábado às 9h, desde hoje às 08:10.
https://<crm>/pedidos?abrir=<id>
```

  Oldest first; date as "hoje", "ontem" or "dd/mm" plus the time. The builder takes the template pieces from constants.
- W5. The spending cap for the paid tests (17.3). No paid case runs without it (T2-56). Estimate: the 25 cases have 68 customer turns, so one full round (5 runs each) is about 340 turns; grading is by code, no judge model. Measured in observa on 2026-12-12: US$ 0.0051 per model call (gpt-5.4-mini, about 17k input tokens). With about 2.5 calls per turn in the tool loop, about US$ 4.50 per full round; at the T5 limit (US$ 0.03 per turn) at most about US$ 10 per round. Recommendation: US$ 30 for all of phase 2 (a full round plus reruns of the failing cases); the run stops at 80% of the cap and reports. A different model (D16) is outside this cap.

## 4. Order of work

A. T2-00 first. B. Pure rules and their tests. C. Migrations on the local test database. D. The loop. E. Read tools. F. `chamar_pessoa`. G. Write tools through SQL functions. H. The clock and the held slot. I. D5 return of the AI. J. Daily list. K. Gate 12.5. L. Pieces that wait on W1 to W4. M. The 17.2 bumps and the 17.4 decision tests. N. Paid cases (only with W5).

Numbering: T2-01 to T2-49 of the mapping are kept. T2-00 is new (T17). T2-06 is dropped (T6). New: T2-50 (O9), T2-51 (O11), T2-52 (O12), T2-53 (types and purge list), T2-54 (17.2 bumps), T2-55 (17.4 decision tests), T2-56 (paid cases), T2-57 (O6), T2-58 (O4 and O5), T2-59 (O10 check). Suffix "b" marks the part of a task that waits on an owner answer (T2-08b, T2-33b, T2-37b, T2-49b), moved to block L.

Every task: tests named by the decision they prove (for example `D5 volta em 10 minutos`). Pure tests in `features/nucleo/regras/*.test.ts`; SQL tests in `features/nucleo/testes/*.sql.test.ts` against the local Postgres (`PGTESTE_URL`). Per task only the area touched runs (`npx vitest run features/nucleo/<area>`); the whole of `features/nucleo` runs at the gates in section 7.

## 5. Tasks

### Block A. Compare the engines

**T2-00. Record the text observa would send.**
- Files: `features/nucleo/server/so-grava.ts` (the observa recorder), `features/nucleo/server/worker.ts`, `features/nucleo/server/dados.ts`; a migration line in `nucleo_fase_2` only if a new status value is needed.
- Done: each observa execution stores the reply parts the core would send, in `nucleo_passos` or `nucleo_saida` with a status that the sender never picks (proved by a test: no sender path reads it). The central panel can show it next to what the current engine sent. Written answer, in this file or in `docs/nucleo-progresso.md`, to three questions: why `nucleo_conversas.primeira_em` and `pronta_em` stayed NULL after 2 runs on OBS; why `nucleo_execucoes.resultado` is `quieta`/`observa` while the saida step says "enviaria = 1"; by design or a defect. By design: documented. Defect: fixed in this task with a test.
- Tests: SQL test that an observa run writes the text row and the sender ignores it; a test that the two columns are filled (or the documented reason, asserted); `observa` still sends nothing.

### Block B. Pure rules (no I/O)

**T2-04. Tool registry.** `features/nucleo/regras/ferramentas.ts`: name, JSON schema of the arguments (never the company, the customer or the conversation: the server injects them), effect (`le` or `escreve`), `precisaConfirmacao`, timeout 10 s. Tools: `buscar_conhecimento`, `ver_horarios`, `marcar` (offer form and D19 direct form), `remarcar`, `cancelar`, `confirmar_presenca`, `chamar_pessoa`, `enviar_midia`. Done: no schema has a company or phone field. Tests: a schema test per tool; a test that the injected scope cannot be overridden by an argument.

**T2-11. Dedupe and canonical arguments.** `features/nucleo/regras/ferramentas.ts` or `dedupe.ts`: same tool and same canonical arguments in one round return the previous result (key order, dates normalized from the message time). Tests: same call twice runs once; different key order is the same call; a write tool is also deduped.

**T2-14. Source set (guardrail sources), pure.** `features/nucleo/regras/fontes.ts`: base version, system data (agenda, contact), team orders while the request is open (D32), accepted values with origin rules (base falls on a base version change, system is re-read, a team order is kept after the request closes by O12, T14). The customer's typed value is never a source (D33). Done: one function returns the allowed set and the origin of each value. Tests: `D32 ordem do time vale como fonte`, `D33 valor do cliente nao e fonte` (C03), a person's value stays valid after close (C25), a base change drops the base values.

**T2-19. Confirmation rule.** `features/nucleo/regras/confirmacao.ts`: the two confirmation paths (from an open proposal, option chosen, customer message newer than the version at which THAT option was offered; or the D19 direct request: booking only, the round has a customer message, slot free and inside the rules). Tests: an option offered in this round cannot be booked in the same round (the 17.2 bump); a stale option is refused; the direct path needs a customer message in the round; cancel and reschedule never use the direct path.

**T2-23. Fixed sentences.** `features/nucleo/regras/textos.ts`: D19 "Horário agendado: sexta, dia X, às HH" builder and D28 "tudo bem, obrigado pelo retorno" (the only two fixed texts, T8). Tests: weekday, day and hour spelled as the spec quotes; no dash.

**T2-24. Relative dates from the message time.** `features/nucleo/regras/datas-relativas.ts`: "amanhã", "sexta", "semana que vem" resolved from the time of the customer's message (not the clock of the run), zone through `lib/fuso.ts`; an ambiguous date returns "pergunte". Tests: midnight cases (C06), a message at 23:58 processed at 00:03, "semana que vem" (C18).

**T2-30. D6 sentence.** Pure builder over `lib/horarios.ts` (`horarioDaConfig`, `horarioCadastrado`): when the team is back, for the sentence outside business hours. Tests: today closed, next day opening, week end, company with no hours (no sentence, never invented).

**T2-33a. Daily list selection.** `features/nucleo/regras/lista-do-dia.ts`: which requests are listed (open, company scope, including origin `falha` and `ia`, D23), order (oldest first), empty day sends nothing, closed day sends nothing (T11), the opening time of that day's hours (T11). The text builder is T2-33b (W4). Tests: ordering, empty, closed day, hours that differ per weekday, DST not involved (America/Sao_Paulo only through `lib/fuso.ts`).

**T2-38a. Team answer rules.** `features/nucleo/regras/ordem-do-time.ts`: "pode" lifts the minimum notice for that slot only (through `liberadoPeloTime`, `lib/agenda.ts`), "não pode" releases, an order the AI cannot execute keeps the request open, updated, one notice (a new fact, never a new request). Tests: each of the three outcomes; "pode" never lifts the rule for another slot.

**T2-42a. D5 timer rule.** `features/nucleo/regras/volta-da-ia.ts`: the timer starts at the customer's message time (T12), is cancelled by a team message after it, restarts on the next customer message, applies only to pause origin `respondeu`, never to `botao`. Tests: `D5 volta em 10 minutos`, team reply cancels, button pause never returns.

**T2-48. Gate `pode-puxar` (12.5).** `features/nucleo/regras/pode-puxar.ts`: yes only inside business hours (D9, hours required by D18), conversation recent (input `janelaRecenteMs`, nullable, W2), the customer did not refuse and did not ignore the previous start (D10 as T13), the AI is allowed to speak (reuse `regras/pode-falar.ts`, 7.1), channel connected. The reminder of a booked appointment does NOT pass here (D15). The customer's answer and the team's answer never pass here. Tests: one per condition, `D15 lembrete nao passa no gate`, `D10 ignorou`, `D9 fora do horario`, a null window means not applied.

### Block C. Migrations on the local test database

Two files after `20261212162909`, names `<14-digit UTC>_<snake>.sql`, with a `--` header, no dash. Applied only to `nucleo_teste` (T16). If a file must change before the production apply, it is edited, not stacked, as long as it is unapplied in production.

**T2-41. Events and timers.** `nucleo_fase_2`: `nucleo_conversas.volta_da_ia_em`; the `nucleo_eventos.tipo` check extended with `lembrete`, `retomada`, `volta_da_ia`, `pedido_venceu` (drop and recreate the check, names as in `20261212130452`). Tests: each new type accepted, any other refused.

**T2-46. D10 column.** `nucleo_fase_2`: `nucleo_conversas.parou_de_puxar_em`. Test: write and clear on the customer's new message (the SQL part of T2-47).

**T2-13. Values of the accepted part.** `nucleo_fase_2`: `nucleo_saida.valores jsonb` in the T14 format. Tests: format check, null allowed for old rows.

**T2-17. Proposals.** `nucleo_fase_2`: `nucleo_propostas` (5.5): `opcoes jsonb` (each option with its `versao_da_conversa`), `versao_da_conversa`, `expira_em`, `estado` (`aberta`, `usada`, `substituida`, `vencida`); RLS on, no grant to `anon`, grant to `service_role` only (pattern of `20261127035052_agentes.sql`). The table enters `TABELAS_DO_CLIENTE` (T2-53). Tests: RLS and grants, tenant isolation (two companies).

**T2-18. Proposal functions.** `nucleo_proposta_abrir`, `nucleo_proposta_acrescentar` (options accumulate, D12), `nucleo_proposta_consumir`, `nucleo_proposta_vencer` (D31), all with `p_client_id`, service_role only. Tests: `D12 opcoes acumulam`, `D31 proposta vence`, consume once, two companies never see each other's.

**T2-20. Action lookup.** `nucleo_acao_feita(chave)` over `nucleo_acoes`. Confirm first that the state column of `nucleo_acoes` exists (the spec says `feita`, `recusada`; the phase-1 check is on `tipo`); if not, add it here. Tests: found, not found, `recusada` is not `feita`.

**T2-27. Origin and held slot columns.** `nucleo_fase_2`: `handoffs.origem` check `cliente`, `falha`, `ia` (T15, O7), existing rows NULL; `handoffs.horario_segurado_id` (FK to `agendamentos`). Tests: check values, old rows stay NULL.

**T2-35. Agenda migration (own file `nucleo_agenda_segurado`, reviewed alone).** `agendamentos.status` check gains `segurado`; `segurado_ate timestamptz`; recreate `agendamentos_sem_sobreposicao` with `where status in ('confirmado','segurado')` KEEPING the `client_id` term; review the 3 partial indexes of `20261028193508` (they filter `status = 'confirmado'`); review every query that filters `status` (reminders, calendar, "appointments of this person") listing each file in the PR description. Done: a held slot blocks the same slot of the same company and never another company's (C21); reminders and the calendar behave as before for `confirmado`. Tests: two companies, same time, both can hold; same company, double hold refused; the reminder query ignores `segurado`; the indexes still serve their queries (`explain`).

**T2-53. Types and purge list.** Regenerate `lib/database.types.ts` from the local database if the tool accepts it, otherwise by hand and recorded as open (F17, `data.md`). Add every new table (`nucleo_propostas`, `nucleo_lista_enviada`) to `TABELAS_DO_CLIENTE` in `lib/admin-purga.ts`, children first. `npm run checar` passes (migration names, headers, dashes). Tests: `e2e/central-clientes-conta.design.spec.ts` compares the list with the types.

### Block D. The loop

**T2-01. `runAgent` accepts tools.** `lib/agent.ts`: optional `tools` and `tool_choice`; the loop returns the final `json_schema` answer. With no tools, the request body is byte-identical to today. Tests: a snapshot of today's request with no tools; the golden trace (`scripts/falhas/`, `e2e/falhas-do-turno.design.spec.ts`) unchanged; a call with tools passes them and parses a tool call.

**T2-02. `pensar.ts`.** `features/nucleo/server/pensar.ts`: the loop, the round budget, the dedupe (T2-11), the final structured reply (`messages`, `action`, `summary`, `preferencia_horario`, `motivo`, `handoffNote`, plus `parou_de_puxar`), one `nucleo_passos` row per tool (`tipo = ferramenta`). Tool results enter the prompt without changing the order of the cached prefix (agent-ai.md, cache math). Calls shared rules (`lib/guardrail.ts`, `lib/agenda.ts`, `lib/fila-de-pedidos.ts`), copies none. Tests: with a fake model: no tool, one tool, repeated tool, a tool error, a refused argument (T4).

**T2-03. Brain port.** `features/nucleo/server/deps.ts`: in `real` the `cerebro` port calls `pensar()`; `desligado` and the bench keep `processTurn`. In `observa`, `pensar()` runs with write tools in "would call" mode (nothing written; the recorder of T2-00 stores the call and the text). Tests: per mode, which brain runs; observa writes no domain row (`agendamentos`, `handoffs`).

**T2-08. Limits per message.** In `pensar.ts`: counter of calls, milliseconds (model plus tools, 45 s) and US$ (`custoEstimadoUsd`, `lib/custo-ia.ts`), added over every round and re-check; limit values in one constant file, recorded in `nucleo_execucoes` per run (T5). At the limit: stop, `chamar_pessoa` origin `falha`, then the fixed sentence (the sentence is T2-08b, W3). Tests: each of the three limits triggers; the model never sees the limit; the stage budget (`TETO_DA_ETAPA_MS.cerebro` 60 s, F3) is not exceeded.

**T2-09. Counters recorded.** `nucleo_passos` and `nucleo_execucoes` (`tokens`, `cost`) per round. Test: a three round run sums to the execution row.

**T2-10. Tool timeout.** Registry 10 s per tool; the model timeout (25 s) applies per round, not per turn. A read tool that times out returns a structured error; a write tool that times out returns `desconhecida` (T3). Tests: a slow read, a slow write (never retried, found by natural key next round).

**T2-39. Open requests in the prompt.** In `pensar.ts` pass the open and recently resolved requests block with the same functions as today (`pedidosAbertosBlock`, `pedidosResolvidosBlock`, `lib/agent.ts`). Test: `D14 conversa continua com pedido aberto`.

**T2-40. D4 and D14 in the base.** Check the exact wording in `buildBaseTail` (`lib/agent-prompt.ts`): mention an open request only if asked (D4); the AI goes back to the subject when the team answers. Changes go only into the core path (T1); a golden trace re-record is needed only if the current engine text changes. Test: `D4 so menciona se perguntado`.

**T2-12. Prompt rules.** "Answer every grouped message" and "an ambiguous request becomes a question", in the base for the core path. Tests: C01 (stays green), an ambiguity case.

**T2-45. `parou_de_puxar` in the output.** Added to `OUTPUT_SCHEMA` and `normalizeOutput` only on the core path (T1). Tests: normalize with and without the field; the current engine schema is byte-identical.

**T2-47. D10 write.** The code writes `parou_de_puxar_em` when the model sets it; the customer's new message clears it (SQL of T2-46). Test: `D10 parou de puxar`.

**T2-50. O9 stickers and similar.** Phase 1 already writes `[Figurinha]`, `[Localização]`, `[Contato]`, `[Reação]` for the team. Verify the history given to the model includes them, and that they open no turn alone. Tests: C10.

**T2-51. O11 discount.** Base rule on the core path: never invent a discount; open a help request (`chamar_pessoa`), unless the company's prompt already handles discounts. Tests: C24, and a company whose prompt handles discounts does not open a request.

### Block E. Read tools

**T2-05a. `buscar_conhecimento` and `ver_horarios`.** `features/nucleo/server/ferramentas/{conhecimento,verHorarios}.ts`: adapters calling the RAG path (`lib/rag.ts`, `match_knowledge_chunks`) and the agenda (`lib/agenda.ts`) with the injected scope. `ver_horarios` creates or extends an open proposal (T2-18). Check the RAG and agenda signatures first (the mapping did not read them). Tests: the scope cannot be changed by arguments; options accumulate; search timeout 5 s (F4) returns a structured error.

**T2-05b. `enviar_midia`.** Adapter over `escolherMidia` (`lib/midias.ts`, read it first). Test: the part is added to the reply, not sent apart.

### Block F. `chamar_pessoa`

**T2-28. Tool adapter.** `features/nucleo/server/ferramentas/chamarPessoa.ts`: opens or updates a request (one per subject, D14); the tool takes `cliente_pediu: boolean` (true when the customer asked for a person in words), origin `cliente` when true and `ia` when false (T15, O7); subject matching reuses `mesmoAssunto` (`lib/fila-de-pedidos.ts`), never a new rule; enqueues the notice as a `nucleo_saida` row with `destino = aviso`; `avisado_em` written by `nucleo_pedido_avisado` when the part is accepted. With a time, it holds the slot in the same SQL function (T2-36). Notice text is `textoDoAviso` unchanged (T7). Tests: one request per subject, a new fact updates and gives one notice, origin `ia`, no 30 minute repeat (D3).

**T2-29. Notice through the outbox.** For companies in `real` only; `observa` logs only. A notice that gives up alerts the owner (existing path). Test: C22-style duplicate does not double the notice.

**T2-31. D17 and D22.** The notice goes at once at any hour and for a far-day request; no day filter. Tests: `D17 aviso na hora`, `D22 dia distante avisa na hora`.

**T2-52. O12 resolve and the pause button.** Check `fecharPedido` (`lib/handoffs.ts`) and `app/api/conversations/resolve`: resolving a request does not switch the AI back on when the pause came from the button (`ia_pausa_origem = 'botao'`); only the button does. Test: C25 (five runs, the O12 lines).

**T2-57. O6 broken notices number.** When a notice part gives up (outbox exhausted) or Evolution says the notices number does not exist: an alert in the owner's central (`lib/admin-alertas.ts`, pure, one more situation) and a banner for the company, text: "Os avisos não estão chegando no número de avisos. Confira o número cadastrado." The banner clears when the next notice is accepted. Reuse the existing banner component of the app shell (check first); no new layout. Tests: unit test of the alert rule; C16.

**T2-58. O4 and O5 media failures in the core.** Pure rule in `features/nucleo/regras/` counting consecutive media failures per conversation (several media in the same round count as one failure; a customer text resets it). 1st: "Não consegui abrir o que você mandou. Pode enviar de novo?". 2nd in a row: open a request (origin `falha`) and reply "Não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?". 3rd onward, each time: "Como te disse, não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?". "o áudio" becomes "a imagem", "o vídeo" or "o arquivo" by media type. O5: empty transcription or a non-speech marker such as "Silence." replies "Não consegui entender o áudio. Pode me escrever o que precisa?". Fixed texts, never model-written. Tests: one per step, the mixed-round case, the type swap, C15 stays green.

**T2-59. O10 check.** Confirm the phase 1 failure paths match O10 as recorded in the cases doc (30 minutes of retries, request with origin `falha` on the 3rd failure, 90 s lease, `recusada` vs `desconhecida`, never resend an unknown send). Fix only what differs; tests for what changed.

### Block G. Write tools (one SQL function each)

**T2-21. SQL write functions.** `nucleo_marcar`, `nucleo_remarcar`, `nucleo_cancelar`, `nucleo_confirmar_presenca` (and the `chamar_pessoa` with held slot in T2-36): each does allowed? (target belongs to the customer), already done? (natural key in `nucleo_acoes`), confirmed? (T2-19 data passed in), execute, insert the `nucleo_acoes` row, all in one transaction (T2). Outcomes `feita`, `recusada` (slot taken: the AI offers another), `desconhecida` (T3: read the agenda; found = done; not found = try once; still unknown = tell the customer it will confirm and call a person). Natural key: customer message + service + start for D19. Tests: same key twice books once, a concurrent double booking, a refused slot, two companies, rollback leaves no `nucleo_acoes` row.

**T2-22. D19 direct booking.** Adapter and registry form: `servico`, `inicio` (ISO with zone), a round with a customer message, slot free and inside the rules; fixed answer from T2-23. Tests: `D19 horario exato agenda na hora`, no "confirma?".

**T2-07. `confirmar_presenca`.** Reminder proposal path; confirmation required. Test: confirm answers a reminder proposal only.

**T2-25. Cancel and reschedule.** Through the proposal path: the AI first confirms which appointment (weekday, date, time; it must name it when there is more than one), the customer's yes, then it executes. Reply texts are the model's (T8) with the D35 lines as tone examples. Tests: `D35 cancelar confirma qual`, `D35 remarcar confirma antes`, two appointments force naming.

**T2-26. After a cancel.** The event context tells the model to ask which day to rebook; no fixed text (T8). Test: the context is present after `feita`.

**T2-15. Guardrail extension.** `lib/guardrail.ts` stays the one place; the core calls it with the source set of T2-14: "marquei" needs a `feita` row in `nucleo_acoes`; computed values are recomputed in code; a crashed guardrail holds the reply. The accepted values go to `nucleo_saida.valores`. Tests: "marquei" without `feita` is blocked, a computed value is recomputed, a crash holds the reply.

**T2-16. D33 in the core.** The customer's typed number is never a source. Test: C03 and `D33`.

### Block H. Clock and held slot

**T2-34. Clock.** `nucleo_fase_2`: extend `nucleo_tem_trabalho()` with the due conditions (each later task adds its own): `volta_da_ia_em <= now()`, `segurado_ate <= now()`, daily list due. The condition in SQL equals the worker's (comment in both files). Tests: the function is true for each due case and false when nothing is due; up to about 10 s of delay is accepted.

**T2-36. Hold, release, confirm.** `nucleo_segurar_horario` (same transaction as the request, `segurado_ate` = slot start, T9), `nucleo_liberar_segurado` (on "não pode" and on expiry), `nucleo_confirmar_segurado` (`segurado` becomes `confirmado` in place). Tests: `D11 horario segurado`, release frees the slot for others, confirm keeps the row id, two companies (C21).

**T2-37a. Expiry event.** The clock inserts `pedido_venceu` once per held slot at `segurado_ate` (idempotent). The customer message after it is T2-37b (W1). Test: two clock ticks give one event.

**T2-38. Worker branch for the team's answer.** `features/nucleo/server/worker.ts`: `orientacao` with "pode" lifts the notice for that slot only (T2-38a), "não pode" releases, an order the AI cannot execute keeps the request open with one notice; the request is closed only after executing (Q3 of phase 1). Tests: the three outcomes end to end with the fake brain.

### Block I. D5 return of the AI

**T2-42. Timer.** `nucleo_mensagem_do_time` sets or cancels `volta_da_ia_em` (T12); each customer message starts it counted from the message time, for origin `respondeu` only; SQL `nucleo_volta_da_ia` run by the clock. Tests: `D5 volta em 10 minutos`, a team reply cancels, the button never returns.

**T2-43. The return.** Set `atendimento_ia = 'ativa'` (the trigger `nucleo_limpar_origem_da_pausa` clears the origin), enqueue a `volta_da_ia` event so the next turn answers the waiting customer. Re-check before sending that the AI is still active and not turned off by hand.

**T2-44. SQL tests.** `respondeu` against `botao`, the timer, a team reply cancels, recheck before send.

### Block J. Daily list

**T2-32. SQL.** `nucleo_lista_do_dia(p_client_id, p_dia)` returns the open requests; `nucleo_lista_enviada(client_id, dia)` unique (idempotency, T11); the job inserts the outbox part with `destino = aviso`. Tests: `D3 lista do dia`, two ticks send once, empty day sends nothing, closed day sends nothing, requests of origin `falha` appear (D23).

(T2-34 above provides the trigger; T2-33a the selection; the text is T2-33b.)

### Block K. Gate 12.5

**T2-49a. The caller.** The resumed conversation (and the future Follow-up) goes through `pode-puxar` (T2-48) before any AI-started message; the clock or `pensar()` calls it. Phase 2 passes `janelaRecenteMs = null` and `tetoDiario = null` until W2 is answered. Tests: a refused gate sends nothing and records why (`nucleo_passos`).

### Block L. Pieces that wait on the owner

**T2-08b. Limit sentence (W3).** One constant in `textos.ts` plus the D6 sentence outside business hours (T2-30). Test: the sentence is the one in the constant; the request is opened with origin `falha`.

**T2-33b. Daily list text (W4).** The builder over the template in section 3; "hoje", "ontem" or "dd/mm" with the time through `lib/fuso.ts`. Tests: text equals the W4 example for the example data; a request without a subject (never invented, the line says it has none).

**T2-37b. Message after the hold expires (W1).** On `pedido_venceu` the model writes the message in a normal turn (T8); whether it passes `pode-puxar` is the constant `PEDIDO_VENCEU_PASSA_NO_GATE`. Business hours always apply. Tests: both values of the constant; outside hours it waits for the opening.

**T2-49b. Cap and interval (W2).** Wire `tetoDiario` and the interval into `pode-puxar` and the sender when the owner gives numbers; until then `null`. Test: with a number, the second message of the day is refused.

### Block M. Bumps and decision tests

**T2-54. The 17.2 bumps of phase 2.** In `features/nucleo/testes/` with the fake brain and fake Evolution (like `pancada.sql.test.ts`): (1) an option offered and booked in the same round must be refused; (2) a notice to the company while a customer part is unknown. Done: both fail without the guard and pass with it.

**T2-55. 17.4 decision tests.** One automatic test per behavior decision, named by the code: D3, D4, D5, D6, D9, D10, D11, D12, D14, D15, D17, D19, D22, D23, D28, D31, D33, D35, plus D32 with the team order source. Mapping to the tasks that carry them: D3 (T2-28, T2-32), D4 (T2-40), D5 (T2-42a, T2-42), D6 (T2-30, T2-08b), D9 and D10 and D15 (T2-48), D11 (T2-36), D12 and D31 (T2-18), D14 (T2-39), D17 and D22 (T2-31), D19 (T2-22), D23 (T2-32), D28 (T2-23), D32 and D33 (T2-14), D35 (T2-25). Done: the list is a checked table in the test file; a decision with no test fails a check.

### Block N. Paid cases

**T2-56. Paid cases.** Only after the owner names them and gives the cap (W5). Run on the OBS tenant in test mode with write tools simulated (O13); the database lines are read from the record of simulated actions, and a case whose record cannot be read is INCONCLUSIVE. A case needs 5 PASS in 5 runs (17.3). Cases in section 6.

## 6. Cases of `docs/nucleo-casos-de-teste.md`

Must pass in phase 2 (16): C02, C03, C04, C05, C06, C07, C09, C10, C11, C12, C13 (the must-not-gate side), C16, C17, C18 (D19 "semana que vem"), C24, C25.

Open items now decided and grading as written: O2 (C04, C05), O9 (C10), O6 (C16), O7 (C17, also C02, C03, C12), O11 (C24), O12 (C25). C11 still lacks coverage of the D10 "ignored" side (listed in the mapping). The "pending decision" listing of the cases doc no longer applies to any case.

Must stay green from phase 1 (7, regression): C01, C14, C15, C19, C21, C22, C23.

Out of phase 2 (2): C08 (memory, phase 3), C20 (documents and contradictions, phase 4).

Total 25. Task to case: C02, C03 (T2-14, T2-16, T2-28), C04, C05 (O2, T2-15 never repeats a value), C06 and C18 (T2-24, T2-22), C07 (T2-21 refusal and offer another), C09 (T2-25), C10 (T2-50), C11 (T2-47, T2-48), C12 (T2-28), C13 (T2-48), C16 (T2-57), C17 (T2-28, O7), C24 (T2-51), C25 (T2-14, T2-52). Where this mapping is a guess about what a case exercises, the case text in the cases doc wins.

## 7. Migrations, tests and gates

Migrations: `nucleo_fase_2` and `nucleo_agenda_segurado` (T16). Neither is applied in production without the owner's explicit order, outside attendance hours, with a rollback note in the header. Types regenerated after the local apply (T2-53). `npm run checar` passes.

Tests: pure and SQL tests per task; the 17.2 bumps (T2-54); the 17.4 decision tests (T2-55); the two golden traces unchanged (T1); paid cases only with W5.

Gates, in order, before the phase is called done:
1. T2-00 delivered and the observa text compared with the current engine on real OBS traffic (at least a handful of turns) before any write tool is turned on.
2. Golden trace of `processTurn` unchanged: `scripts/falhas/` and `e2e/falhas-do-turno.design.spec.ts` green, no `GRAVAR_TRACO`.
3. `npx tsc --noEmit --incremental false` (incremental hides errors, see memory), `npm run lint` (files touched clean, PostToolUse hook), `npm run checar`.
4. `npx vitest run features/nucleo` green against the local Postgres, with the 17.2 bumps and the 17.4 table.
5. Two company isolation test for every new table and function (C21).
6. Observa on OBS with the new loop for the agreed period: record the limits distribution (T5) and the cost per run against US$ 0.0051 (T18); the owner reads it before `real` is considered.
7. Owner's answers W1 to W4 filled in the constants; W5 before any paid case.
8. Production migration only by the owner's explicit order. Never turn `real` on from this plan.
9. Untracked files cleaned (CLAUDE.md global rule): scratch and dumps in the session scratchpad.

## 8. Risks

- R1. Two engines, one set of rules. The loop sits beside `processTurn` (T1); the risk is rule drift (booking, requests, guardrail, notices). Mitigation: `pensar.ts` calls the `lib/` modules, a test per rule that both engines use the same function, and the golden trace of the current engine as the alarm. The booking transaction risk is closed by T2 (one SQL function per write), but each function re-implements the booking checks in SQL: keep the check list in one place and compare with `lib/agenda.ts` in a test.
- R2. Held slot and the agenda constraint. The recreated `agendamentos_sem_sobreposicao` must keep the `client_id` term, or one company's hold blocks another's (C21). Every query that filters `status`, and the 3 partial indexes of `20261028193508`, need review; a miss is a double booking or a lost reminder. That is why `nucleo_agenda_segurado` is its own file (T2-35).
- R3. Clock driven behavior. D5, the daily list, the hold expiry and D22 need events at fixed times, and the 10 s cron only starts the worker when `nucleo_tem_trabalho()` says there is work. Each timer must be idempotent (company + date for the list, no `volta_da_ia` after a team reply), the zone only through `lib/fuso.ts`, and the loop's 45 s limit sits under the worker's 60 s brain stage and the 300 s route: a long loop may be split by the stage rule (F3) and repeat a model call on the next call. T2-08 and T2-10 count rounds across stage splits.

## Decisions taken during implementation

- I1. The loop lives in `features/nucleo/server/pensar.ts` and enters `processTurn` only through a core hook (`nucleo.modelo`, in place of the `runAgent` call). Context, checks, cap, guardrail and logging stay the ones of today's engine; in core mode `processTurn` writes no appointment and no request (the tools do). Reason: no second copy of those rules, and the golden trace does not move without the hook.
- I2. A tenth tool, `responder_horario_segurado` (`pode`/`nao_pode`), offered only in the team's order round over a held slot. Reason: the model reads the free text, code executes.
- I3. A released hold deletes the `agendamentos` row. Reason: it was never an appointment; history and screens stay as before.
- I4. `nucleo_agenda_segurado` (20261214135009) runs BEFORE `nucleo_fase_2`. Reason: the clock functions read `segurado_ate`.
- I5. The "reminder proposal" of `confirmar_presenca` is an appointment with `lembrete_enviado_em`. Reason: the reminder route is today's and stays untouched.
- I6. Daily list: subject cut at 160 characters, "Sem assunto" when there is none, no link line off Vercel.
- I7. Each proposal option carries its own expiry (D31 is per slot).
- I8. Tool writes are keyed by the round (`rodada_id`), so a restarted round never writes twice.
- I9. A cancel is confirmed with the proposal of `nucleo_propostas`: the first call records it, a newer customer message executes it.
- I10. The "marquei" and computed value checks exist only when the core passes `nucleo` to the guardrail, so the current engine checks as before.
- I11. The D5 return waits for business hours (12.5 lists the resumed conversation as started by the AI); the expired held slot also waits (W1).
- I12. Resolving keeps a button pause only for companies in `real`.

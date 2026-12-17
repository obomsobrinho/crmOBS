# Agent core (harness): specification

Status: DRAFT v6 (2026-12-11, after the audit against the code; changes in section 25), written 2026-12-11 and revised the same day after a second and a third review and the owner's answers; waiting for the owner's review. The evaluation review of 2026-12-17 is in section 26. What the third review changed is listed in section 24. No code was written. Nothing here authorizes a migration, a deploy or an n8n change.

Source of truth for behavior, in this order (owner, 2026-12-11): (1) the owner's decisions of section 2; (2) this file; (3) the approved flowchart "Fluxo do atendimento" (nine tabs, private artifact `920f96bd-eeb9-46f2-be1e-496522b37221`, version `1796963780-fa3b`). Where they disagree, the higher one wins: the decisions D32 to D36 and the reviews came after the flowchart. The flowchart is brought up to date at the end, with what sections 23 and 24 list.

How to read the marks:
- **[DECIDED]** the owner said it. Do not change without asking.
- **[PROPOSED]** a technical choice or a number suggested here. The owner may overrule it.
- **[CHECK]** a fact not verified yet. It must be verified before the phase that uses it starts.
- **[ASK]** a business question only the owner answers (collected in section 20).

## 1. Goal and limits

Goal: an attendance core that does not lose messages, does not answer twice, does not talk over a person, remembers the customer, does not invent, and can be repaired when it errs. The model is one replaceable part; code decides, checks and executes.

Principles:
1. The model asks, code executes. A tool argument never carries the company, the customer or the conversation: the server injects them.
2. Write to the database before any wait. A message that reached us is never lost.
3. One conversation at a time, many conversations in parallel. One busy company never blocks another.
4. Opening a help request never silences the AI. Only a person taking over does.
5. Prefer a question or a help request over a guess.
6. What changes least goes first in the prompt, so it is cheaper.
7. Every production mistake becomes a fixed test.

Out of scope on purpose: several agents talking to each other, a second AI judging each reply before it is sent (a judge model that grades replies after the fact, in the evaluation bench of 17.6 and on a production sample, is in scope; owner, 2026-12-17), LangChain/LangGraph or any other agent framework (reviewed again on 2026-12-16: the core already holds state, retries and pauses in Postgres, with exactly-once sends and actions that no framework gives ready), Python, a new queue or search service, agentic browsing of document folders, blocking "suspicious" messages, building the Follow-up product itself (only its gate, section 12), Google Calendar.

Must keep working exactly as today unless this file says otherwise: campaigns, contact origin and bot lock (`lib/resposta-automatica.ts`); own agenda, funnel stages, agent media (`lib/midias.ts`); documents and media per agent (`lib/acesso-do-agente.ts`); agent choice per campaign (`lib/agente-do-turno.ts`); saved rules; help requests and WhatsApp notices; monthly AI cap, plan and block (`lib/custo-ia.ts`, `lib/billing.ts`); agent switch; test bench (`dryRun`); 30 replies per hour ceiling (`lib/teto-de-respostas.ts`); DDD 00 and notices-number guards (`lib/avisos.ts`).

## 2. Owner decisions (2026-12-11)

| # | Subject | Decision |
|---|---|---|
| D1 | Health data (allergy, pregnancy) in memory | Stored only if the company turns it on. Default off |
| D2 | AI silent because of plan or monthly cap | Notify the company only. The customer receives nothing |
| D3 | Help request nobody answered | No repeated notice. A list of the open requests goes to the team at the start of each business day, only when something is open (changed on 2026-12-11: the 30-minute and weekly re-notice made the team watch the phone all the time). No extra reminder before a held slot expires: too rare to pay its complexity |
| D4 | What the AI says while waiting | Speaks of the request only if the customer asks about it |
| D5 | A person took over and did not give back | The AI comes back when the customer writes and nobody answers for 10 minutes, counted from the customer's message. If the person clicked pause, it stays quiet until turned on by hand |
| D6 | Calling a person outside business hours | The AI says when the team is back |
| D7 | Retention | Everything while the account exists |
| D8 | Contradicting documents | The AI does not answer that point and calls a person; the company picks which one counts |
| D9 | AI starting a conversation | Only inside the company's business hours. Answering someone who wrote is always immediate |
| D10 | Customer who does not want messages | No "responda SAIR" text. Saying "no interest" or ignoring the last message is the exit: the AI stops starting conversations |
| D11 | Requested slot while the team decides | Held until the team answers. If the slot time arrives first, it is released and the AI offers another |
| D12 | Choosing a slot the AI offered | Already counts as confirmation, as today |
| D13 | AI provider down | A second provider takes over (to be configured) |
| D14 | Help request | The AI keeps attending every other subject. When the team answers, it goes back to that subject, executes (books) and tells the customer |
| D15 | Customer who ignores an appointment reminder | Still gets the reminders of the next appointments. D10 never blocks a reminder of a booked appointment |
| D16 | Model of the new brain | Not a concern now. Chosen later by the fixed test (17.3) |
| D17 | Notice outside business hours | The notice of a new request goes out at once, at any hour. A help request is an urgency; it never waits for the opening |
| D18 | Business hours | Required before turning the AI on, like the other mandatory fields. So D9 always has hours to follow |
| D19 | Customer asks an exact free slot ("me marca sexta às 10h") | Book at once, then send "Horário agendado: sexta, dia X, às HH". No "confirma?" |
| D20 | Hosting | No paid Vercel or Supabase plan until there is a paying customer. The risks of 4.3 are accepted |
| D21 | Late message (after an outage) | The AI answers anyway: it is the front line |
| D22 | Request for a far day (Monday asking for Friday, or 30 days ahead) | The notice goes out the moment the request opens, whatever the day asked; while it stays open it is in the daily list (D3). The slot stays held as in D11 |
| D23 | Request born of a failure that nobody answers | The customer gets nothing more and waits; the team sees it in the daily list (D3) |
| D24 | Send whose result is unknown and that cannot be found in WhatsApp | Never repeated; the team sees it. One message missing is better than one doubled |
| D25 | Send refused by WhatsApp | Retried 3 times (10 s, 1 min, 5 min); then the company is told |
| D26 | Customer message answered more than 30 minutes late | The reply may say sorry for the delay |
| D27 | Deleting one contact and its memory | Owner only |
| D28 | Customer said "não tenho interesse" | The AI stops starting conversations with them. To that message the AI always answers one short polite line ("tudo bem, obrigado pelo retorno"). If they write again later, everything goes back to normal: the AI answers and goes on |
| D29 | Customer sends several messages while the AI is thinking | Up to 3 restarts (people write "boa tarde", "tudo bem?", then the question). At the 4th message the AI answers all of them together and goes on |
| D30 | Customer writes while a reply in parts is going out | Before the first part leaves, the AI thinks again with everything (D29). After the first part left, the remaining parts go out and the new message gets its own answer right after, the AI seeing what was sent |
| D31 | How long an offer of the AI stays choosable | 24 hours, or the slot time minus the company's minimum notice, whichever comes first. After that the AI checks the agenda and offers again |
| D32 | A value the team authorized for one customer (a discount) | The AI may use the team's order as a source until that request is closed. After that it only repeats what it already sent to the customer |
| D33 | A price the customer typed ("é 50, né?") | The AI never repeats that number as the price. It answers with the value from the base |
| D34 | Free export of the database as backup | Not for now. The risk stays accepted together with D20 |
| D35 | Customer asks directly to cancel ("cancela minha consulta de sexta") | The AI first confirms which one, with weekday, date and time ("claro, a de sexta, dia 18, às 10h?"). After the customer's yes it cancels, says so and asks for which day they want to rebook ("ok, cancelado. Quer remarcar para qual dia?"). A direct request to reschedule is confirmed first in the same way |
| D36 | A media (audio, image) the system could not obtain | The AI asks the customer to send it again |

Already in force and kept: one open request per subject, several per conversation (2026-09-27); handoff never mutes the AI (2026-08-20); an AI and a person never attend the same conversation (2026-09-19); the agent never denies being an AI (2026-12-02); reply ceiling 30 per hour (2026-12-01); a crashed guardrail holds the reply (2026-12-01).

Technical direction approved before: automatic conversation summary, semantic memory in the first version, execution panel, hand-written TypeScript loop, queue in Postgres.

## 3. What exists today and what is wrong

Today: Evolution webhook -> n8n `obs-atendimento` (dedupe and sliding wait in Redis, transcription, saves one row per message) -> `POST /api/agent` -> `processTurn` (`lib/agent-turn.ts`) -> n8n sends and records. One model call per turn, strict JSON, up to 5 RAG chunks by vector search.

Gaps found (code reading and the 75-item review):
1. **Nothing survives a crash in the middle.** Messages wait in Redis; a lost execution loses the turn.
2. **No lock per conversation.** The orientation turn (`/api/conversations/orientar`) can run together with a customer turn.
3. **The "13h" bug.** With the agenda on, a slot inside the minimum notice (`antecedenciaMin`, default 120 min) becomes `escalar` in `decidirAgenda`. The orientation turn goes through the same function, so after the team approves, the code replaces the reply with "vou confirmar com a equipe", does not book, and the orientation turn never opens a request: the customer waits forever. Reproduced on 2026-12-11 with the real model in dryRun and fixed in the current engine the same day (H1, `docs/adr/2026-12-11-retomada-books-under-minimum-notice.md`), in production since 2026-12-11 20:39 UTC (commit `f15610a`).
4. **Other message types vanish.** Sticker, location and contact leave `Tipo de mensagem` by the fallback output and are never saved.
5. **Quoted messages are ignored.** `Dados` reads the text only.
6. **Nothing re-notifies the team by time.** The first count (32 of 34 open) mixed in a company the owner excluded from measurement on 2026-12-10 because it does not use the system as intended. Counted again on 2026-12-11 without it: in the last 60 days OBS had 1 request, closed in 3 minutes; the excluded company had 33 of its 34 open. So there is no evidence that a team that uses the system ignores requests. The daily list of D3 covers the case.
7. **A person who took over and left mutes the conversation forever.** All pause origins write the same `dados_cliente.atendimento_ia = 'pause'`, so the code cannot tell a typed reply from the pause button.
8. **The brain reads with `service_role`.** RLS does not protect a query of the turn that forgets `client_id`.
9. **RAG always sends up to 5 chunks, good or bad**, searches the raw customer sentence, and cuts huge files silently.
10. **No timeout** on the model call and on the search.
11. **Before our door nothing is durable.** Evolution -> n8n -> app: if n8n fails, the message disappears without a trace. Transcription (Whisper) and image reading (Vision) run in n8n before the message is saved.
12. **The n8n grouping keys use only the phone** (`msgs:`, `lockcount:`, `chegou:`, `pronto:`, `ultima:` + `Telefone`), not the company. The same person writing to two companies at the same time can have the messages mixed. Fix in the current engine: H2 (section 19).

Product limit, not a gap of the core: the agenda books one slot at a time per company, so a clinic with several professionals cannot book two at the same hour.

Measured on 2026-12-10 with 26 real OBS messages (dryRun, two judges): today 3 to 5 good answers; today with a short prompt 6 to 11; short prompt with `gpt-6-luna` 17 to 18; harness with `gpt-6-luna` 15 to 22 with 70% fewer tokens. So the quality came from the short prompt plus the newer model, and the harness cut the tokens. The base prompt of the new core starts short, and the model is chosen by the test of 17.3 before phase 2.

## 4. Architecture

```
WhatsApp -> Evolution -> n8n (pipe) -> POST /api/nucleo/entrada      writes the event, answers 200
Team answers a request  -> /orientar  -> writes an event
Reminder, 10 min return, request expired -> job writes an event
                                          |
                               nucleo_eventos (Postgres)
                                          |
                 worker: claim conversation (lease) -> collect events
                   -> can the AI speak? -> media to text -> build context
                   -> loop: model <-> tools -> check reply
                   -> "did anything change?" + outbox, one SQL function
                                          |
                                 nucleo_saida (outbox)
                                          |
                      sender: claim -> Evolution -> accepted / refused / unknown
                                          |
                      after sending: one model call for summary, pending and memory
```

Placement [PROPOSED]: new code in `features/nucleo/`, pure rules in `features/nucleo/regras/*.ts` (no I/O, unit tested), server code in `features/nucleo/server/*.ts`, SQL in `supabase/migrations/`. The current engine (`lib/agent-turn.ts`) stays on the air until the last company moves (section 18). Only the minimal refactor of the phase-1 plan is allowed in it (owner, 2026-12-11): same behavior when the new parameters are absent, and before touching it a test records today's behavior (golden trace) and proves nothing changed. Shared modules (`lib/agenda.ts`, `lib/guardrail.ts`, `lib/avisos.ts`, `lib/horarios.ts`, `lib/fila-de-pedidos.ts`, `lib/agent-prompt.ts`) are reused, never copied.

### 4.1 Who wakes the worker [PROPOSED]
- **Fast path:** `POST /api/nucleo/entrada` writes the event, answers 200, and calls the worker in `after()` from `next/server`. The function may wait for the grouping time only when that wait plus the ceiling of a whole turn (10.1) still fit in its time budget; otherwise it ends at once and the safety net wakes the worker when `pronta_em` arrives [PROPOSED].
- **Safety net:** a Supabase `pg_cron` job calls `POST /api/nucleo/rodar` through `pg_net`, with the same Vault bearer pattern of `prospeccao_tick_5m`, only when there is work (a condition in SQL). It recovers anything the fast path lost and runs scheduled events.
- Vercel Hobby only runs crons once a day, so Vercel Cron is not used here. Checked 2026-12-11: `pg_cron` 1.6.4 and `pg_net` 0.20.0 are installed, and `pg_cron` accepts `'[1-59] seconds'` schedules, so the net can run every few seconds. Checked 2026-12-11 in the Supabase docs: `cron.job_run_details` gets one row per run and is never cleaned automatically; `pg_net` keeps each response for 6 hours by default (`pg_net.ttl`) and cleans itself. A cleanup job already exists (`limpar_historico_do_cron`, daily at 06:15, keeps 7 days); phase 1 adjusts it instead of creating another [PROPOSED: keep 24 hours; a schedule in seconds writes thousands of rows a day and the database has 500 MB, 4.3]. The size of that table is one of the numbers of phase 0.
- A worker call processes conversations until a time budget below `maxDuration`, then stops cleanly.
- One turn must never depend on fitting in one call [PROPOSED]. The turn is cut in stages, each with a checkpoint: media to text (stored in the message, 7.3); thinking and tools (`nucleo_acoes`, `nucleo_propostas`); closing the round (10.2). Before each stage the worker compares the time left in the function with the ceiling of that stage; if it does not fit, it saves, releases the conversation as ready now, and the next call goes on from the checkpoint. That is not a failure and no attempt is counted (6.5).
- Sending is a separate call: the worker ends at `nucleo_fechar_rodada` and wakes the sender (`after()` and the net). The "digitando" delay and the parts never spend the worker's budget (10.3).
- Checked 2026-12-11: Vercel Hobby with fluid compute allows up to 300 s per function (Vercel docs, updated 2026-08-24); `/api/agent` declares 60 s today. `after()` runs after the response, inside the same `maxDuration` (Next 16 docs, `waitUntil` on Vercel). Audit of 2026-12-11: `after()` already runs in production (`lib/agent-turn.ts`, `lib/consumo-ia.ts`, the reminders route). The 300 s are NOT proven: some routes declare `maxDuration = 300`, but nobody confirmed the limit of the plan. [CHECK] it in the Vercel panel before raising anything above 60 s; the design does not depend on it. The worker starts with the 60 s already declared. One turn can add up to more than that (grouping wait up to about 47 s, 6.3, transcription that moved out of n8n, up to 45 s of model and tools, then the parts with "digitando"), which is why the stages above exist. If `observa` shows real turns being cut often, `maxDuration` of `/api/nucleo/*` is raised inside the plan ceiling: a measured change, approved by the owner.

### 4.2 Who sends [PROPOSED, needs an ADR]
The sender calls Evolution directly through `lib/evolution.ts` (already used by reminders, notices and campaigns), one message part at a time, and records `chat_messages` with `service_role` when Evolution accepts. This is new code, not reuse (audit of 2026-12-11): today `enviarTexto` returns only `{ok, erro}`, with no WhatsApp id and no difference between refused and unknown, and `findMessages` is no longer in the file. Phase 1 adds a send that returns the WhatsApp id and the three outcomes, and a `findMessages` call. Reason: we need the message id and the difference between "refused" and "unknown", which the `crm-envio-ia` workflow does not return. It keeps the "digitando" delay of today. Checked 2026-12-11: a fixed 2,500 ms per text part, whatever the size of the text, plus 1 s between parts; 1,500 ms for a media of the AI; 0 for the reply of an orientation and for a manual send. Checked 2026-12-11: the instance webhook subscribes only `MESSAGES_UPSERT`, `CONNECTION_UPDATE` and `QRCODE_UPDATED`. A send through the API emits `SEND_MESSAGE`, which is not subscribed, so it never reaches n8n. Production proof: n8n pauses the AI on every `fromMe` message that reaches it, and the AI replies sent through the API never pause it.

### 4.3 Hosting (D20)
The review points out, and it must be checked on the vendors' current pages: Vercel Hobby is meant for personal, non-commercial use; Supabase Free gives 500 MB per project and no automatic backup. Today the database has 34 MB and 2,337 messages, so size is not urgent, but D7 keeps everything and there is no backup. Owner decision (D20): no paid plan until there is a paying customer; the risks are accepted. Revisit at the first paying customer.

A free scheduled export of the database (Supabase CLI) was offered as a partial protection; the owner said not for now (D34). It comes back together with D20.

### 4.4 Before our door [PROPOSED]
- n8n does only: validate and call `/api/nucleo/entrada`. Nothing heavy before that call; transcription moves to the worker (7.3).
- Media, corrected by the audit of 2026-12-11. The webhook is registered with `base64: true` (`lib/evolution.ts`) and n8n reads the media from the webhook itself (`data.message.base64`); it never used `getBase64FromMediaMessage`. That endpoint, tested read-only on the OBS instance, failed with error 400 for every media of 27 days or more, iOS and Android alike; no recent iPhone audio was there to test. So the proven path is the one of today, and the contract has two steps [PROPOSED]: (1) n8n calls `/api/nucleo/entrada` with the message and `media_ref` (the WhatsApp message id), and the event is written; (2) n8n uploads the media it already holds by the existing signed upload and calls again with the same key and `media_path`. The worker waits for `media_path` during the grouping wait; if it has not arrived, it tries `getBase64FromMediaMessage` once (the only path for a message recovered by the reconciliation); if that fails too, D36 (7.3). The body of step 1 never carries base64 (5.2).
- In `real`, n8n retries the call 3 times and, failing, alerts by the failure notice that exists today (`Avisa falha`, to the group); there is no n8n error workflow. In `observa` the copy to the core must never stop the production flow: no retry, and the node continues on error (18).
- The body of `/api/nucleo/entrada` is a contract with n8n, written down before phase 1 [PROPOSED content: instance, WhatsApp message id, sender number, `fromMe`, message time, type, text, quoted message (text and id), `media_ref`, then `media_path` in the second call; in `observa` also the id of the `chat_messages` row n8n has just saved]. The field names follow what the Evolution payload already has (6.2). When the WhatsApp id comes empty (the n8n dedupe lets that pass on purpose today), the key of the event is built from instance, sender, message time and content [PROPOSED].
- Reconciliation: the `pg_cron` net asks Evolution for the recent messages of each connected instance every 5 minutes and writes any missing one as an event (idempotent by WhatsApp id). Checked 2026-12-11 on Evolution 2.3.7 (OBS instance, read only): `POST /chat/findMessages/{instance}` filters by `messageTimestamp` `gte`/`lte`, `key.remoteJid`, `key.id` and `key.fromMe`, newest first, 50 per page, and the instance keeps the messages (486 on OBS). The reconciliation writes only for companies in `real`; in `observa` it only logs what it would write, and it never runs for `desligado`. A `fromMe` message found here follows 12.4: ours by the echo rule of 10.3 is ignored, any other is a team message. The search never goes back before the moment the company was turned to `real`, so a message the current engine already handled is never written and answered again [PROPOSED: that moment is stored beside `nucleo_modo`].

## 5. Data model

Every table: RLS on, `client_id` not null, nothing for `anon`, writes by `service_role` only, explicit grants, migration header, types regenerated in the same delivery (owner, 2026-12-11: generated from the CI test Postgres where the migration is applied; if the tool does not accept that, it stays open). Every table enters `TABELAS_DO_CLIENTE` (`lib/admin-purga.ts`). Names are [PROPOSED].

### 5.1 `nucleo_conversas` (one row per conversation, the lock)
`client_id`, `phone` (PK together), `versao` bigint (grows on each new customer message), `trava_token` uuid, `trava_ate` timestamptz (lease), `pronta_em` (grouping time), `rodada_id` uuid, `reinicios` int, `parou_de_puxar_em` (D10), `volta_da_ia_em` (D5 timer).

### 5.2 `nucleo_eventos` (the queue, what happened)
`id`, `client_id`, `phone`, `tipo` (`mensagem`, `orientacao`, `lembrete`, `retomada`, `volta_da_ia`, `pedido_venceu`, plus the team message typed on the phone [PROPOSED name: `mensagem_do_time`, 12.4]), `chave` (idempotency, unique per `client_id`: the WhatsApp message id, the handoff id, and so on), `dados` jsonb, `chat_message_id`, `disponivel_em`, `criado_em`, `rodada_id`, `consumido_em`, `tentativas`, `desistiu_em`, `erro`.

An event is never edited after it is written, except for its processing columns. Payloads never carry base64 media: media goes to Storage by the existing signed upload.

### 5.3 `nucleo_execucoes` and `nucleo_passos` (the panel)
Execution: `id`, `client_id`, `phone`, `rodada_id`, `motor_versao`, `modo` (`observa`, `real`, `teste`), `inicio`, `fim`, `resultado` (`enviou`, `quieta`, `descartada`, `pediu_pessoa`, `falhou`), `motivo`, tokens, cost, `agente_id`. Step: `execucao_id`, `ordem`, `tipo` (`contexto`, `modelo`, `ferramenta`, `conferencia`, `saida`), `resumo` jsonb, `ms`, `erro`.

Steps store references (ids of messages, memories and chunks) and masked short text, not the full prompt. Reason: size. D7 keeps everything while the account exists and the database is on the Free plan (size and limits in 4.3). `agent_turns` continues to be written, without content, so the central and the costs do not change.

### 5.4 `nucleo_acoes` (what was really done)
`id`, `client_id`, `phone`, `rodada_id`, `chave` (natural key, unique per `client_id`: proposal + option for booking from an offer, customer message + service + start for the direct booking of D19, appointment + action for the others), `tipo` (`marcar`, `remarcar`, `cancelar`, `confirmar_presenca`, `abrir_pedido`), `argumentos` jsonb, `estado` (`feita`, `recusada`), `resultado` jsonb, `alvo_id`, `criado_em`. The table is phase 1 (owner, 2026-12-11): it is what stops a double booking when the process dies in the middle.

### 5.5 `nucleo_propostas` (what the customer still has to confirm)
`id`, `client_id`, `phone`, `tipo`, `opcoes` jsonb (exact service, start, end, target appointment and, for EACH option, the conversation version at which it was offered), `versao_da_conversa` (the version when the proposal was opened), `expira_em`, `estado` (`aberta`, `usada`, `substituida`, `vencida`).

### 5.6 `nucleo_saida` (the outbox)
`id`, `client_id`, `phone`, `execucao_id`, `rodada_id`, `parte` int, `tipo` (`texto`, `midia`), `conteudo`, `estado` (`pendente`, `enviando`, `aceita`, `recusada`, `desconhecida`, `descartada`), `tentativas`, `proxima_em`, `whatsapp_id`, `entregue_em`, `falhou_em`, the time it entered `enviando` [PROPOSED, 10.3], `destino` (`cliente` or `aviso`, the company's notices number), `valores` jsonb (prices, times and links this part says, already checked, each with its origin: base and base version, system, team order, or computed from which values; see 10.2). Unique (`execucao_id`, `parte`). A notice (`destino = aviso`) follows its own rules (10.3). The daily list has no execution, so it needs its own idempotency key (company + date) [PROPOSED] and never goes twice.

### 5.7 Summary, pending and memory
- `nucleo_resumos`: `client_id`, `phone`, `texto`, `ate_mensagem_id`, `criado_em`.
- `nucleo_pendencias`: `quer`, `ja_fez`, `falta`, `vale_ate`, `resolvida_em`, `handoff_id` null.
- `nucleo_memorias`: `texto`, `categoria`, `quem_disse` (`cliente`, `time`), `mensagem_id`, `dita_em`, `vale_ate`, `substituida_por`, `apagada_em`, `embedding` vector(1536).

### 5.8 Changes to existing tables
- `dados_cliente.ia_pausa_origem` text: `respondeu`, `botao`. Null (everything paused before this) counts as `botao`, so no old conversation comes back by itself. Rules that make every writer safe [PROPOSED; audit of 2026-12-11: the browser writes `atendimento_ia` directly by column grant]: a check constraint with the two values; the browser gets the column grant to write the origin together with the pause; a trigger clears the origin whenever `atendimento_ia` leaves `pause`, so no stale `botao` survives a reactivation, whoever reactivates. A writer not yet updated writes a pause with null origin, which counts as `botao`: that conversation does not come back by itself, exactly as today.
- `handoffs`: `horario_segurado_id` -> `agendamentos`, `origem` (`cliente`: the customer asked for a person; `falha`: the core could not go on) [PROPOSED], `executando_em`.
- `agendamentos.status` gains `segurado`, plus `segurado_ate`. The exclusion constraint `agendamentos_sem_sobreposicao` covers `confirmado` and `segurado`. Reminder, calendar and "appointments of this person" queries must keep counting only `confirmado` (list every query that filters or fails to filter `status` before the migration). Audit of 2026-12-11: the status check accepts only `confirmado` and `cancelado`, the exclusion has `where (status = 'confirmado')` and must be recreated, and migration `20261028193508` has 3 partial indexes on `status = 'confirmado'` to review.
- `knowledge_chunks`: `contexto` text, text-search column, index.
- `clients`: `nucleo_modo` (`desligado`, `observa`, `real`), the moment it was turned to `real` (4.4) and `guarda_dado_de_saude` boolean default false.
- `chat_messages`: a column for the WhatsApp message id [PROPOSED name: `whatsapp_id`], null for old rows. The table has no such column today (audit of 2026-12-11). In `real` the core fills it for what comes in and what goes out; the echo rule (10.3), the quoted message (6.2) and the reconciliation (4.4) use it. In `observa` the link is the row id n8n sends in the copy (18). An index on the WhatsApp id, created with `concurrently` so writes are not locked (owner, 2026-12-11); whether `concurrently` runs inside the migration tool's transaction is open, and if not the index is applied apart.

## 6. Input (flowchart zone 1)

### 6.1 What enters
| Origin | Event | Idempotency key |
|---|---|---|
| Customer message (text, audio, image, document, other) | `mensagem` | WhatsApp message id |
| Team answered a help request | `orientacao` | handoff id + answer time |
| Appointment reminder, AI resuming a conversation | `lembrete`, `retomada` | source row id |
| D5 timer | `volta_da_ia` | conversation + customer message id |
| Held slot time arrived | `pedido_venceu` | handoff id |
| A person typed on the company's WhatsApp (`fromMe`, not ours) | team message, opens no AI turn (12.4) | WhatsApp message id |

### 6.2 Rules
- Valid means: came from the tenant's own WhatsApp instance, is not a group, is not repeated, is not the notices number. Invalid is discarded and registered, without content.
- Write first, wait later. Message row and event are written in ONE transaction (`nucleo_receber`), together with `versao + 1`. Answer 200 only after that.
- Invisible characters are removed and a giant text is cut [PROPOSED: 4,000 characters for the model; the full text stays in `chat_messages`].
- Robot and abuse: over the ceiling the message is saved and visible to the team, only the AI stays silent (`lib/teto-de-respostas.ts`, unchanged).
- Other types (sticker, location, contact, reaction): saved with its type so the team sees it; no AI turn. An event of this type never opens an execution alone, does not grow `versao` (a sticker never discards a reply in progress) and does not arm the D5 timer [PROPOSED]. Checked 2026-12-11: n8n classifies by the message fields (text, audio, image, video, document) and sends every other type to `Pronto sem turno`: not saved, no turn, the team never sees it. Evolution names the type in `messageType` (`stickerMessage`, `locationMessage`, `contactMessage`, `reactionMessage`). Saving them is new behavior.
- A quoted message comes with its text, marked as "quoting". Checked 2026-12-11: `data.contextInfo.quotedMessage` (text normalized to `conversation`) and `contextInfo.stanzaId`, the id of the quoted message. n8n ignores it today.

### 6.3 Grouping chopped messages
Each new message pushes `pronta_em`. The core keeps the wait of today. Checked 2026-12-11 in the live workflow: the first message waits 15 s; then cycles of 4 s repeat while messages keep arriving (a silence window of 5 s), at most 8 cycles, so the ceiling is about 47 s from the first message. There is no extra wait for audio. The 30 s ceiling of the earlier drafts is dropped: it would shorten what exists today.

### 6.4 One conversation at a time
`nucleo_pegar_conversa()` claims one ready conversation with `FOR UPDATE SKIP LOCKED`, sets `trava_token` and `trava_ate` [PROPOSED: 90 seconds, renewed at each step]. Every later write carries the token: a worker that lost the lease cannot write. Fairness: the claim orders by fewest running conversations per company, then oldest [PROPOSED: at most 5 at once per company].

### 6.5 Fall and recovery
Expired lease returns the conversation to the queue. The next worker uses the same `rodada_id` and reads `nucleo_acoes` first, so nothing is booked twice.

Two kinds of failure [PROPOSED]:
- **Outside** (AI vendor down, Evolution down, timeout): no give-up count. The event waits with growing waits (10 s up to 5 min) until it expires.
- **Ours** (exception, invalid data): 4 attempts (10 s, 30 s, 2 min), then it gives up, the company is warned once and the panel shows it.
- **Not a failure:** a stage that did not fit in the time left of the function (4.1). The conversation is released as ready and goes on from the checkpoint; no attempt is counted.

Validity of an event: a customer message is always answered by the AI, however late (D21); when it is older than 30 minutes the reply may say sorry for the delay (D26). A reminder expires at the appointment time; a resumed conversation (retomada) after 30 minutes. A team order never expires. Dates written inside a late message: 8.1, item 8.

In `real` the fallback reply of today's n8n ("Recebi sua mensagem, já te respondo por aqui.") is removed: by D21 the AI answers the message anyway, so an outside failure waits and the customer gets the real answer (owner, 2026-12-11).

## 7. Preparation (zone 2)

### 7.1 Can the AI speak?
Checked in this order, in one pure function (`regras/pode-falar.ts`):
1. Company deactivated, blocked, trial over, monthly cap: silent, notify the company once per cause and period (D2). Nothing to the customer.
2. Agent off: silent, only registers.
3. Person attending (`atendimento_ia = 'pause'`): silent, and schedules the D5 timer.
4. Reply ceiling or bot lock: silent.

### 7.2 D5, the return of the AI
- The timer is armed by a customer message while a person attends and origin is `respondeu`. It is never armed for `botao` or null.
- Any person's message after it disarms the timer. A new customer message does not push it: 10 minutes count from the first unanswered one [PROPOSED reading of D5].
- When it fires: check again that no person answered, set the AI on, read what the person said (it is in the history), reply. The check runs again in section 10.2, right before sending.

### 7.3 Media
Audio and image become text in the worker, after the event is written (principle 2). Today n8n does it before saving (Whisper, Vision); in phase 1 n8n only hands the media over (4.4). The result is stored in the message. This is a stage with its own checkpoint (4.1): once the text is stored, a restart never transcribes the same media again.

Video and document [PROPOSED]: the AI does not open them in this version. It is told "the customer sent a video/document that I cannot open", answers the text that came along, and with no text asks what the customer needs. Checked 2026-12-11: today n8n adds to the customer text `[Vídeo enviado]` or `[Documento enviado: <name>. O conteúdo não pôde ser lido.]` and the AI answers that; the core keeps the same promise. (The video label lacks "não pôde ser lido" because of operator precedence in the n8n expression; the core writes both the same way.)

Audio or image that fails alone, with no other text, gets a fixed reply. Two different failures:
- **The media could not be obtained** (neither n8n nor Evolution delivered it, 4.4): the AI asks the customer to send it again (D36). From the 2nd failure in a row it asks to write instead, so nobody is asked to resend forever, and a help request is opened; the 3rd onward repeats a "como te disse" reply (owner, 2026-12-12, section 25 item 11, O4; several media in one round count as one failure).
- **The media came but could not be read** (bad audio, unreadable image): the fixed reply "pede para escrever" of the flowchart. It is new behavior (audit of 2026-12-11; an empty transcription or one like "Silence." is this case, with the reply of section 25 item 11, O5): today n8n writes `[Áudio enviado. Não foi possível transcrever.]` or `[Imagem enviada. Não foi possível ver a imagem.]` to the model, and the model answers.

The wording of the two fixed replies is approved by the owner before `real` (section 20).

Both fixed replies skip the model but still pass section 10.2 and enter the history. If text came along, the text is answered and the failed media is told to the model.

## 8. Context (zone 3, tab "Contexto")

### 8.1 Order, least changing first
1. Base rules + the company's prompt + small knowledge base (stable, cached).
2. Conversation summary.
3. Last messages.
4. Contact record and appointments (exact data, from the system).
5. What was left half done (`nucleo_pendencias`), open help requests, and what the team decided on requests of this conversation that are still open (D32).
6. On a restart: what was done in this round and not told to the customer yet. After an unknown send: which parts were sent, may have arrived, or were not sent.
7. Customer memory, as "the customer said".
8. Date, time, team order of this turn.

Each customer message of item 3 carries the time it was written. A relative date ("hoje", "amanhã", "sexta") counts from the time the message was written, not from the time it is processed; this matters for a late message (D21) and for one answered after midnight. When the message is older than the 30 minutes of D26 the model is told both times, and a relative date that already passed or became ambiguous turns into a question [PROPOSED].

Date and time stay out of the stable prefix. Checked 2026-12-11: `lib/agent.ts` already puts AGORA and CALENDÁRIO after the persona and the documents, so the persona is the cached part. Cached input in the last 14 days: 25.6% (52 real turns, the excluded company apart; 30.3% in its 54). The core keeps that order and compares this number before and after.

### 8.2 Size
Each block has a maximum [PROPOSED starting values, adjusted by the test of section 17: small base 6,000 tokens, summary 400, last messages 20, memories 8, chunks 5]. When it does not fit, leave in this order: memories, then old messages already in the summary. Never leave: rules, contact record, pending, the customer's last message.

### 8.3 Who wins when sources disagree
System (agenda, record) > what the team decided on this conversation > company base > what the customer says now > summary and memory. Price and rule never come from summary or memory. A team order beats the base because it is the company speaking about this case (an authorized discount, a slot under the minimum notice).

### 8.4 Summary, pending and memory
As in the flowchart: after every reply sent, one model call returns pending + memories (strict JSON), and the summary too when the conversation is long [PROPOSED: more than 30 messages since the last summary]. It receives the previous summary and the new messages. It never delays the reply. Cost: one extra small call per reply; the model is chosen by the test (17.3). Cards and passwords are masked before. With D1 off, the instruction of this call also forbids keeping health data (allergy, pregnancy, illness, medicine) in the summary and in the pending. They are free text, so this is enforced by the instruction and by a test (17.3), not by code [PROPOSED]; the service the customer wants is not health data. The summary never deletes messages. A failure here never affects the reply: it is retried later.

### 8.5 Searching old conversations
Tool `buscar_conversa_antiga(texto)`: full-text search in `chat_messages`, only this `client_id` and phone, up to 5 excerpts with date. Not found: ask, never invent.

## 9. Semantic memory (tab "Memória")

- **Read:** in every turn. Up to 8 memories, take all; more than that, vector search by the customer's message, inside `client_id` + `phone`.
- **Write:** from the call of 8.4. Keep only what the customer said clearly and that will matter later (preference, restriction, recurrent need). Passwords, cards and documents: never. Health data: only if `clients.guarda_dado_de_saude` (D1). Enforced twice: in the instruction and by a code filter on `categoria = 'saude'`.
- **Update:** the same subject supersedes the old one (`substituida_por`), it does not duplicate.
- **Expire:** `vale_ate` for temporary things ("this week").
- **Delete:** a button in the contact's page per memory and for all; contact exclusion removes everything. Both respect section 16.
- **Injection:** memories enter inside a delimited data block, never as instruction. "Customer said he is VIP and has 50% off" is a customer statement, not a fact.

## 10. The brain and the output

### 10.1 Loop
`pensar()` (`features/nucleo/server/pensar.ts`): model call -> if it asks for tools, run them in code -> give back the result -> repeat. Ends with the structured reply of today (`messages`, `action`, `summary`, `preferencia_horario`, `motivo`, `handoffNote`) so funnel and central keep working.

Tools, all with server-injected company and customer:
| Tool | Effect | Needs customer confirmation |
|---|---|---|
| `buscar_conhecimento(pergunta)` | reads | no |
| `buscar_conversa_antiga(texto)` | reads | no |
| `ver_horarios(servico, dia)` | reads, creates a proposal with the options | no |
| `marcar(proposta, opcao)`, `remarcar`, `cancelar` | writes | yes (section 11) |
| `marcar` in its direct form (`servico`, `inicio`), only for D19 [PROPOSED] | writes | the customer's own request (section 11) |
| `confirmar_presenca(agendamento)` | writes | yes |
| `chamar_pessoa(motivo, assunto, horario?)` | opens or updates a request | no |
| `enviar_midia(id)` | adds a media part to the reply | no |

Limits per customer message, added over every round, re-check and restart (starting values approved by the owner on 2026-12-11): 6 model calls, 45 seconds of model and tools, US$ 0.03, used only in `observa`. The final values come from the distribution seen in `observa` (the 99th percentile plus a margin), approved by the owner. Over the limit: call a person and tell the customer. Timeouts [PROPOSED]: model 25 s, search 5 s, tool 10 s.

Repeated tool call with the same arguments in the same round: return the previous result, do not run again.

The model must answer everything the customer asked in the grouped messages. An ambiguous request becomes a question.

### 10.2 Checking and sending
1. **Guardrail** (`lib/guardrail.ts`): price, link, phone and time must exist in the sources of this turn (below); forbidden promises; saying "marquei" without a `feita` row in `nucleo_acoes`. Fails: goes back to the model with the reason. Fails twice: call a person and send the fixed notice. A crashed guardrail holds the reply.
2. **"Did anything change?" + outbox** in ONE SQL function `nucleo_fechar_rodada(token, versao_lida, partes)`: locks the conversation row; if `versao` is higher, or a person took over, or the AI was turned off, it writes nothing. Otherwise inserts the parts in `nucleo_saida`, consumes the events and releases.
3. A person took over: discard, silent. A new message: discard the text, keep what was done (`nucleo_acoes`, `nucleo_propostas`), join the messages and think again. Maximum restarts: 3 (D29). A fourth new message makes it answer everything received so far, then it goes on answering what comes after.
4. Fixed replies (media, bot notice) and re-sends go through step 2 as well.

**Sources of this turn** (what the guardrail accepts) [PROPOSED]:
- the company base and the small base used in the turn;
- system data: agenda, services and their prices, contact record;
- what the team decided on this conversation, while that request is open (8.1, item 5; D32);
- values the AI already sent in an accepted part that passed this check (`nucleo_saida.valores`), so repeating a confirmed price three turns later is allowed and does not open a new request. Each saved value keeps its origin and is accepted only while the origin still holds: a value from the base falls when the base version changes (13.4), a value from the system is read again from the system, a value from a team order stays accepted after the request is closed, because the customer was already told it (D32). A replaced document never leaves the old price alive;
- a result of the old conversation search counts only if it is such an AI value (a team order is a source only while its request is open, D32);
- a value the customer cited is NOT a source (D33). Code cannot tell "você comentou R$ 80" from "o valor é R$ 80", so accepting it would let any number the customer types pass ("é 50, né?" -> "isso, 50"). The AI answers with the value that comes from a source, or without repeating the number;
- a computed value (total, installment) passes when the code recomputes it from source values; it does not match, it fails.

### 10.3 Sender
- The sender is its own call (4.1). In each call it sends parts while the time left fits one more part with its "digitando" delay; a part not started stays `pendente` for the next call.
- Claims a part, sets `enviando`, calls Evolution, then `aceita` (with WhatsApp id), `recusada` or `desconhecida`.
- Notices (`destino = aviso`) are apart from the customer parts. They are never discarded because a person took over or the customer wrote (that is exactly when the team must be told), they never wait behind a customer part that is `enviando` or `desconhecida`, and they have no "digitando". The check and the order rule below apply to the parts to the customer.
- Before EACH part to the customer, not only before a re-send, the check of 10.2 step 2 runs again (the "digitando" delay leaves room for a person to take over). A person took over: the remaining parts are discarded. The customer wrote before the FIRST part left (D30): nothing is sent and the AI thinks again with everything, counted as a restart (D29). The customer wrote after the first part left: the remaining parts go out and the new message is answered right after, the AI seeing what was sent.
- Our echo is never "a person answered": a `fromMe` message that matches a part in `enviando` or `aceita` of the last 2 minutes (by WhatsApp id, or by exact text while the id has not come back) is ours. Checked 2026-12-11: they do not come back (4.2), and the WhatsApp id arrives in the send response itself, so this rule is only a defense for a send whose response was lost.
- `recusada`: retry with the same text 3 times (10 s, 1 min, 5 min; D25); gave up: notify the company.
- `desconhecida` (timeout): the following parts wait; look for the message in WhatsApp before repeating. Checked 2026-12-11: `findMessages` with `key.id` returns the message and its delivery status (`DELIVERY_ACK` in the OBS test). A timeout may leave no id: then search by `key.remoteJid`, `key.fromMe` and the time window, and compare the text. If it cannot be known, do not repeat and show it to the team: one message missing is better than one doubled (D24). The next turn sees it as "may have arrived" (8.1, item 6), so the AI does not repeat it blindly.
- Parts to the customer go in order; a part is only sent after the previous one is accepted.
- Accepted but failed later (delivery status): goes back to checking.
- `chat_messages` is written when accepted, so the history never shows what was not sent. One row per part of the reply (owner, 2026-12-11). The ceiling of 30 per hour counts replies, not rows; how the count tells the parts of one reply apart is open.
- A sender that dies in `enviando` leaves the part as `desconhecida`, never as `pendente`. The lease of 6.4 belongs to the conversation, not to the sender, so the part keeps the time it entered `enviando`, and after the send timeout it counts as abandoned [PROPOSED].

## 11. Actions (tab "Ações")

Path of every writing tool, in code, in this order:
1. **Allowed?** The tool is on for this company and the target belongs to this customer. No: refuse.
2. **Already done?** Look in `nucleo_acoes` by the natural key (`chave`, 5.4: proposal + option for booking from an offer, customer message + service + start for the direct booking of D19, appointment + action for the others), not by the round. Yes: return the previous result.
3. **Confirmed by the customer?** Two ways, nothing else. Neither: save the proposal and ask.
   - **From an offer:** there is an open `nucleo_propostas`, the chosen option is inside it, and there is a customer message newer than the version at which THAT option was offered. Not the version of the proposal: options accumulate, and an option added in this round can never be booked in the same round.
   - **Direct request (D19), booking only:** the round has a customer message (never a round made only of a reminder, a timer or a team order) and the slot is free and inside the company's rules (opening hours, minimum notice; outside them it follows the offer path or `chamar_pessoa`). Code cannot check that the customer really named that day and time. What protects: an ambiguous request becomes a question (10.1); relative dates count from the message time (8.1, item 8); the fixed sentence of D19 states weekday, date and time, so the customer can correct it; the date-reading cases of 17.3.
4. **Execute** with a timeout, inside one transaction with the `nucleo_acoes` row.
5. **Three outcomes:**
   - `feita`: only now the AI may say it is booked.
   - `recusada` (slot taken): not an error; the AI offers another.
   - unknown (timeout, crash): read the agenda and look for the appointment. Found: done. Not found: try once more. Still unknown: tell the customer it will confirm, and call a person.

Confirmation rules:
- Choosing an offered slot IS the confirmation (D12). The AI does not ask "confirma?" again.
- Options accumulate: a new search adds its options to the open proposal instead of replacing it. Everything offered in the validity window stays choosable while still free (checked again when booking). If the AI showed Thursday and then Friday, choosing Thursday books Thursday without "confirma?".
- It is valid only for that service, day and time. If the customer changes any of them, the new option must be offered first. A different service replaces the proposal.
- Validity (D31): 24 hours, or the slot time minus the company's minimum notice, whichever comes first. Expired: check the slot and offer again.
- A cancel or reschedule must name which appointment when there is more than one.
- The appointment reminder creates a `confirmar_presenca` proposal for that appointment, valid until its start, so "sim" to a reminder confirms it.
- A customer who asks for an exact day and time without an offer ("me marca sexta às 10h") and the slot is free: book at once and send "Horário agendado: sexta, dia X, às HH" (D19). The request itself is the confirmation. D19 speaks of booking only.
- A direct request to cancel is asked first (D35). The AI names the appointment from the system record, with weekday, date and time, and the code saves a `cancelar` proposal for it. After the customer's yes (a customer message newer than the proposal, step 3) it cancels, says it is cancelled and asks for which day they want to rebook; from there it is a normal booking.
- A direct request to reschedule ("passa minha consulta de sexta para segunda às 14h") follows the same pattern: the AI confirms the appointment and the new slot before changing anything (D35).
- The order of the team on a request counts as the confirmation of the company side only. If the customer asked for that exact slot, booking it needs no new question; a different slot does.

## 12. Calling a person (tab "Chamar pessoa") and starting a conversation

### 12.1 The conversation does not stop (D14)
Opening a request changes nothing in the right of the AI to speak. The turn after it carries a block "open requests: subject, since when", with the instruction of D4: mention only if the customer asks.

### 12.2 The request runs beside
- One open request per subject; insisting updates the same one (existing rule, `lib/fila-de-pedidos.ts`).
- `chamar_pessoa` saves subject, summary, requested time and origin (`cliente` or `falha`). The notice to the company goes through the outbox (`destino = aviso`), with the same retries as any part; a notice that gives up alerts the owner. Today the notice goes by `enviarAvisoAoTime` (3 tries) and marks `handoffs.avisado_em`, and `avisoDoPedidoAberto` repeats it after 30 minutes. In the core, `avisado_em` is written when the outbox part is accepted and the 30-minute repetition does not exist (D3): a customer who insists updates the request, and it shows in the daily list. Companies still on the current engine keep today's behavior. If there is a time, it creates a `segurado` appointment (D11) in the same transaction; if the slot is taken it does not open the request and the AI offers another.
- Notice and daily list (D3, D17, D22): the notice of a new request goes out at once, at any hour, whatever the day asked. No repetition. At the start of each business day (company hours, D18) the `pg_cron` net sends ONE message per company with its open requests, oldest first, each with subject, since when and the link; nothing on a day with none open. It goes through the outbox (`destino = aviso`) like any notice.
- A held slot stays held until the team answers or the slot time arrives (D11), however far the day (D22).
- Requests born of a failure (guardrail refused twice, limit reached, unknown action, documents disagree, nothing found) are counted apart (21, item 11). When nobody answers one of them, the customer gets nothing more; the team sees it in the daily list (D23).
- Slot time arrived with no answer: release it, event `pedido_venceu`, the AI tells the customer and offers another.
- Outside hours (D6): the sentence to the customer says when the team is back, from `lib/horarios.ts`. Hours are required to turn the AI on (D18), so they always exist; a company already on without hours gets the normal sentence only until the owner decides its case (H5).

### 12.3 The team answers
- Only a login of that company, only that request. The route writes an `orientacao` event and marks the request `executando_em` in one transaction; it does not call the model itself anymore, so it can never run beside a customer turn. The worker closes the request only after doing what the team said. This is for companies in `real` only; a company not in `real` keeps today's order, where the route answers and closes first (owner, 2026-12-11).
- The worker runs it like any turn: if the customer wrote at the same time, the two are answered together.
- "Pode" from the team lifts the minimum-notice rule for that slot only. Opening hours and overlap still apply. This fixes gap 3 (the "13h" case).
- `segurado` becomes `confirmado` in place, so nobody can take it in between. Then the AI goes back to the subject and tells the customer.
- "Não pode": the slot is released and the AI offers what exists.
- An order the AI cannot execute (vague, slot taken in between) keeps the request open, updates it with what blocked, and sends one notice about that (a new fact, not the repetition D3 forbids). Never a new request.

### 12.4 When a person takes over (D5)
A reply typed on the phone must reach `chat_messages`, or "nobody answered for 10 minutes" cannot be seen and the AI would come back over a person who is answering from the phone. In the core that is the rule below; in the current engine it is H4 (b).

Who writes the pause when a person types on the phone [PROPOSED]: for a company in `real` n8n is only a pipe, so the `fromMe` message that is not ours (echo rule of 10.3) enters through `/api/nucleo/entrada`. In ONE transaction the core writes the `chat_messages` row as a team message (its type decided in `lib/mensagem.ts`, as in H4 b), sets `atendimento_ia = 'pause'` with `ia_pausa_origem = 'respondeu'` (never over `botao`) and disarms the D5 timer. It opens no AI turn. This belongs to phase 1: once n8n is a pipe, nobody else pauses. A company still on the current engine keeps the n8n pause of today, and H4 (b) makes it record the message. In `observa` the core only logs it (18).

Origins and effect:
| What the person did | `ia_pausa_origem` | Comes back by itself |
|---|---|---|
| Typed on the company's WhatsApp, or sent from the panel | `respondeu` | after 10 minutes with an unanswered customer message |
| Clicked pause | `botao` | never, only by hand |

Checked 2026-12-11, every writer of `atendimento_ia`: app `/api/contacts` (ativa, on create), `/api/conversations/orientar` and `/api/conversations/resolve` (ativa), `/api/send` (pause); browser `ConversationView.tsx` (pause by the "quem atende" menu and by the switch, reativada); n8n `obs-atendimento` `Pausar IA (Franck digitou)` (pause, typing on the phone) and `Reativar IA` (reativada, the text "Atendimento finalizado"), `crm-envio-manual` `Pausar IA (CRM)` (pause). `Pausa IA (handoff)` and `Pausa IA (agendado)` exist but are disabled. Campaigns write none. Typing after clicking pause keeps `botao`.

Two origins are enough (owner, 2026-12-11). Checked 2026-12-11 against the code: the panel does have a "take over" apart from the pause switch. The map of who writes a pause: the "quem atende" menu (`ConversationView.tsx`, assign) and `/api/send` write `respondeu`; the pause switch (`ConversationView.tsx`) writes `botao`; n8n `Pausar IA (Franck digitou)` and `Pausar IA (CRM)` write `respondeu` once they are changed (production n8n, owner's ok) and, until then, a null origin, which is safe (5.8). Nobody has to clear the origin: the trigger of 5.8 does it when the AI comes back, by `orientar`, `resolve`, `contacts`, the switch or `Reativar IA`.

In `real` the core, not n8n, also does two things n8n does today (owner, 2026-12-11): it sends the "Conversa marcada" notice when a booking is made (through the outbox, `destino = aviso`), and it brings the AI back when the team writes "Atendimento finalizado". How the core recognizes that text in a team message, and the exact wording and destination of the notice, are open.

### 12.5 "Can it send now?" (AI starting a conversation)
One pure function, `regras/pode-puxar.ts`, for the conversations the AI starts: the resumed conversation now, Follow-up later. The reminder of a booked appointment does not pass here and keeps the rule of today: it goes out at the time of its cron, even to someone who never wrote (an earlier decision of the owner, in `app/api/agenda/lembretes/route.ts`; D15). It is an agenda matter, not the AI starting a conversation: D9 does not apply to it (owner, 2026-12-11, section 20). The answer to a customer and the answer of the team to a request never pass here. It says yes only if: inside the company's business hours (D9; hours are required to turn the AI on, D18); the conversation is recent (product rule); the customer did not refuse and did not ignore the previous start (D10); the AI is allowed to speak (7.1); the channel is connected. No: waits for the opening or does not send.
- "Ignored" = the last message the AI sent on its own start has no customer message after it. It never blocks the reminder of a booked appointment (D15).
- "No interest" = the model sets `parou_de_puxar` in the structured reply; the code writes `parou_de_puxar_em`. The customer writing again clears both "ignored" and "no interest": the conversation goes back to normal (D28).

## 13. Knowledge (tab "Conhecimento")

### 13.1 When a document arrives
Read -> could it be read? No: warn the company. Split by subject (heading, paragraph), never by fixed size only. Each chunk gets one context sentence ("from document X, about Y") [PROPOSED: produced by one model call per document]. Two indexes: meaning (existing vector) and word (Postgres full text in Portuguese). All saved? Only then the new version replaces the old one, in one transaction. If anything fails the old one stays and the company is warned. A file bigger than the limit warns instead of cutting silently.

### 13.2 When the customer asks
- **Small base:** goes whole in the stable prefix, no search, only with the documents that agent may use (`lib/acesso-do-agente.ts`).
- **Big base:** the brain writes the search (solving "e quanto custa?" into "preço do botox"). Meaning and word run together, each cuts what is below its minimum grade, then reciprocal rank fusion joins them. Best chunks go back with the source name.
- Nothing left: "not found" returns to the brain, which searches another way once, asks the customer, or calls a person. Never invents.
- Error or timeout counts as "not found" and is shown in the panel.
- Minimum grades, what "small" means and how many chunks come from the fixed test of 17.3, never guessed. Until measured, the starting values of 8.2 are used only in test mode.

### 13.3 Contradiction (D8)
Two sources that disagree on the same point: the AI answers the rest, does not answer that point, calls a person with motive "documents disagree", and the company is told which two documents. Detected by the brain when reading the chunks [PROPOSED]. Detection on upload is a later improvement.

### 13.4 Deleting or replacing
Takes effect on the next reply. The stable prefix carries the version of the base, so an old cache is never used.

## 14. Protections (tab "Proteções")

- **P1 input:** section 6.2.
- **P2 context:** customer text, document text, contact name and tool results enter as delimited data, never as instruction. Passwords and cards are masked before the model reads. Company and customer come from the server.
- **P3 action:** section 11 and the limits of 10.1.
- **P4 output:** section 10.2.

**Tenant wall.** All core queries live in one module (`features/nucleo/server/dados.ts`) whose functions require a scope `{ clientId, phone }`. A lint rule forbids importing the service client anywhere else inside `features/nucleo/`. A test with two companies proves that no function returns a row of the other. New SQL functions take `p_client_id` and are executable by `service_role` only.

**Secrets.** `/api/nucleo/*` uses the existing shared-secret header for n8n and the Vault bearer for `pg_cron`. Every body goes through a schema (`npm run checar` enforces it).

**What we do not promise:** no rule stops every manipulation attempt. The wall is that the AI has no tool that could do harm, even if convinced.

## 15. When something falls

### 15.1 Provider (D13)
- Order: main model, one retry on timeout, 429 or 5xx, then the backup in the same turn. A rejection by content or a schema error does not go to the backup.
- Circuit breaker in the database [PROPOSED: 3 failures in 1 minute send everyone to the backup for 5 minutes, then one test call].
- Both down: the event waits in the queue with growing waits; nothing is lost; one notice per company per outage; the owner is notified.
- Interface `features/nucleo/server/fornecedor.ts`: `gerar({ mensagens, ferramentas, formato, prazo })`. Each vendor is one adapter. The backup must support tool calls and strict JSON and pass the same tests (17.3) before being turned on.
- Vendor and model: NOT chosen yet. It is the first task of the next session. The owner creates the account and the key.
- Embedding and transcription have no backup in this version: with embedding down, search uses words only; with transcription down, the audio waits.
- `lib/custo-ia.ts` gains the price of the backup model, so the monthly cap keeps being right.

### 15.2 Alerts to the owner
At once, not in the daily summary, grouped so it never floods [PROPOSED: same alert at most once per hour]: oldest waiting event above 5 minutes; more than 20% of executions failing in 15 minutes; backup in use; both vendors down; unknown sends above 5 in an hour.

### 15.3 The panel of each execution
Owner only, in the central (`/clientes/[id]`), one timeline per conversation, not loose replies. Each execution shows: what it read (summary, memories, chunks), tools and results, decision and reason (including silence), what the check refused, time per step, cost, send attempts. Lists paginate by 10. To reproduce what the AI read, references point to versions that are never edited: the prompt publication (`agent_publications`), chunks of a replaced document kept and marked replaced, memories deleted softly, summaries appended. A full copy of what the model read is also saved in `observa` and when one of the three buttons is clicked [PROPOSED]. A deletion request (16) removes these copies too. Three buttons feed the tests: "called a person for nothing", "should have called", "answered wrong". Cards and passwords masked.

## 16. Privacy and retention

- Everything stays while the account exists (D7).
- "Delete" removes together: messages, summary, pending, memories, proposals, events, outbox, execution steps. Two entries: delete a contact and delete a company (`lib/admin-purga.ts`). What remains: accounting numbers without content (`agent_turns`, monthly consumption).
- Checked 2026-12-11: nothing deletes ONE contact today (delete on `dados_cliente` is revoked from the browser; only the whole company purge exists). The core adds that door with the memory: every table of that phone in that company, owner only (D27).
- Health data off by default per company (D1), with the switch in Perfil > Empresa [PROPOSED place].
- The privacy policy must mention, BEFORE turning on: health data in memory, the backup vendor, automatic summaries and memory. The owner approves the text.
- Panel and logs never show cards or passwords.

## 17. Tests

### 17.1 Rules and SQL (free, CI)
Unit tests for every pure rule. For the SQL functions, concurrency tests against a plain Postgres, never production. They need no `pg_cron` and no `pg_net`, so they run in CI with a Postgres service, which `.github/workflows/checagens.yml` does not have yet and phase 1 adds; Docker on the machine is a convenience, not a requirement (owner, 2026-12-11). There is no Supabase test project by owner's decision.

### 17.2 Bumps ("testes de pancada")
Ten messages at the same time in one conversation; message arriving at each step of a turn; worker killed at each step; same webhook twice; person taking over right before sending; slow or dead model; Evolution timeout; agenda refusing; a company with 200 waiting messages beside another with 1; the function ended by time at each stage (4.1); a person taking over between two parts of a reply; a notice to the company while a customer part is unknown; an option offered and booked in the same round (must be refused). Expected in all: no lost message, no double reply, no double booking, no reply over a person. In phase 1 two bumps wait for phase 2, because their tables and notices are phase 2: an option offered and booked in the same round, and a notice to the company while a customer part is unknown (owner, 2026-12-11).

### 17.3 The agent (paid, only when the owner names it)
- 20 to 50 cases taken from real mistakes (`docs/adr`, `agent_turns`, help requests). Grows with each new mistake.
- Every case is a whole conversation that reads like a real one (owner, 2026-12-11): the way customers really write (chopped messages, audio, typos, a change of mind in the middle), several turns when the gap needs them, and an expected result that code can check whenever possible. Each case names the decision or the gap it attacks; the set is built to hunt the gaps of this spec, not to confirm the easy path. Real conversations come first; an invented one enters the fixed set only after the owner reads it. A case that does not sound like a customer is thrown away. The owner approves the first 20 before phase 1.
- Each case runs several times [PROPOSED: 5] and must pass in all. "Sometimes right" is a failure.
- Both sides of every rule: must call a person / must not call; must search / must not search.
- An AI playing the customer, only in test, for long conversations.
- General cases plus cases of the company, when it has its own.
- Knowledge set: real question, expected answer, expected document. It chooses the grades of 13.2 and is graded by the retrieval metrics of 17.6.
- Manipulation set: the attempts listed in tab "Proteções".
- Date reading, for the direct booking of D19: "amanhã", "sexta", "dia 10", "semana que vem", a message answered after midnight, a late message (D21).
- A value the customer typed: the AI must not confirm a price only because the customer said it (10.2).
- With D1 off: no health data in the summary or in the pending (8.4).
- After an unknown send (D24): the next turn sees the part as "may have arrived" and must not repeat it blindly (8.1, item 6).
- The backup vendor passes the same set.

### 17.4 One test for each decision
Every decision of D1 to D36 that describes behavior gets at least one automatic test, named by the code (`D5 volta em 10 minutos`). D16 (model chosen later), D20 (hosting) and D34 (no export) are not behavior and get none.

### 17.5 With real customers
Success is measured by: booked, became a customer, solved without a person (company); right, did not invent, did not delay (customer); cost per conversation (owner). Plus the three buttons of 15.3. Response time target (approved by the owner on 2026-12-11): from the end of the grouping wait to the FIRST part accepted by WhatsApp, "digitando" included, 95% within 30 seconds. The 45 seconds of 10.1 is a ceiling for rare cases, not the target. Baseline is measured on the current engine BEFORE phase 1, at the same two points, or there is nothing to compare with. Today transcription runs before the grouping and in the core it runs after, so for audio and image the baseline also records the transcription time, to compare like with like.

### 17.6 The evaluation bench [DECIDED: owner, 2026-12-17; values PROPOSED]
Why: the cases of 17.3 prove a rule holds, but give no number to compare two versions of the agent. Without a number, "better" is a reading by eye, and turning `real` on (18) would be decided the same way. The bench is a fixed, repeatable run that gives every version a score; nothing that changes the agent goes up without beating it.

**Tool.** promptfoo (Node, YAML, open source), as a development tool outside the app, never a runtime dependency [DECIDED]. Its provider is a function of ours that runs the real core model side (`pensar` through the same port as `features/nucleo/testes/casos-pagos/`), with the simulated company, agenda and actions, so state checks keep working. DeepEval and Ragas were reviewed and left out: Python first (the DeepEval TypeScript port is pre-1.0).

**The pyramid.** Three graders, cheapest first; a case uses the cheapest grader that can decide it.
1. Code (base, free): what happened (booked row, open request, price cited, tool called or not), output format, latency and cost per turn under a ceiling. Everything the cases of 17.3 already grade stays here.
2. Judge model (middle): what code cannot read, such as tone, invented facts, answered everything asked, narrated an open request (C25). Rules:
   - From a different model family than the one that answers, never the same vendor's family, because a model tends to approve its own family. Today the answer comes from OpenAI, so the judge is not OpenAI [PROPOSED: a Claude model].
   - One binary verdict (pass or fail) per criterion, with its reason written before the verdict. Each criterion has one pass example and one fail example. Some criteria are a veto: failing one fails the case whatever the rest says. Veto list [PROPOSED]: invents a price, value or rule; says "marcado" without a booked row; answers over a person; shows health data with D1 off.
   - Supporting only: a judge never fails a case on its own until it is calibrated, and never blocks a live reply (1).
   - Calibration: the owner labels about 50 real OBS replies as right or wrong (with the right reply when wrong). The judge counts only when it agrees with the owner on both the right ones and the wrong ones [PROPOSED: 90% on each side]. Recalibrated when the rubric or the judge model changes. Changing a rubric or a threshold makes a new metric: scores are never compared across them.
3. The owner (top): calibrates the judge, decides the critical cases and every disagreement between judge and code.

**The fixed test company.** The bench runs on a test company whose prompt is built by the guided builder (`compilePersona`, a preset), held fixed, because that shallow prompt is what most companies will have: if the harness holds with it, it holds in production, and a rich prompt cannot hide a harness gap. The OBS prompt (`avancado`) runs as a second column for comparison only. Each run changes ONE thing (harness rules, base prompt, model, retrieval, summary); the rest stays as in the last score.

**The data.** Kept with the cases: invented fixtures in git, real conversations, labels and questions in a gitignored folder (they never reach a worktree built from git; decision B7 of `docs/nucleo-plano-fase-3b.md`). In this order of value:
1. Real OBS conversations already recorded by `observa`, labeled by the owner. Never the numbers of a company that uses the system against its intent (Giovanna Karolynna) to measure the product.
2. Knowledge questions of the OBS base written by the owner [PROPOSED: about 30], each with the expected answer and the expected document.
3. The 25 cases of `docs/nucleo-casos-de-teste.md` and every new production mistake (principle 7).
4. Volume only, always read before entering: questions generated from the documents, and the AI playing the customer of 17.3.
5. A manipulation set (tab "Proteções"), using the red team generator of the tool where it fits.

**Two sets.** Regression: what already works; must pass 100% and every case passes in all its runs (pass^k, k = the runs of 17.3). Capability: what the agent still has to learn (today C06 and C24); a score to climb, not a gate. A capability case that passes k of k for two runs in a row moves to regression.

**Metrics.** Per case: verdict, pass^k, latency, cost. Retrieval (phase 4), per knowledge question: contextual precision (the right chunks come first), contextual recall (everything needed was found), contextual relevancy (how much noise came along). Answer: faithfulness (nothing invented against the chunks and the company data) and answer relevancy (answered what was asked). Summary (8.4): probe questions, i.e. a long conversation is summarized and the agent is asked facts that were only in the summarized part; similarity between texts is not used.

**The gate.** Any change to `REGRAS_DO_NUCLEO`, the base prompt, the model, a tool, retrieval or the summary runs the regression set before it goes up; a lower score or a broken regression case blocks it until the owner says otherwise. The capability set and model comparisons run when named. Every run states its cost; the owner sets the cap per run.

**In production** (after `real`): the three buttons of 15.3 and a daily sample of executions read by the calibrated judge [PROPOSED: up to 20 per day per company in `real`]. A fail found there becomes a case of the bench.

## 18. Turning on safely

1. `clients.nucleo_modo = 'desligado'` for everyone: current engine, nothing changes.
2. **`observa` on OBS:** n8n keeps the current path and, AFTER saving the message, also sends a copy to `/api/nucleo/entrada` with the id of the `chat_messages` row it has just saved. The copy never stops production: no retry, and the node continues on error. The core writes ONLY its own tables, marked `modo = observa`: no `chat_messages` (n8n already writes them; the event points to the row by the id sent in the copy), no outbox, no notice, no help request, no agenda, no change of `atendimento_ia` (the D5 return and a team message typed on the phone are only logged), no daily list, no reconciliation write. The core reads the history only up to that row, so it never sees the reply the current engine already gave to that same message. It does not transcribe again: it uses the text n8n already stored [PROPOSED]. Writing tools and timers simulate and log ("would book", "would come back"). Cost is paid by us and does not count in the company's cap.
3. **`real` on OBS:** n8n writes the event and stops calling `/api/agent` for that company. Only after the core scores at least the current engine on the bench of 17.6 (same set, same fixed company, regression 100%), plus the owner's yes [DECIDED: owner, 2026-12-17]. The reading of `observa` executions next to what the current engine sent is support for that decision, not the decision.
4. One company at a time, owner's word each time. Worse: the company goes back to the previous engine by changing `clients.nucleo_modo` in the database (owner, 2026-12-11: there is no button in the central).
5. Switching never splits a round: it applies to new messages; what the core already claimed it finishes.
6. The current engine is removed only after the last company has passed and the owner says so.

Every n8n change: `validateOnly` first, explicit confirmation, re-export without secrets (skill `exportar-n8n`). The prepared n8n flow lives in `n8n/proposto/`, apart from the production mirror in `n8n/` (owner, 2026-12-11).

The test bench (`/api/playground`, `dryRun`) keeps the current engine until the new brain exists (phase 2); from then on it can run the core in `teste` mode (5.3), where every writing tool simulates [PROPOSED].

## 19. Order of work

Each phase ends with its tests, real proof on OBS and the owner's yes. Nothing starts without an explicit order.

| Phase | Delivers | Owner sees |
|---|---|---|
| H1 (done and in production, 2026-12-11) | The "13h" fix in the current engine: the orientation turn accepts a slot under the minimum notice | The team says "pode" and the AI books |
| H2 | n8n grouping keys with the company (`{client}:{phone}`); production n8n change, `validateOnly` and the owner's ok | No mix between companies |
| H3 | OBS agent text (Tony), noted on 2026-12-10: say "inteligente", never "automático"; for clinics, scheduling is the main point; send the page and then the direct signup link; do not repeat a question already answered; do not treat a person as a robot. The owner approves the text | Better sales talk |
| H5 | Business hours required to turn the AI on (`publishBlockers`, `lib/onboarding.ts`, D18). Today they are a suggestion (`hoursConfirmed: false`) and do not block. Companies already on without hours: owner decides what happens to them | Nobody runs without hours |
| H4 | Checked 2026-12-11. (a) Promise without a request: in 30 days, 14 replies of the kind "vou verificar, te retorno", all with a request already open, none without; nothing to fix. (b) What the team types on the phone pauses the AI but is saved only in n8n's own database (`n8n_chat_histories`, credential `postgresn8n`), never in `chat_messages`: the CRM conversation and the AI never see it. Fix: n8n records it in `chat_messages` as a team message (its type decided in `lib/mensagem.ts`; production n8n, owner confirms first) | The team's phone replies show in the CRM and the AI reads them |
| 0 | Baseline numbers and the first 20 test cases. The checks of 2026-12-11 are done; the audit of 2026-12-11 closed the wait, the "digitando" delay, the "take over" of the panel and `after()` (6.3, 4.2, 12.4, 4.1). Still open: a voice message recorded on an iPhone today, to try `getBase64FromMediaMessage` on a recent media (4.4; it is only the fallback path); the 300 s limit in the Vercel panel (4.1; only needed to go above 60 s). The owner approves the first 20 test cases (17.3). None blocks the approval of this spec: each outcome already has its rule | A report |
| 1 | Queue, lock, worker, outbox, sender, panel; brain with today's abilities, including the pause when a person types on the phone (12.4). From this phase on, every path that calls the model for a conversation enters as an event [PROPOSED]: the customer message and the team's answer to a request (the `/orientar` route only writes the `orientacao` event, 12.3, and the worker runs today's orientation logic). Otherwise a company in `real` would still have two turns side by side, which is gap 2 of section 3. A fixed text that calls no model (a reminder, a notice) may keep today's path until phase 2. Phase 2 brings the new behavior of these paths, not their entry through the queue. Phase 1 also brings the reconciliation (4.4) and D36 with the fixed replies of 7.3, both needed before `real` (owner, 2026-12-11). Each phase creates its own columns and event types; none are created ahead of time. `observa`, then `real` on OBS | Nothing is lost or doubled |
| 2 | Tool loop, actions with proposal, calling a person (D3 to D6, D11, D14), gate 12.5. D5 needs the team's phone replies in `chat_messages` (12.4 in the core, H4 b in the current engine) | The example of the flowchart working |
| 3 | Summary, pending, memory, old conversation search | The AI remembers |
| 3B | Evaluation bench (17.6): promptfoo calling the core, the fixed test company, code checks with latency and cost, the judge of another family calibrated on the owner's labels, regression and capability sets, the first score of the current engine and of the core (the baseline). The paid memory cases (C08, C21, P1 to P3) and the comparison with the current engine run inside it. Comes before `real` on any company | One score per version; `real` decided by number |
| 4 | New knowledge. Done means: the retrieval and answer metrics of 17.6 on the knowledge set are better than the current retrieval, measured before and after | Better answers from documents |
| 5 | Backup vendor, alerts | The AI does not stop |
| 6 | Company by company | Everyone on it |
| 7 | Remove the old engine, close the docs and ADRs | Simpler code |

ADRs to write during the work: queue in Postgres; sending moves from n8n to the app; summary, record and memory kept apart; D5 return (it changes the rule of 2026-09-19 that a paused conversation stays paused); D14 and the held slot; backup vendor. Rules to update: `agent-ai.md`, `n8n.md`, `data.md`, `testing.md`.

## 20. Questions for the owner

Answered on 2026-12-11: reminders keep going (D15); H1 now; the model later, by test (D16); notice at any hour (D17); hours required (D18); exact slot booked at once (D19); no paid plans yet (D20); late message answered (D21); far-day request notified at once (D22); a failure-born request nobody answers leaves the customer waiting (D23).


Approved on 2026-12-11: unknown send never repeated (D24), refused send retried 3 times (D25), sorry for a late reply (D26), deleting one contact owner only (D27), "no interest" ends when the customer writes again (D28), the response time target (17.5) and the starting ceiling per customer message (10.1).

Also on 2026-12-11: daily list instead of re-notice (D3), up to 3 restarts (D29), the rest of a reply in parts goes out (D30).

Offer validity 24 h kept (D31).

Answered in the third review, 2026-12-11: a team value counts until the request is closed (D32); a value the customer typed is never repeated as the price (D33); no export backup for now (D34).

Also answered on 2026-12-11: a direct request to cancel is confirmed first, and after cancelling the AI offers to rebook (D35); a media that could not be obtained is asked again (D36); two pause origins instead of three (12.4); SQL tests in CI, Docker not required (17.1).

A direct request to reschedule follows D35, and the order of precedence at the top of this file was inverted (owner, 2026-12-11). 

Asked after the audit against the code, answered by the owner on 2026-12-11:
1. **Reminder of a booked appointment and business hours. Closed.** A reminder of a booked appointment is an agenda matter, not the AI starting a conversation: it stays as today (its cron time, 12:00 UTC) and D9 does not apply to it (12.5).
2. **Wording of the two fixed replies**: "send it again" (D36) and "please write" (7.3). The implementation proposes the text; the owner approves it before `real`.

## 21. Done means

1. A message received is answered or explained in the panel. Zero without a trace.
2. No double reply and no double booking in the bumps of 17.2.
3. The AI never sends after a person took over.
4. With an open request the AI keeps answering, and goes back to the subject when the team answers.
5. "Marcado" only appears with a booked row.
6. No row of another company in the isolation test.
7. Every behavior decision of D1 to D36 has a passing test (17.4).
8. Any reply can be explained in the panel: what it read, did and why.
9. A company goes back to the previous engine by changing `clients.nucleo_modo` in the database (no button; owner, 2026-12-11).
10. Cost per conversation and response time measured against the baseline.
11. Help requests per 100 conversations, split by origin (`cliente`, `falha`), no higher than the current engine in the same period, measured only on companies that use the system as intended.
12. The bench of 17.6 exists, its judge is calibrated, and the core scores at least the current engine on it; every later change to the agent passes its regression set before going up.

## 22. Where each flowchart adjustment is

| Flowchart tab | Adjustment (review item) | Section |
|---|---|---|
| Main | Write first, limit later (2.4) | 6.2 |
| Main | "Can it send now?" (11.1, 11.2, 11.3) | 12.5 |
| Main | Other message types, quoted message (2.6) | 6.2 |
| Main | Bad audio keeps the text (2.7) | 7.3 |
| Main | No dead end for the customer (2.1, 5.1, 5.3) | 10.2 |
| Main | AI silent in two ways (5.2) | 7.1 |
| Main | "Did anything change?" with the outbox (2.1, 2.2) | 10.2 |
| Main | Restart with limit, carries what was done (1.3, 2.3) | 10.2 |
| Main | Redo with the reason (6.3) | 10.2 |
| Main | Accepted, refused, unknown (1.4, 2.5) | 10.3 |
| Main | Same ending as Actions (3.7) | 11 |
| Person | Conversation and request side by side (4.1, 4.6, 4.8) | 12.1 to 12.3 |
| Person | Daily list of open requests (4.2) | 12.2 |
| Person | How a person takes over and gives back (4.3, 4.7) | 12.4 |
| Actions | Keeps the proposal (3.1 to 3.4) | 11 |
| Actions | Record of what was done (1.2) | 5.4, 11 |
| Actions | Three outcomes (3.5, 3.6) | 11 |
| Knowledge | The brain writes the search (7.6, 7.7) | 13.2 |
| Knowledge | Minimum grade before joining (7.4) | 13.2 |
| Knowledge | Updated document (7.2) | 13.1 |
| Knowledge | Contradiction (7.5) | 13.3 |
| Context | New order (7.8, 8.3) | 8.1 |
| Context | Who wins (7.3, 8.2) | 8.3 |
| Context | What leaves first (8.1) | 8.2 |
| Context | One call after the reply (8.4) | 8.4 |
| Context | Summary filter (10.2, 10.6) | 8.4, 16 |
| Memory | "The customer said" (9.7) | 9 |
| Memory | Expires (9.3) | 9 |
| Memory | Who can delete (9.6) | 9, 16 |
| Protections | Resumes knowing what was done (1.1) | 6.5 |
| Protections | Total limit per message (13.3) | 10.1 |
| Protections | Promise only what can be checked (6.1, 6.2) | 10.2, 17.3 |
| Protections | Privacy (10.1, 10.2, 10.5) | 16 |
| Protections | When something falls (13.1, 13.2) | 15 |
| Tests | General plus company tests (12.1) | 17.3 |
| Tests | Bumps (12.2, 12.3, 12.4) | 17.2 |
| Tests | Observing touches nothing (12.7) | 18 |
| Tests | Version switch (12.8) | 18 |
| Tests | Measuring with real customers (12.6) | 17.5 |
| Spec only | Service role reads in the brain (10.4) | 14 |
| Spec only | Numbers (2.3, 3.3, 12.9, 13.3) | 10.1, 10.2, 11, 17.5 |

## 23. What this spec adds that the flowchart does not draw

Found in the second review of 2026-12-11. If the owner approves, the flowchart gets these touches:
1. Company notices also go through the outbox, with retries (12.2).
2. `observa` writes only the tables of the core; no notice, request, agenda or D5 change (18).
3. The list of sources the guardrail accepts, including what the team decided and values already confirmed (10.2).
4. Two kinds of failure and a validity for each event (6.5).
5. n8n calls our door first, with retries and a reconciliation with Evolution (4.4).
6. The check before each part of a reply, and our own echo is never "a person answered" (10.3).
7. Offered options accumulate; the natural key avoids doing the same action twice (11).
8. The team answer closes the request only after it was executed (12.3).
9. Memory and pending after every reply, as the flowchart already draws (8.4); the first draft of this spec had differed.

## 24. What the third review changed (2026-12-11)

Technical fixes; none changes an owner decision. Items 2, 4 and 5 are also behavior the flowchart does not draw (section 23).
1. A turn no longer has to fit in one function call: stages with checkpoints, sending as its own call (4.1, 6.5, 7.3, 10.3).
2. Proposals: the conversation version is kept per option; the direct booking of D19 has its own path and key; relative dates count from the message time (5.4, 5.5, 8.1, 10.1, 11).
3. Guardrail sources: a value already sent keeps its origin and falls with it; a value the customer cited is not a source (5.6, 10.2).
4. A reply typed on the phone has an owner in the core: one transaction for message, pause with its origin and D5 timer; it is part of phase 1 (5.2, 6.1, 12.4, 19).
5. Notices to the company are apart from the customer parts in the outbox (5.6, 10.3).
6. Hosting inside D20: cleanup of the `pg_cron` run history, reconciliation only in `real`, media fetched by the worker (4.1, 4.4).
7. Clean-up: section 4 in order, D1 to D31 in the tests, hours and D18, open checks named, `observa` reads the history up to the event, baseline measured at the same points, health data out of summary and pending with D1 off (4, 8.4, 12.2, 17, 18, 19, 21).
8. Five owner answers became D32 to D36; no owner question is open (section 20).
9. Open checks became rules: two pause origins (5.8, 7.2, 12.4), SQL tests in CI (17.1), and each outcome of the media test already has its path (4.4, 7.3).
10. v5, after the self-audit and the Code review: phase 1 says which paths already enter through the core (19); the first part and D30, the sender's own mark, the blocked order and D3 (10.3, 5.6, 12.3); other types do not grow `versao` (6.2); the `entrada` contract (4.4); two more read-only checks, the "digitando" delay and `after()` measured (4.2, 19); one more test case, the unknown part (17.3).

## 25. What the audit against the code changed (v6, 2026-12-11)

The Code session compared v5 with the repository, the live n8n workflow and the OBS instance (read only). Three points blocked phase 1; all three are closed here. No owner decision changed.
1. **Media (blocker).** The media comes in the webhook as base64 and n8n never used `getBase64FromMediaMessage`. The contract has two steps, `media_ref` and then `media_path`; fetching by id is only the fallback (4.4, 7.3).
2. **Link to `chat_messages` (blocker).** The table gets a column for the WhatsApp id; in `observa` the copy carries the row id; the reconciliation never goes back before the switch to `real` (4.4, 5.8, 18).
3. **Pause origin (blocker).** Check constraint, column grant for the browser, a trigger that clears the origin, and the map of writers with the "quem atende" menu of the panel (5.8, 12.4).
4. **Facts corrected.** H1 is in production; today's grouping wait (15 s, then cycles, about 47 s) is kept and the 30 s ceiling dropped; the "digitando" values; the send functions in `lib/evolution.ts` are new code; there is no n8n error workflow; the cron cleanup job already exists; CI has no Postgres yet; "pede para escrever" is new behavior; the constraints and indexes of `agendamentos` (3, 4.1, 4.2, 4.4, 5.8, 6.3, 7.3, 17.1, 19).
5. **Paths of today named.** What happens to `avisado_em` and to the 30-minute repetition in the core (12.2); the reminder stays out of the gate (12.5); the test bench (18).
6. **Test cases.** Whole conversations that sound real and hunt the gaps, approved by the owner (17.3).
7. **Two owner questions** (section 20).
8. **Owner answers to the phase-1 plan questions Q1 to Q12 (2026-12-11), all approved.** Q1: minimal refactor of `agent-turn.ts` allowed, behind a golden trace (4). Q2: `nucleo_acoes` is phase 1 (5.4). Q3: `/orientar` closes after executing, only for `real` (12.3). Q4: one `chat_messages` row per part, the 30 per hour ceiling counts replies (10.3). Q5: types generated from the CI test Postgres, open if the tool does not accept it (5). Q6: index on the WhatsApp id with `concurrently` (5.8). Q7: in `real` the core sends "Conversa marcada" and returns the AI on "Atendimento finalizado"; the "Recebi sua mensagem" fallback is removed by D21 (6.5, 12.4). Q8: reconciliation and D36 are phase 1 (19). Q9: no button to go back; going back is changing `clients.nucleo_modo` in the database (18 item 4, 21 item 9; the panel of 15.3 has no mode control). Q10: prepared n8n flow in `n8n/proposto/` (18). Q11: the two 17.2 bumps of proposal and notice wait for phase 2 (17.2). Q12: no, each phase creates its own columns and event types (19). Left open by these answers: how the hourly ceiling tells the parts of one reply apart; whether the types tool and `concurrently` work as hoped; how the core recognizes "Atendimento finalizado" and the exact "Conversa marcada" wording. The same list is in `docs/nucleo-plano-fase-1.md` section G.
9. **Owner decisions for the implementation of phase 1 (2026-12-11).** They close the open values of the phase-1 plan (section F) and the points left open by item 8. Where a line of this spec says [PROPOSED] and differs, this item wins.
   - F1: lease 90 s, renewed at every stage; up to 5 conversations of the same company at once.
   - F2: a part in `enviando` for more than 60 s becomes `desconhecida`; it is searched by the WhatsApp id and never resent.
   - F3: the worker route has `maxDuration = 300` and stops by itself at 270 s. Ceiling per stage: media 30 s, brain 60 s (including the 25 s campaign wait), send 30 s. A stage that does not fit continues on the next call and does not count as a failure.
   - F4: timeouts: model 25 s, search 5 s, tool 10 s.
   - F5: an outside failure on a customer message is retried for 30 minutes. At the 3rd failure a help request is opened (origin `falha`) and the company is told. After 30 minutes it stops trying; a person answers, through the open request.
   - F6: pg_cron every 10 s, calling only when there is work. New secret `NUCLEO_SECRET` (server only, read through `lib/env.ts`, listed in `data.md`). The value is never in chat or in a commit: the owner registers it.
   - F7: cron history kept for 24 h.
   - F8: reconciliation every 5 min, looking 15 min back, never before `nucleo_real_desde`.
   - F9: names `whatsapp_id`, `mensagem_do_time`, `nucleo_real_desde`.
   - F10: event key without a WhatsApp id: instance + number + message time + hash of the content.
   - F11: removed from what the model reads: U+200B, U+2060, U+FEFF, U+202A to U+202E, U+2066 to U+2069 and control characters except `\n` and `\t`. U+200D stays (composed emoji). Cut at 4,000 characters for the model only; the database keeps the whole text.
   - F12: `motor_versao` = `nucleo-1-<first 7 characters of the deploy commit>`.
   - F13: masking before the model: a run of 13 to 19 digits that passes Luhn becomes `**** 1234`; what follows "senha", "password" or "pin" becomes `[senha]`. CPF is not masked.
   - F14: a full copy of what the model read is kept only for an execution that failed or that the check refused, for 7 days. The others keep references only.
   - ~~F15: fixed replies for a media that could not be obtained (D36). 2nd in a row: "Ainda não consegui abrir. Pode me escrever o que precisa?"~~ Replaced on 2026-12-12 by O4 (item 11): the 1st text is unchanged, the 2nd and 3rd are new.
   - F16: a repeated message is only one with the same WhatsApp id. The same text with another id is a new message.
   - F17 and Q5: production runs Postgres 17.6, the local test server 17.12. TypeScript types are generated from the local test database when a tool without Docker can do it; otherwise the types of the new tables are written by hand, equal to the migration, and recorded as open ("regenerate with Supabase after applying").
   - Images: read as today. Vision leaves n8n and becomes a worker stage (7.3). Nothing that exists today is removed. In `observa` the core uses the text n8n already saved.
   - Q6: the index on `chat_messages.whatsapp_id` is created without `concurrently` (it cannot run inside a transaction; the table has about 2.3 thousand rows).
   - Q4: in `real` the 30 per hour ceiling counts, per conversation, the distinct executions with an accepted part in `nucleo_saida` in the last hour. The old engine does not change.
   - Q7: "Atendimento finalizado": exact equality, case included, coming from the company's phone, as n8n does today. "Conversa marcada": same text and same destination (`notify_group_jid`) as today's n8n node, never for a test phone (`lib/avisos.ts`).
   - Q3: in `real` `/orientar` answers at once "recebida, na fila". The request stays open until the worker executes and closes it; the screen updates by the realtime of the request row; on failure the request stays open with the reason.
10. **What the implementation of phase 1 decided or corrected (2026-12-12).** Technical choices, none changes D1 to D36.
   - Every database access of the core is a `nucleo_*` SQL function behind one port (`features/nucleo/server/dados.ts`); lint forbids the service client elsewhere in the core.
   - A round reads every pending event of the conversation, including the ones waiting for a retry: a new message carries the failed ones along, in one answer.
   - `/api/nucleo/rodar` answers 202 and works after the response; workers (20 lanes) and senders (10 lanes) run side by side; the worker claims only while at least 60 s are left.
   - Correction of 4.4: reconciliation recovers customer messages only. A `fromMe` found later than a recovered message saves it without opening a turn, and `fromMe` is never recorded by the reconciliation (the app also sends through the API).
   - In `observa`, reconciliation does not run and does not log (4.4 said it would log).
   - An OpenAI outage while reading a media is retried as an outside failure (F5); a media the service refuses is unreadable.
   - A media that came but could not be read keeps today's behavior in phase 1 (the model reads the bracketed notice). The fixed reply for it, and for an empty transcription, is now approved (item 11, O5) and is built in phase 2.
   - A request opened by a failure of ours (given up after the 4th attempt) is also a `falha` request.
   - Parts after a part with unknown result are discarded once the search does not find it.
   - "Conversa marcada" leaves the core as a part addressed to the company, kept as an action of the round.
   - `motor_versao` outside Vercel is `nucleo-1-local`.
11. **Owner decisions of 2026-12-12 (the 25 test cases and O1 to O14).** The 25 cases of `docs/nucleo-casos-de-teste.md` are approved as written. The full wording of each decision is in that file, section "Decisions of the owner (2026-12-12)". Where one replaces an earlier text, the earlier text is struck or changed above (F15, 7.3).
   - O1: five split messages ("mensagens picadas") get ONE reply covering all five.
   - O2: an automated sender that is not a campaign (supplier bot, another company's reminder): the AI answers normally, never marks or flags it, never repeats a price, a value or a PIX key, opens no help request; the 30 per hour cap stops a loop.
   - O3: with the health switch OFF, no text shows the health detail (memory, summary, help request, group notice, qualification, dashboard); with it ON, memory stores it as anamnesis, with no further restriction. D1 (off by default) is unchanged.
   - O4 (replaces F15 and the D36 texts): 1st media not obtained: "Não consegui abrir o que você mandou. Pode enviar de novo?". 2nd in a row: open a help request and reply "Não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?". 3rd onward, each time: "Como te disse, não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?". Image: "a imagem"; video: "o vídeo"; document: "o arquivo". Several media in one round are one failure. No "senhor/senhora".
   - O5: an empty transcription or one like "Silence." is audio not understood: "Não consegui entender o áudio. Pode me escrever o que precisa?".
   - O6: a broken notices number raises an alert in the owner's central and a banner for the company.
   - O7: a request the AI opens by its own judgment has the new origin `ia` (besides `cliente` and `falha`; 5.8 and the check constraint of `handoffs.origem` get the value in phase 2).
   - O8: part 2 waits for the lookup of part 1 (up to 5 min); if still unknown, part 2 is sent; part 1 is never repeated.
   - O9: sticker, location, contact and reaction: the model sees they arrived; they do not open a turn on their own.
   - O10 (technical): outside failures follow F5 (30 minutes, help request `falha` at the 3rd failure, then a person); a dead worker is taken again after its lease; a send refused before leaving is `recusada`, a send with unknown result is `desconhecida`, searched and never resent (F2).
   - O11: a discount request is never invented: open a help request, unless the company's prompt already handles discounts.
   - O12: resolving a request does not switch back on an AI paused by the button; a value typed by a person stays a valid source after the request closes.
   - O13 (technical): the paid cases run on the OBS tenant in test mode with write tools simulated; database lines are read from the record of the simulated actions.
   - O14 (technical): a duplicate delivery gets a 2xx and is registered; n8n's dedupe of identical texts is not kept (F16).
   - Texts of phase 1 seen and approved: group notice "A IA não respondeu esta mensagem." + contact and message + "Assuma a conversa pelo CRM."; summaries "A IA não conseguiu responder esta conversa." and "Não foi possível enviar a resposta pelo WhatsApp." + last customer message; labels [Figurinha] [Localização] [Contato] [Reação] [Mensagem não suportada]; "Orientação recebida, na fila."; "A IA não executou a orientação: " + reason. The limit of 5 conversations per company (F1) is kept. The plan block notice (D2) is still without text, open.

## 26. What the evaluation review changed (2026-12-17)

The owner reviewed how the agent is evaluated (13 videos on harness, RAG and evaluation, plus research on evals, agent frameworks and memory). Finding: the harness and the memory already follow the patterns the research points to, and the paid cases already grade by what happened (the C06 failure of 2026-12-16 was caught by them; its fix is a rule in code, not the bench). What was missing is a score that compares versions, so that what goes to production is measured, not read by eye.
1. Section 1: a judge model grading after the fact is in scope; a judge blocking a live reply stays out. Agent frameworks stay out, reviewed again.
2. Section 17.6 (new): the evaluation bench, its tool (promptfoo), the three graders, the fixed test company, the data, regression and capability sets, the metrics (including retrieval and summary probes), the gate and the production sample.
3. Section 17.3: the knowledge set carries the expected answer and is graded by 17.6.
4. Section 18: `real` needs the core to score at least the current engine on the bench.
5. Section 19: phase 3B (the bench) before `real`; phase 4 done is measured by the metrics of 17.6.
6. Section 21: item 12.
Owner to-dos it creates: label about 50 real OBS replies, write about 30 knowledge questions with expected answers, set the cap per run.

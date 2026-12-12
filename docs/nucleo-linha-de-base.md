# Agent core: baseline of the current engine (phase 0)

Measured on 2026-12-11 (queries run between about 23:00 and 23:59 UTC), read only, on production data. Target: section 17.5 of `docs/plano-core-agente-v6.md` ("Baseline is measured on the current engine BEFORE phase 1, at the same two points") plus the numbers that sections 21.10, 21.11 and 4.1 say are measured in phase 0. Phase 1 re-runs the same queries over its own period and compares.

Nothing here was changed: SQL was `SELECT` only (Supabase MCP `execute_sql`), n8n was read through the executions API only, no paid test was run.

## 0. Scope: who and when

**Companies included:** every `clients` row whose `name` does not contain "Giovanna Karolynna" (excluded by the owner on 2026-12-10). After the exclusion, **only OBS has real (non dryRun) traffic**: the other tenants have dryRun turns only (bench) or nothing. So every number below is OBS.

**Period:** `2026-11-04 00:00 UTC` (first real OBS message kept in the database) to `2026-12-12 00:00 UTC`. The H1 fix went to production on 2026-12-11 20:39 UTC; the last OBS turn of the period is at 20:35:38 UTC, so the whole period is the engine before H1.

**Conversations excluded:** DDD 00 (`telefoneImpossivel`, digits starting with `5500`, `lib/avisos.ts`) and the notices number (`ehNumeroDeAvisos`, same file: digits of `clients.notify_group_jid` when it ends in `@s.whatsapp.net`, compared by `chaveTelefone`, the ninth digit rule). In this period both filters remove **zero** rows.

**What remains:** 43 conversations (distinct `(client_id, phone)`), 86 real AI turns (`agent_turns.dry_run = false`), 112 customer messages (111 text, 1 audio, 0 image), 84 AI reply rows. Every contact talked on one day only, so "conversation" by contact and by contact-day give the same 43.

**Read this before using any number:** all 43 conversations are replies to the owner's own prospecting campaigns (every phone matches a `prospeccao_leads` row with `prospeccao_campanha_leads.enviado_em` set). 12 of the 86 turns were against an auto-responder (`agent_turns.robo`: 10 `pediu_pessoa`, 2 `silencio`). This is outbound prospecting talk, not a business answering its own customers, and 43 conversations is a small sample. The numbers are a valid baseline for "the same engine on the same tenant", not a picture of a clinic or a shop. When a second company uses the system as intended, re-run these queries for it.

Base filter used by every query (paste as the first CTE):

```sql
-- base: companies in scope and their notices number key
with tenants as (
  select c.id as client_id,
         case when c.notify_group_jid like '%@s.whatsapp.net'
              then regexp_replace(split_part(c.notify_group_jid, '@', 1), '\D', '', 'g') end as aviso
  from public.clients c
  where c.name not ilike '%Giovanna Karolynna%'
),
-- chaveTelefone (lib/avisos.ts) in SQL: drop the ninth digit of a 13-digit 55 number
tenants_k as (
  select client_id,
         case when length(aviso) = 13 and aviso like '55%' and substr(aviso, 5, 1) = '9'
              then substr(aviso, 1, 4) || substr(aviso, 6) else aviso end as aviso_k
  from tenants
),
real_turns as (
  select t.*
  from public.agent_turns t
  join tenants_k k using (client_id)
  where not t.dry_run
    and t.created_at >= '2026-11-04' and t.created_at < '2026-12-12'
    and regexp_replace(t.phone, '\D', '', 'g') !~ '^5500'
    and (case when length(regexp_replace(t.phone, '\D', '', 'g')) = 13
                   and regexp_replace(t.phone, '\D', '', 'g') like '55%'
                   and substr(regexp_replace(t.phone, '\D', '', 'g'), 5, 1) = '9'
              then substr(regexp_replace(t.phone, '\D', '', 'g'), 1, 4) || substr(regexp_replace(t.phone, '\D', '', 'g'), 6)
              else regexp_replace(t.phone, '\D', '', 'g') end) is distinct from k.aviso_k
)
```

For reference only (not part of any number): the excluded company had 162 real turns in the same span.

## 1. Response time

### 1.1 What the stored timestamps really mark

Flow today (repo export `n8n/obs-atendimento.json`, live workflow `OBS Atendimento`, 77 nodes, last updated 2026-12-01): Evolution webhook -> `Salva recebida` -> `Espera 15s` -> loop `Ainda chegando?` / `Espera 4s` -> `Get lista` -> `Combina mensagens` -> `Atendente` (HTTP `POST /api/agent`) -> `Salva chat_messages` -> `Loop envio` -> `Evolution send` (option `delay: 2500`, the "digitando") -> `1s` -> next part.

| Timestamp | What it really marks | Where |
|---|---|---|
| `chat_messages.created_at` of a customer row | The WhatsApp `messageTimestamp` of the message (when the customer's phone sent it, whole seconds), not when it was saved. For audio and image it is still the send time, so the transcription is invisible here | n8n `Dados.recebidoEm` |
| `agent_turns.created_at - latency_ms` | `t0` of `processTurn` (`lib/agent-turn.ts`, `const t0 = Date.now()`), the start of the brain. It is the end of the grouping wait plus `Get lista`, `Combina`, the HTTP trip to Vercel and the route's own start (0.2 to 1.0 s in the n8n sample below) | `agent_turns` |
| `agent_turns.latency_ms` | `t0` until the diagnostics are built (model, RAG, guardrail, agenda). The usage sum and the row insert come after it | `lib/agent-turn.ts` |
| `agent_turns.created_at` | Row insert, the last step before `/api/agent` answers | default `now()` |
| `chat_messages.created_at` of the AI reply row | n8n `$now` in `Salva chat_messages`, right after `/api/agent` answered and BEFORE any part is sent. It is not the send time | n8n |
| First part accepted by WhatsApp | **Not stored in the database.** Only in n8n execution data: the end of the first `Evolution send` run (its output carries `data.messageTimestamp`). n8n keeps executions about 14 days (oldest retained on 2026-12-11: execution 8499, 2026-11-28) | n8n |

So the two points of 17.5 map like this today:
- **Point A, end of the grouping wait:** best stored approximation is `t0` (`agent_turns.created_at - latency_ms`). It is late by the n8n-to-Vercel overhead (0.2 to 1.0 s, sample below). Exact value: start of `Get lista` in the n8n execution.
- **Point B, first part accepted by WhatsApp ("digitando" included):** not in the database. Exact value: end of the first `Evolution send` run in the n8n execution. Database proxy: AI reply row `created_at` plus the send step measured in n8n.

### 1.2 Database part: point A to the AI reply row (all 86 turns)

| Measure (seconds) | n | p50 | p95 | max |
|---|---|---|---|---|
| Brain only, `latency_ms` | 86 | 3.71 | 7.79 | 12.22 |
| `t0` to AI reply row saved | 86 | 3.79 | 8.93 | 12.38 |
| AI reply row minus `agent_turns.created_at` | 86 | 0.04 | 0.73 | |

### 1.3 n8n part: the sample with exact node times

Ten OBS executions of 2026-12-11, matched one to one with OBS `agent_turns` rows by time (executions 11470, 11502, 11507, 11508, 11515, 11516, 11518, 11519, 11541, 11545; read with `n8n_executions action=get mode=filtered nodeNames=[Atendente, Salva chat_messages, Evolution send] itemsLimit=0`). `executionTime` of `Evolution send` is the total over the parts; with 2 parts it was 6.49 to 6.57 s, so the first part is taken as half (each part has the same 2.5 s delay; this split is an assumption).

| Step (seconds) | min | median | max |
|---|---|---|---|
| `Atendente` (HTTP call, includes `latency_ms`) | 2.56 | 4.59 | 5.51 |
| `Atendente` minus `latency_ms` (n8n to Vercel overhead) | 0.19 | 0.90 | 0.98 |
| `Salva chat_messages` | 0.07 | 0.08 | 0.11 |
| First `Evolution send` (2.5 s "digitando" + send) | 2.94 | 3.27 | 3.75 |
| **Point A to point B** (`Atendente` + `Salva` + first send) | **5.89** | **8.0** | **8.86** |

### 1.4 Result against the target of 17.5 (95% within 30 s)

- **Measured exactly (n8n, 10 turns):** point A to point B between 5.9 and 8.9 s; 10 of 10 within 30 s.
- **Estimated for all 86 turns:** `t0` to reply row (p95 8.93 s, max 12.38 s) plus the worst overhead and the worst send seen in the sample (0.98 + 3.75 s) gives about 13.7 s at p95 and 17.1 s at most. **86 of 86 (100%) within 30 s.** The 30 s target is already met by the current engine; the brain (`latency_ms`) is the only part that varies.
- **For context, not the 17.5 point:** from the customer's LAST message (WhatsApp time) to the AI reply row: p50 24.6 s, p95 34.0 s, max 36.1 s; 70 of 86 within 30 s before the send step, 51 of 86 (59%) within 30 s once the worst sampled send (3.75 s) is added. The grouping wait dominates what the customer feels.

### 1.5 The grouping wait as it ran

From the FIRST customer message of the group to `t0`: p50 20.8 s, p95 28.5 s, max 32.1 s (n = 83 turns; 3 turns had no new customer message since the previous turn of the same contact and are left out). From the LAST message to `t0`: p50 20.3 s, p95 26.4 s. 19 of 86 turns grouped more than one message, at most 4. The 15 s first wait is confirmed in n8n (`Espera 15s` executionTime 15 003 ms, execution 11545).

### 1.6 Transcription time (audio, image)

**Not measurable today.** In the period OBS received 1 audio (2026-11-14) and 0 images. Transcription (`Whisper`) and image reading (`Vision`) run in n8n before `Salva recebida`, and the customer row keeps the WhatsApp send time, so the database never sees their duration. The only source is the `Whisper` / `Vision` node `executionTime` in n8n, and the one audio is older than the n8n retention (about 14 days). What is missing: a stored transcription duration, or n8n executions kept for the period. Phase 0 can only say: before phase 1, read `Whisper` / `Vision` `executionTime` from n8n for any audio or image that arrives, while it is still retained.

### 1.7 SQL

```sql
-- 1.2 and 1.4 and 1.5 (paste after the base CTE)
, turns as (
  select t.id, t.client_id, t.phone, t.latency_ms,
         t.created_at as fim,
         t.created_at - make_interval(secs => t.latency_ms / 1000.0) as inicio,
         lag(t.created_at) over (partition by t.client_id, t.phone order by t.created_at) as fim_anterior
  from real_turns t
),
j as (
  select tu.*,
    (select min(m.created_at) from public.chat_messages m
      where m.client_id = tu.client_id and m.phone = tu.phone and coalesce(m.user_message, '') <> ''
        and m.created_at <= tu.inicio
        and m.created_at > coalesce(tu.fim_anterior, tu.inicio - interval '10 minutes')) as primeira,
    (select max(m.created_at) from public.chat_messages m
      where m.client_id = tu.client_id and m.phone = tu.phone and coalesce(m.user_message, '') <> ''
        and m.created_at <= tu.inicio
        and m.created_at > coalesce(tu.fim_anterior, tu.inicio - interval '10 minutes')) as ultima,
    (select count(*) from public.chat_messages m
      where m.client_id = tu.client_id and m.phone = tu.phone and coalesce(m.user_message, '') <> ''
        and m.created_at <= tu.inicio
        and m.created_at > coalesce(tu.fim_anterior, tu.inicio - interval '10 minutes')) as n_msgs,
    (select min(m.created_at) from public.chat_messages m
      where m.client_id = tu.client_id and m.phone = tu.phone
        and m.bot_message is not null and m.message_type = 'text'
        and m.created_at >= tu.fim - interval '1 second' and m.created_at < tu.fim + interval '2 minutes') as linha_bot
  from turns tu
),
s as (
  select *,
    extract(epoch from linha_bot - inicio) as a_bot,
    extract(epoch from inicio - primeira) as esp_prim,
    extract(epoch from inicio - ultima) as esp_ult,
    extract(epoch from linha_bot - ultima) as cli_bot
  from j
)
select count(*) as n,
  percentile_cont(0.5)  within group (order by latency_ms) as p50_brain_ms,
  percentile_cont(0.95) within group (order by latency_ms) as p95_brain_ms,
  max(latency_ms) as max_brain_ms,
  percentile_cont(0.5)  within group (order by a_bot) as p50_t0_to_reply_row_s,
  percentile_cont(0.95) within group (order by a_bot) as p95_t0_to_reply_row_s,
  max(a_bot) as max_t0_to_reply_row_s,
  percentile_cont(0.5)  within group (order by esp_prim) as p50_wait_from_first_s,
  percentile_cont(0.95) within group (order by esp_prim) as p95_wait_from_first_s,
  max(esp_prim) as max_wait_from_first_s,
  percentile_cont(0.5)  within group (order by esp_ult) as p50_wait_from_last_s,
  percentile_cont(0.95) within group (order by esp_ult) as p95_wait_from_last_s,
  percentile_cont(0.5)  within group (order by cli_bot) as p50_last_msg_to_reply_row_s,
  percentile_cont(0.95) within group (order by cli_bot) as p95_last_msg_to_reply_row_s,
  max(cli_bot) as max_last_msg_to_reply_row_s,
  count(*) filter (where n_msgs > 1) as grouped_more_than_one,
  max(n_msgs) as max_msgs_in_group,
  count(*) filter (where a_bot + 3.75 <= 30) as within_30s_a_to_b_estimate,
  count(*) filter (where cli_bot + 3.75 <= 30) as within_30s_from_last_msg_estimate
from s;
```

The `+ 3.75` is the largest first-send time of the n8n sample (1.3), not a constant of the system. Phase 1 stores point B itself, so it needs no such constant.

n8n read for 1.3: `n8n_executions action=list workflowId=sWzQUqqrTLcf6F45` gives executions with `startedAt`/`stoppedAt`; an OBS turn is the execution whose `stoppedAt` falls a few seconds after an OBS `agent_turns.created_at`. Then `action=get mode=filtered nodeNames=["Atendente","Salva chat_messages","Evolution send"] itemsLimit=0` gives each node's `executionTime`.

## 2. Cost per conversation (owner)

Prices are not typed here: the cost is `custoEstimadoUsd` of `lib/custo-ia.ts` (table `PRECOS_POR_MODELO`, source `FONTE_DOS_PRECOS`, official price page read on 2026-10-13), run on the token sums below. Every turn of the period used `gpt-5.4-mini`, which is in the table, so no turn has a `null` cost.

| Measure | Value |
|---|---|
| Conversations / turns | 43 / 86 (2.0 turns per conversation) |
| Tokens in the period (input incl. cache / of which cache / output) | 715 160 / 150 016 / 9 065 |
| Input tokens per turn | p50 8 568, max 9 175 |
| Total estimated cost | US$ 0.476 |
| **Per conversation** | **mean US$ 0.0111, p50 US$ 0.0063, p95 US$ 0.0291, max US$ 0.0448** |
| Per turn | mean US$ 0.0055, max about US$ 0.0070 |

What this cost does not include (no stored usage today): the RAG embedding call (`lib/rag.ts`), Whisper and Vision (run in n8n), and anything outside the brain. `consumo_ia_mensal` is not used here because it also sums the bench (`dryRun`) tokens; for OBS 911 of 997 turns of all time are bench.

```sql
-- 2: per conversation token sums (paste after the base CTE); feed the rows to custoEstimadoUsd
select count(*) as turns,
       sum(input_tokens) as entrada,
       sum(coalesce(cached_input_tokens, 0)) as cache,
       sum(output_tokens) as saida,
       max(model) as model
from real_turns
group by client_id, phone;
```

How the cost was computed (script kept outside the repo): each row becomes `custoEstimadoUsd({ entrada, cache, saida }, model)` imported from `lib/custo-ia.ts`, run with `node_modules/.bin/jiti`; then mean, p50 and p95 over the conversations.

## 3. Company side

| Measure | Value | Signal used |
|---|---|---|
| Booked by the AI | **0** | `agendamentos` has 0 rows in the whole database (any origin, any status), although OBS has the agenda on (`agenda_config.ativa = true`) with 1 service in `agenda_servicos` |
| Became a customer | **not measurable today** | The only stored signal is the funnel stage `fechado` (OBS: 0 conversations). It is set by hand, it is not canonical (the AI never moves to it) and no conversation is linked to a signup (`clients`). What is missing: a link from a conversation to a sale or a signup |
| Solved without a person | **not measurable today**; proxy: 42 of 43 conversations had no person involved | Nothing stores "solved" (`conversations.status` is `open` on all 43). Proxy = no help request (`handoffs`), no team row in `chat_messages` (`message_type` `manual`: 0), `dados_cliente.atendimento_ia` not `pause` (42 `ativa`, 1 `reativada`). Blind spot: what the team types on the phone is not in `chat_messages` (H4 b), so a phone reply is invisible to this proxy |

```sql
-- 3 (paste after the base CTE)
select
  (select count(*) from public.agendamentos a join tenants using (client_id)
    where a.created_at >= '2026-11-04' and a.created_at < '2026-12-12') as booked_any_origin,
  (select count(*) from public.conversations cv join tenants using (client_id)
    where cv.stage = 'fechado') as stage_fechado,
  (select count(*) from (select distinct client_id, phone from real_turns) c
    where not exists (select 1 from public.handoffs h where h.client_id = c.client_id and h.phone = c.phone
                        and h.opened_at >= '2026-11-04' and h.opened_at < '2026-12-12')
      and not exists (select 1 from public.chat_messages m where m.client_id = c.client_id and m.phone = c.phone
                        and m.message_type = 'manual'
                        and m.created_at >= '2026-11-04' and m.created_at < '2026-12-12')
      and not exists (select 1 from public.dados_cliente d where d.client_id = c.client_id and d.telefone = c.phone
                        and d.atendimento_ia = 'pause')) as no_person_proxy,
  (select count(*) from (select distinct client_id, phone from real_turns) c) as conversations;
```

## 4. Customer side

| Measure | Value |
|---|---|
| Right | **not measurable today.** No stored judgement of a reply. The three buttons of 15.3 do not exist; `feedback` has 0 rows |
| Did not invent | **not measurable today.** Same reason. `agent_turns.guardrail_blocked` (0 turns in the period) only says the code check did not fire; it is not a measure of invention |
| Did not delay | The only stored signal is the response time of section 1 (customer's last message to the reply row: p50 24.6 s, p95 34.0 s). No signal from the customer side (complaint, "?" follow-up) is stored |

What is missing: a per-reply judgement (the three buttons of 15.3, or a judge run over real replies).

## 5. Help requests per 100 conversations, by origin (21.11)

| Measure | Value |
|---|---|
| Help requests (`handoffs`) opened in the period | 1 (closed in 2.9 minutes) |
| Conversations | 43 |
| **Per 100 conversations** | **2.3** |
| Split by origin `cliente` / `falha` | **not stored today.** `handoffs` has no origin column. `handoffs.motivo` is a reason (`pessoa`, `preco`, `falta_info`, `fechar`, `reclamacao`, `urgencia`, `fora_escopo`, `manipulacao`, `seguranca`, or null), not an origin. The one request has `motivo = 'pessoa'` |

Proxy (and only a proxy): the turn that opened a request says why. `action = 'pausar'` = the model decided (counts as `cliente`): 1 turn. `guardrail_blocked = true` = the code held the reply (a `falha`-like origin): 0 turns. Other failure signals in the period, all zero for OBS: turns with `falhas` not null 0, n8n fallback text "Recebi sua mensagem, já te respondo por aqui." (written by `Salva user (IA falhou)` when `/api/agent` errors) 0. So the proxy split is **`cliente` 2.3 per 100, `falha` 0 per 100**, on 43 conversations.

A failure that opens no request at all, so it is in neither count: see "Lost messages" below.

```sql
-- 5 (paste after the base CTE)
select
  (select count(*) from public.handoffs h join tenants using (client_id)
    where h.opened_at >= '2026-11-04' and h.opened_at < '2026-12-12'
      and regexp_replace(h.phone, '\D', '', 'g') !~ '^5500') as requests,
  (select count(*) from (select distinct client_id, phone from real_turns) c) as conversations,
  (select count(*) from real_turns where action = 'pausar') as proxy_cliente_turns,
  (select count(*) from real_turns where guardrail_blocked) as proxy_falha_turns,
  (select count(*) from real_turns where falhas is not null) as turns_with_falhas,
  (select count(*) from public.chat_messages m join tenants using (client_id)
    where m.bot_message = 'Recebi sua mensagem, já te respondo por aqui.'
      and m.created_at >= '2026-11-04' and m.created_at < '2026-12-12') as n8n_fallback_rows;
```

## 6. `cron.job_run_details` (4.1)

| Measure | Value |
|---|---|
| Size (table + indexes) | 3 256 kB (heap 3 056 kB) |
| Rows | 2 235, from 2026-12-04 06:15 UTC to 2026-12-11 23:45 UTC |
| Rows in the last 24 h | 289 (almost all `prospeccao_tick_5m`, every 5 minutes) |
| Bytes per row, measured | about 1.5 kB |
| Runs not `succeeded` | 0 |
| Database size | 34 MB |
| `net._http_response` | 72 rows, 3 920 kB (space of deleted rows not given back) |
| Jobs | `limpar_historico_do_cron`, schedule `15 6 * * *`, active, `delete from cron.job_run_details where end_time < now() - interval '7 days'`; `prospeccao_tick_5m`, `*/5 * * * *`, active |
| `cron.timezone` | `GMT`, so the cleanup runs at 06:15 UTC = 03:15 in Sao Paulo |

Arithmetic from the measured bytes per row, not a measurement: a safety net every 5 s writes 17 280 rows a day, about 25 MB a day; kept 7 days that is about 175 MB of the 500 MB, kept 24 hours about 25 MB. This supports the [PROPOSED] 24 hours of 4.1.

```sql
select pg_size_pretty(pg_total_relation_size('cron.job_run_details')) as total_size,
       pg_total_relation_size('cron.job_run_details') as bytes,
       (select count(*) from cron.job_run_details) as rows,
       (select min(start_time) from cron.job_run_details) as oldest,
       (select max(start_time) from cron.job_run_details) as newest,
       (select count(*) from cron.job_run_details where start_time >= now() - interval '24 hours') as rows_24h,
       (select count(*) from cron.job_run_details where status <> 'succeeded') as not_ok,
       pg_size_pretty(pg_database_size(current_database())) as db_size,
       current_setting('cron.timezone', true) as cron_tz,
       (select json_agg(json_build_object('jobname', jobname, 'schedule', schedule, 'active', active, 'command', command))
          from cron.job) as jobs;
```

## 7. Lost messages (found while measuring)

n8n kept 22 executions of `OBS Atendimento` with status `error` since about 2026-11-28 (all companies). Four were opened (11544, 9532, 9087, 8952) and all four are the same failure: two messages of a NEW contact arrive at the same moment, both executions see "lead does not exist", both run `Cria Lead`, and the second fails on `dados_cliente_client_telefone_key` (409) before `Push msg (Redis)` and `Salva recebida`. That message is never grouped, never saved and never answered: gap 1 and gap 11 of section 3, with a real case. One of the four is OBS (execution 11544, 2026-12-11 20:35 UTC, 5 ms before the successful 11545 of the same contact); the other three are the excluded company. The other 18 errors were not opened; their bursts (several executions in the same second) look the same. This is the "zero without a trace" of 21.1 failing today, and it makes no help request.

## 8. Still open in phase 0 (needs the owner)

Row "0" of section 19 leaves two checks that only the owner can do. Not done here:
1. **iPhone voice message:** record a voice message on an iPhone today and send it to the OBS number, so `getBase64FromMediaMessage` can be tried on a recent media (4.4; fallback path only).
2. **300 s limit in the Vercel panel:** confirm in the Vercel dashboard what `maxDuration` the plan allows (4.1; needed only to go above the 60 s declared today).

## 9. How phase 1 compares

Re-run sections 1 to 6 with the period changed and the same base CTE. In phase 1, point A and point B are stored by the core itself (end of the grouping wait, first part accepted), so section 1 becomes one exact query instead of the database estimate plus the n8n sample. Compare on the same tenant, and keep in mind that this baseline is 43 prospecting conversations of one company.

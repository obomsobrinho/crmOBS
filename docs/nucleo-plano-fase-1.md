# Agent core: phase 1 plan (draft, 2026-12-11)

Made read only against the code on 2026-12-11 for row "1" of section 19 of `docs/plano-core-agente-v6.md`. The spec wins over this file. Nothing here is decided: section G lists what the owner answers before phase 1 starts. Line numbers are of 2026-12-11; check them again before editing.

## A. Map of today's code

### A.1 `processTurn` (`lib/agent-turn.ts:293`)
- Exports only `TurnError` (:146), `ProcessTurnParams` (:155), `processTurn` (:293). Private helpers: `logTurn` :1616, `registrarTurno` :1673, `silentTurn` :1766, `sanitizeHistory` :1835, `buildHistory` :1847, `pedidosResolvidos` :1881, `advanceStage` :1925, `aplicarAgenda` :1983, `agendarAviso` :1540, `avisarLeadDaCampanha` :1501, `avisarAgenda` :2210, `lerMidias` :1375, `midiaParaEnviar` :1422.
- Returns `{output, diagnostics, midia}`; not `usage` nor `model` (they go only to `agent_turns`).
- No timeout in `lib/agent.ts` or `lib/rag.ts` (gap 10).
- `MAX_TURN_CHARS = 2000` (:141).

Stages in order:
1. Reads `clients` and the month's consumption (:329); campaign origin in parallel (:322).
2. Silent gates, each logs `agent_turns` and returns: deactivated (:362), notices number, real only (:384), billing blocked (:413), robot mid campaign sequence with a wait up to 25 s (:440-461), agent off, real only (:483), robot already answered (:504), monthly cap, may schedule the usage notice (:528-562).
3. Reads agent media (:567), agenda (`agendaDoTurno` :599), persona (:620).
4. Real turns only (:678-724): `chat_messages` (24 rows), `conversations` (pending_instruction, handoff_at), closed and open `handoffs`, origin, `agent_turns.robo`, hourly reply count.
5. Robot already asked for a person (:774).
6. Hourly ceiling (:795): inserts `handoffs` (:804), `conversations.handoff_at` (:811), `agendarAviso` (:816).
7. RAG (:856-889): `match_knowledge_chunks` or `match_knowledge_chunks_do_agente`.
8. Model `runAgent` (:903), guardrail (:928).
9. Robot branch (:939), fixed campaign phrase (:965), campaign lead notice by `after()` (:989).
10. Agenda (:1042-1089, `aplicarAgenda` :1983): `agendamentos.confirmado_em` (:2093), `cancelarAgendamento` (:2110) + notice (:2120), `marcarAgendamento`/`remarcarAgendamento` (:2141-2164), `decidirAgenda(... liberadoPeloTime: retomada)` (:2034, H1). dryRun writes nothing here.
11. Clears `pending_instruction` (:1095).
12. Help request: `entraNaFila` (:1140), `conversation_qualifications` insert (:1194), `handoffs` update (:1201), `advanceStage` -> `conversations.stage` (:1955), `handoffs` insert (:1225), `agendarAviso` by `after()` then `handoffs.avisado_em` (:1594), `conversations.handoff_at` (:1252).
13. 30-minute re-notice (`avisoDoPedidoAberto`, :1267).
14. AI media: `escolherMidia`, signed URL (:1298).
15. `logTurn` (:1334): `somar_consumo_ia` (:1655, also in dryRun: comment at :1651 "O dryRun soma"), `agent_turns` insert (:1696), `agendarAvisoDeConsumo` (:1349).

Writes: `agent_turns`, `consumo_ia_mensal` (RPC), `handoffs`, `conversations` (handoff_at, stage, pending_instruction), `conversation_qualifications`, `agendamentos`. Notices go directly by `enviarAvisoAoTime` inside `after()`. It does not read `atendimento_ia` (n8n `IA pausada?` decides before) and does not send or record the reply (n8n does).

### A.2 `/orientar` today (`app/api/conversations/orientar/route.ts`, no `maxDuration`)
1. Refuses at monthly cap (:48).
2. `fecharPedido` closes the request FIRST (:58-60).
3. `conversations.assigned_user_id` and `pending_instruction` null, `dados_cliente.atendimento_ia = 'ativa'` (:76-92).
4. `responderAgora` (:116) runs `processTurn({retomada:{instruction}})` (:131), then POSTs to n8n `CRM Envio IA` (:151).
5. On failure the instruction goes back to `pending_instruction` (:97).

### A.3 Sending
- `lib/evolution.ts`: `sendText` (:197) boolean; `postarTexto` (:207) 15 s timeout; `enviarTexto` (:222) `{ok, erro}`, no WhatsApp id, no refused/unknown split; `enviarArquivo` (:254) boolean; `findMessages` removed on purpose (comment :82); webhook subscribes `EVENTS` (:22).
- `aviso-envio.ts`: `enviarAvisoAoTime`, 3 attempts.
- n8n `crm-envio-ia.json`: `Webhook IA` -> `Split messages` -> `Telefone real?` -> `Evolution send` (delay 0, no onError) -> `Salva IA (chat_messages)` (`bot_message = messages.join(' | ')`, `message_type text`).
- n8n `obs-atendimento.json`: `Evolution send` delay 2500 and 1 s between parts; on `agendar` `Notifica grupo` sends "Conversa marcada" (domain hardcoded); `Combina mensagens` dedupes with a `Set` and joins with `' \n '`; on brain failure `Fallback ao cliente` ("Recebi sua mensagem, já te respondo por aqui.") and `Avisa falha no grupo`; `Finalizado?` reactivates with `Reativar IA` on the text "Atendimento finalizado"; `Atendente` has the production URL hardcoded.

### A.4 Migrations and types
- Name `<14-digit UTC>_<snake>.sql`; header `--` saying why, no dash.
- New tables follow `20261127035052_agentes.sql`: RLS on, read policy with `(select auth.uid())`, `revoke all from anon, public`, `grant all to service_role`. Functions: revoke execute from anon, authenticated, public; grant to service_role (`20261201133645_falhas_do_dia.sql`).
- Cron with Vault: `20261030043000_prospeccao_cron_job.sql` (secrets `prospeccao_cron_url`, `prospeccao_cron_bearer`, `net.http_get`); "only when there is work" via `cron.alter_job` in `20261116141041_...`.
- `limpar_historico_do_cron` (`20261116141030`): `'15 6 * * *'`, keeps 7 days.
- Types: `lib/database.types.ts` only by the Supabase MCP `generate_typescript_types`, against the APPLIED database (`supabase/README.md`).
- `trg_sync_conversation` on `chat_messages` insert creates/updates `conversations` (`20260731174120`).

### A.5 CI and checks
- `.github/workflows/checagens.yml`: typecheck, eslint, `test:unit`, `checar`, build, `sem-login`; no `services:`.
- Vitest 4.1.12 (`vitest.config.ts`: `lib/**/*.test.ts`, `features/**/*.test.ts`, node). `pg ^8.23.1` already a dependency.
- `scripts/checagens.mjs`: `ISENTAS` :163-180, `TEM_ESQUEMA` :182.
- `eslint.config.mjs`: `no-restricted-imports` for `features/**/components|hooks` (:214) and `components/**` (:242); flat config, last matching block wins, so a `features/nucleo/**` block repeats the components/hooks pattern. `ARQUIVOS_DO_TURNO` (:145). `process.env` error outside `lib/env.ts` (:262).
- `lib/env.ts`: `VariavelDoServidor` (:15-34); a new variable also goes in `lib/env-conferir.ts`.
- Regression harness: `scripts/conferir-falhas.mjs` runs `processTurn` with jiti aliases (fake svc, Evolution, `next/server`).

### A.6 Central and purge
- Tabs `ABAS_DO_CLIENTE` (`lib/admin-cliente.ts:944`), `DetalheCliente.tsx:235-280`, URL state `features/central/components/na-url.ts`. Guards `rotaDoAdmin` (`lib/admin.ts:110`), `adminDaPagina` (:142); guard list checked by `e2e/central-clientes-lib.design.spec.ts:687+`; previews in `app/design/clientes/detalhe`. Model route: `app/api/admin/empresas/[id]/pedidos/route.ts` (keyset 10, `lerConsulta`).
- `TABELAS_DO_CLIENTE` (`lib/admin-purga.ts:22-55`, children first), `TABELAS_MANTIDAS` (:64), `LEITURA_DA_EXPORTACAO`. SQL `admin_tabelas_fora_da_purga` aborts the purge for a `client_id` table in neither list. `e2e/central-clientes-conta.design.spec.ts` compares the lists with `database.types.ts`.

## B. Phase 1 or later

| Item | Phase | Basis |
|---|---|---|
| `nucleo_conversas` (versao, trava_token, trava_ate, pronta_em, rodada_id, reinicios) | 1 | 19 row 1; 6.3, 6.4, 10.2 (D29) |
| `nucleo_conversas.parou_de_puxar_em` (D10), `volta_da_ia_em` (D5) | 2 | 19 row 2. Q12 |
| `nucleo_eventos` types `mensagem`, `orientacao`, `mensagem_do_time` | 1 | 19 row 1; 12.3; 12.4 |
| Types `lembrete`, `retomada`, `volta_da_ia`, `pedido_venceu` | 2 | 19 row 1 "fixed text ... may keep today's path"; D5, D11 phase 2. Q12 |
| `nucleo_execucoes`, `nucleo_passos` | 1 | "panel" |
| `nucleo_saida` without `valores` content | 1 | "outbox, sender" |
| `nucleo_saida.valores` | 2 | new guardrail sources (10.2) |
| `nucleo_acoes` | 1 | checkpoint against double booking (4.1, 6.5, bump "worker killed"); owner, 2026-12-11 (Q2): yes, phase 1 |
| `nucleo_propostas`, bump "offered and booked in the same round" | 2 | 19 row 2. Q11 |
| `nucleo_resumos`, `nucleo_pendencias`, `nucleo_memorias`, `guarda_dado_de_saude`, `buscar_conversa_antiga`, delete one contact (D27) | 3 | 19 row 3; 16 |
| `knowledge_chunks.contexto`, full text | 4 | 19 row 4 |
| `agendamentos.segurado`, `segurado_ate`, `handoffs.horario_segurado_id` | 2 | D11 |
| `handoffs.origem` | 2 | 12.2 |
| `handoffs.executando_em` | 1 | 12.3 |
| `dados_cliente.ia_pausa_origem` + check + trigger + grant | 1 | 12.4. Do app writers write the origin in phase 1? (only matters for D5) |
| `clients.nucleo_modo` + moment turned to `real` | 1 | 18, 4.4 |
| `chat_messages.whatsapp_id` | 1 | 5.8, 10.3 |
| Daily list, notice through outbox, no 30-min repeat | 2 | 12.2 is row 2; 19 lets notices keep today's path. Q11 |
| Reconciliation every 5 min | 1 | `real` on OBS and gap 11 need it; owner, 2026-12-11 (Q8): yes |
| Media in the worker (7.3), D36 and "please write" | 1 for `real` | 4.4, 12.4; texts approved before `real`; owner, 2026-12-11 (Q8): D36 is phase 1 |
| Limits 6 calls / 45 s / US$ 0.03 | 2 | tool loop; 10.1 "used only in observa" |
| Backup vendor, breaker, `fornecedor.ts`, alerts 15.2 | 5 | 19 row 5 |
| Tenant wall + lint (14) | 1 | |
| pg_cron net, cleanup to 24 h | 1 | 4.1 |
| One button back to the old engine (18.4) | none | owner, 2026-12-11 (Q9): no button; going back is changing `nucleo_modo` in the database. Spec 18.4 and 21.9 corrected |
| ADRs queue in Postgres; sending moves to the app | 1 | 19 |

## C. How the phase-1 brain reuses today's logic

**`real` with zero edits works, with limits.** The worker calls `processTurn({clientId, phone, message, apiKey})` as `/api/agent` does. `message` = unique texts of the batch joined with `' \n '` like `Combina mensagens` (`semLoteAtual`, `lib/mensagem.ts:139`, cuts the batch with `mensagem.includes(texto)`, so the format must match). The worker turns `output.messages` into outbox parts (+ media part) and on `agendar` adds the "Conversa marcada" notice n8n sends today. Limits: a restart or lease takeover re-runs every side effect (duplicate handoffs, qualifications, notices; a booking conflict answers "Esse horário acabou de ser preenchido" (:2191) for the slot the same customer just took); writes carry no lease token (6.4); no tokens/cost for `nucleo_execucoes`; no model timeout.

**`observa` with zero edits is not possible as specified.** The only read-only path is `dryRun`, which adds to the company's monthly cap (:1648-1668) and writes `agent_turns` with `dry_run=true`, against 18; it also skips gates real turns run (notices number, agent switch, hourly ceiling) and takes history, instruction and open requests from parameters.

**Minimal refactor proposed (same behavior when the new parameter is absent), needs the owner's yes (Q1):**
1. Move `buildHistory`, `sanitizeHistory`, `pedidosResolvidos` unchanged to an exported pure module (e.g. `lib/historico-do-turno.ts`).
2. Return `uso: {model, usage}` beside `output` (additive; n8n reads only `output`).
3. Optional `efeitos?: EfeitosDoTurno` port, today's implementations as default: `logTurn` + month sum; writes on `handoffs`, `conversations`, `conversation_qualifications`; agenda writes; the four `after()` notice schedulers; `agendarAvisoDeConsumo`. `observa` passes a recorder writing `nucleo_passos` ("would book"); `real` passes today's with booking wrapped by a `nucleo_acoes` natural-key check; `desligado` passes nothing.
4. Optional `historicoAte` (`chat_messages` id), only with the observa recorder (18).
Proof of no change: before the refactor, extend `scripts/falhas/` to record every fake-svc write and `after()` callback per scenario as a golden trace; after, byte-equal, together with `e2e/falhas-do-turno.design.spec.ts`.

**`/orientar`:** extract `responderAgora` and the close/activate steps to a server module (e.g. `features/pedidos/server/orientar.ts`); the route calls it for `desligado`/`observa`; the worker calls it for an `orientacao` event of a `real` company.

## D. Tasks (one subagent each; same files = sequential)

Order: T1 ∥ T2 ∥ T5 -> T3 -> T4 -> (T6, T7a, T10, T12) -> T7b -> T7c, T8 -> T9, T11, T13 -> T14 -> T15. `eslint.config.mjs`: T4 then T7b. `checagens.mjs`: T7a then T8.

- **T0** Owner answers (G). Branch `nucleo/fase-1` from `nucleo/fase-0`.
- **T1 CI Postgres + SQL harness.** `checagens.yml` `services: postgres` (major = production, read with `select version()`, never assumed); vitest project for `features/nucleo/**/*.sql.test.ts`, skipped without `NUCLEO_TEST_DATABASE_URL`; `scripts/sql-teste/preparar.mjs` (roles anon/authenticated/service_role, `auth.uid()` stub, stub tables `clients`, `chat_messages`, `dados_cliente`, `handoffs`, `conversations`, then the nucleo migrations except cron). Spec 17.1.
- **T2 Pure rules** `features/nucleo/regras/*.ts` + tests: `pode-falar` (7.1, phase-1 gates), `agrupamento` (6.3: 15 s, 4 s cycles, 5 s silence, 8 cycles, ~47 s), `chave-do-evento` (6.1, 4.4 fallback), `entrada` (6.2), `falhas` (6.5), `eco` (10.3), `ordem-de-envio` (10.3, D25, abandoned `enviando` -> `desconhecida`), `reinicios` (D29, D30), `lote` (n8n join + Set dedupe), `mascarar`, `modo`, `atraso` (2500, 1000, 1500, 0). Tests named per decision (D21, D24, D25, D26, D29, D30). Spec 6, 7.1, 10.2, 10.3, 17.4.
- **T3 Migration `<ts>_nucleo_fase_1.sql` (file only).** Tables 5.1-5.6 in phase-1 scope (B); `clients.nucleo_modo` default `desligado` + "real since"; `chat_messages.whatsapp_id`; `dados_cliente.ia_pausa_origem` check/trigger/grant; `handoffs.executando_em`. Functions with `p_client_id`, service_role only: `nucleo_receber`, `nucleo_pegar_conversa` (SKIP LOCKED, fairness, max per company), `nucleo_renovar_trava`, `nucleo_soltar`, `nucleo_fechar_rodada(token, versao_lida, partes)`, `nucleo_pegar_parte`, `nucleo_conferir_parte`, `nucleo_marcar_parte`, `nucleo_mensagem_do_time` (12.4), `nucleo_orientacao` (event + `executando_em`). SQL tests and SQL-level bumps: 10 concurrent inserts, same key twice, lease expiry and stale token, `fechar_rodada` with higher versao or a person who took over writes nothing, 200 vs 1 fairness, part order and notices not blocked, pause never over `botao`, trigger clears origin. Spec 5.1-5.6, 5.8, 6.2, 6.4, 6.5, 10.2, 10.3, 12.3, 12.4, 14.
- **T4 `features/nucleo/server/dados.ts` + tenant wall lint** + two-company isolation test. Spec 14. Blocked by types (E.7).
- **T5 Evolution send/search** in `lib/evolution.ts`: send returning `aceita|recusada|desconhecida` + WhatsApp id + HTTP status; `buscarMensagens` (`POST /chat/findMessages/{instance}`); pure parser `lib/evolution-respostas.ts` with tests on shapes confirmed in Evolution 2.3.7 docs and one read-only call, never invented. Spec 4.2, 10.3.
- **T6 `POST /api/nucleo/entrada`**: schema (4.4 contract), `x-lookup-secret`, `lerCorpo`, mode switch (`real`: `nucleo_receber` / `nucleo_mensagem_do_time`, media in two steps; `observa`: event points to the n8n row, team message only logged; `desligado`: nothing), `after()` wakes the worker. Spec 4.1, 4.4, 6.1, 6.2, 12.4, 18.
- **T7a Worker** `features/nucleo/server/worker.ts` + `app/api/nucleo/rodar/route.ts` (bearer): claim, renew, stages with checkpoints, budget under `maxDuration = 60`, failure classes, `nucleo_execucoes`/`nucleo_passos`, release as ready. Fake brain in tests. Spec 4.1, 6.4, 6.5, 10.2.
- **T7b Brain adapter** `features/nucleo/server/cerebro.ts` + the refactor of C (golden trace first), D29/D30 restarts, "Conversa marcada" notice, file in `ARQUIVOS_DO_TURNO`. Spec 10.1, 10.2, 18.
- **T7c Media stage**: Whisper from `app/api/playground/transcrever/route.ts` into a lib function, Vision, checkpoint, wait `media_path`, fallback `getBase64FromMediaMessage`, D36 and fixed replies (texts pending owner). `observa` uses n8n's text. Spec 4.4, 7.3.
- **T8 Sender** `features/nucleo/server/enviar.ts` (inside `/api/nucleo/rodar` or its own route, open): check before each customer part, `aceita` + id + `chat_messages`, `recusada` 10 s / 1 min / 5 min then tell the company, `desconhecida` search, never repeat (D24), notices apart, "digitando". Spec 4.2, 10.3, D24, D25, D30.
- **T9 `/orientar` as event** for `real`; extracted logic run by the worker. Spec 12.3, 19.
- **T10 Owner panel**: tab in `ABAS_DO_CLIENTE`/`DetalheCliente.tsx`, route `app/api/admin/empresas/[id]/execucoes` (`rotaDoAdmin`, keyset 10, `lerConsulta`), SQL list function, `/design` preview, guard list, `sem-login` spec. No mode control (Q9 answered no, 2026-12-11). Spec 15.3, 18.4.
- **T11 Cron migration (file only)** `<ts>_nucleo_rede.sql`: seconds job -> `/api/nucleo/rodar` via `net.http_post` + Vault, only when work exists (SQL condition equal to the worker's); `cron.alter_job` cleanup to 24 h (PROPOSED). Reconciliation included (Q8 yes). Spec 4.1, 4.4.
- **T12 Purge/export lists** in `lib/admin-purga.ts` (children first: `nucleo_passos`, `nucleo_execucoes`, `nucleo_saida`, `nucleo_acoes`, `nucleo_eventos`, `nucleo_conversas`). Spec 5, 16. Its spec test needs types.
- **T13 n8n prepared as a file**: observa copy after `Salva recebida`, after `Salva cliente (pausa)` and on the `fromMe` branch (continue on error, no retry, row id); real branch by `nucleo_modo` in `Resolve tenant` (3 retries then `Avisa falha`, second call with media). `validateOnly` only; `exportar-n8n` rules. The file lives in `n8n/proposto/`, apart from the production mirror in `n8n/` (Q10). Start from the production file, which has `onError: continueRegularOutput` on `Cria Lead` (commit `f60b8b5`, merged into `main` and `nucleo/fase-0` on 2026-12-12; owner, 2026-12-12). Spec 4.4, 18.
- **T14 App-level bumps (17.2)** (the bumps "option offered and booked in the same round" and "notice while a customer part is unknown" wait for phase 2, Q11): harness + fake Evolution + fake/slow brain: message at each step, worker killed at each step, person before a send and between parts, slow/dead model, Evolution timeout, function ended by time at each stage; agenda refusal needs T7b.
- **T15 ADRs and rules**: `docs/adr/<date>-queue-in-postgres.md`, `<date>-sending-moves-from-n8n-to-app.md`; update `agent-ai.md`, `n8n.md`, `data.md`, `testing.md`, CLAUDE.md "where things live"/API list, `docs/nucleo-progresso.md`, `docs/handoff.md`.

## E. Spec against code (each needs a spec fix or an owner answer)
1. Spec 4: "The current engine (`lib/agent-turn.ts`) stays untouched." `observa` and `real` recovery need the refactor of C.
2. Spec 18: `observa` writes only core tables and its cost "does not count in the company's cap"; spec 5.3: "`agent_turns` continues to be written". Through dryRun, `observa` would write `agent_turns` and the cap.
3. Spec 12.3: "The worker closes the request only after doing what the team said." Today `/orientar` closes first (:58), and `agent-ai.md` says `/orientar` closes the request (`ia`).
4. Spec 10.3: `chat_messages` written per accepted part. Today one row joined with `" | "`; `agent-ai.md`: do not change the storage without the owner; the hourly ceiling (`respostasNaUltimaHora`, :2244) counts rows.
5. Spec 6.4: every write carries the lease token; `processTurn` writes with its own service client (:300).
6. Spec 14: tenant wall; the reused engine imports `createServiceClient` itself.
7. `data.md`: regenerate `lib/database.types.ts` in the same delivery from the applied database; this round applies no migration, so typecheck of the new tables and the purge-list spec are blocked.
8. `admin.md`: never create an index on `chat_messages` (locks writes); echo and reconciliation by `whatsapp_id` need one (`concurrently`, maybe not inside the MCP migration transaction: to check).
9. `agent-ai.md`: the meeting notice is n8n `Notifica grupo`; in `real` n8n is a pipe and the spec does not say who sends it.
10. n8n brain-failure fallback ("Recebi sua mensagem, já te respondo por aqui." + group notice) vs spec 6.5 (outside failure waits silently): change not named in the spec.
11. "Atendimento finalizado" reactivation (`Finalizado?`): no core path named for `real`.
12. CLAUDE.md / `n8n.md`: the CRM does not talk to Evolution day to day; spec 4.2 moves sending to the app (ADR + rules).
13. Spec 6.2 proposes a 4,000-character cut for the model; `processTurn` cuts at 2,000 (:141).

## F. Values phase 1 needed, now decided (owner, 2026-12-11; spec 25 item 9)
1. Lease 90 s, renewed at every stage; max 5 concurrent conversations per company.
2. `enviando` abandoned after 60 s: it becomes `desconhecida`, searched by WhatsApp id, never resent.
3. `maxDuration = 300`, the worker stops at 270 s. Stage ceilings: media 30 s, brain 60 s (with the 25 s campaign wait), send 30 s. A stage that does not fit continues on the next call, not a failure.
4. Timeouts: model 25 s, search 5 s, tool 10 s.
5. Outside failure on a customer message: retried for 30 minutes; at the 3rd failure a help request (origin `falha`) and a notice to the company; after 30 minutes it stops.
6. pg_cron every 10 s, only when there is work. New secret `NUCLEO_SECRET` (server only, `lib/env.ts`, `data.md`); the owner registers the value.
7. Cron history kept 24 h.
8. Reconciliation every 5 min, 15 min back, never before `nucleo_real_desde`.
9. Names `whatsapp_id`, `mensagem_do_time`, `nucleo_real_desde`.
10. Fallback event key: instance + number + message time + content hash.
11. Remove U+200B, U+2060, U+FEFF, U+202A to U+202E, U+2066 to U+2069 and control characters except `\n` and `\t`; keep U+200D. Cut at 4,000 for the model only; the database keeps everything.
12. `motor_versao = nucleo-1-<7 first characters of the deploy commit>`.
13. Before the model: 13 to 19 digits passing Luhn become `**** 1234`; what follows "senha", "password" or "pin" becomes `[senha]`. Not CPF.
14. Full copy of what the model read only for failed or refused executions, 7 days.
15. Fixed replies for media not obtained: 1st "Não consegui abrir o que você mandou. Pode enviar de novo?"; 2nd in a row "Ainda não consegui abrir. Pode me escrever o que precisa?"
16. A repeated message is only the same WhatsApp id; the same text with another id is a new message.
17. Test server: the local Postgres 17 (production 17.6, local 17.12); CI uses a `postgres:17` service.

## G. Owner answers (all approved 2026-12-11)
- **Q1 Yes.** The minimal refactor of `agent-turn.ts` (C) is allowed. Before touching it, a test records today's behavior (golden trace, in `scripts/falhas/`) and proves nothing changed. Spec 4 and 25 item 8.
- **Q2 Yes.** `nucleo_acoes` is phase 1: it is what stops a double booking when the process dies mid-way (5.4, 6.5). Row 76 of table B.
- **Q3 After.** `/orientar` closes the request only after executing what the team said, and only for companies in `real`. Companies not in `real` keep today's order (the route answers and closes first). Spec 12.3 (E.3).
- **Q4 Yes.** One `chat_messages` row per part of the reply. The 30 per hour ceiling counts replies, not rows (E.4). Spec 10.3.
- **Q5** Generate the types from the CI test Postgres, where the migration is applied. If the tool does not accept that, it is recorded as open (E.7). Spec 5, 17.1.
- **Q6 Yes.** Index on `chat_messages` by the WhatsApp id, created with `concurrently` (E.8). Spec 5.8.
- **Q7** In `real` the core sends the "Conversa marcada" notice and does the return of the AI with "Atendimento finalizado". The failure reply "Recebi sua mensagem" leaves: by D21 the AI answers anyway (E.9 to E.11). Spec 6.5, 12.4.
- **Q8 Yes.** Reconciliation with Evolution and D36 are phase 1 (rows 87 and 88 of table B). Spec 19.
- **Q9 No.** No button; going back is changing `clients.nucleo_modo` in the database.
- **Q10** The prepared n8n flow lives in `n8n/proposto/`, apart from the production mirror in `n8n/`. Spec 18.
- **Q11** The 17.2 bumps for proposals and notices wait for phase 2 (rows 77 and 86 of table B). Spec 17.2.
- **Q12 No.** Each phase creates its own columns and event types (rows 70 and 72 of table B). Spec 19.

### Left open by these answers (closed on 2026-12-11 by spec 25 item 9: Q3, Q4, Q6, Q7; Q5 falls back to hand-written types)
1. Q4: how the hourly ceiling tells replies apart when rows are per part (needs a key shared by the parts of one reply; `rodada_id` is the candidate, not confirmed).
2. Q5: whether the types tool accepts a database other than the linked project; if not, E.7 stays blocked.
3. Q6: whether `concurrently` runs inside the migration tool's transaction; if not, the index is applied apart (to check, E.8).
4. Q7: how the core recognizes the "Atendimento finalizado" text in a team message, and the exact wording and destination of the "Conversa marcada" notice in the outbox (today n8n's `Notifica grupo` and `Finalizado?`).
5. Q3: what the route returns to the browser while the worker has not yet executed the order.

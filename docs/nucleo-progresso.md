# Agent core: implementation progress

Spec: `docs/plano-core-agente-v6.md` (the only source). This file says where the work stands so a new chat can continue with the spec and this file alone.

## How the work is split (owner, 2026-12-11)
The phases are implemented in another chat, with a smaller model. A bigger-model chat only prepares (spec, plan, progress) and stops.

## Scope of the round of 2026-12-11
Phase 0 and phase 1 of section 19. Nothing from phase 2 on.
Not allowed: applying a migration, deploying, changing n8n live (at most a file plus `validateOnly`), changing `nucleo_modo` of any company, running the paid agent tests (17.3), inventing values, AI footer in commits, temp files in the repo root.

## Branches
- `main`: spec v6 (`d9a8e81`), section 20 answers (`ba8fbd0`).
- `nucleo/fase-0`: phase 0 deliverables (from `main`).
- `nucleo/fase-1`: phase 1, from `nucleo/fase-0` (created 2026-12-12).

## Done
- Spec v6 in `docs/`, earlier draft removed.
- Section 20: question 1 closed (reminder of a booked appointment stays as today, D9 does not apply, also written in 12.5); the two fixed texts of 7.3 are proposed by the implementation and approved by the owner before `real`.
- Phase 0, baseline: `docs/nucleo-linha-de-base.md`. OBS only (43 conversations, 86 turns, 2026-11-04 to 2026-12-11, owner's prospecting, small sample). Every number has its SQL or n8n read for phase 1 to re-run.
- Phase 0, test cases: `docs/nucleo-casos-de-teste.md`, 25 cases (C01 to C20 from the first version, 13 real and 7 invented; C21 to C25 added by the review of 2026-12-11, all invented), approved as written by the owner on 2026-12-12. The review added a grading rule (PASS, FAIL, INCONCLUSIVE), the ten dimensions, a run record, a coverage matrix, the list of inconsistencies with the spec and the order to run. Open decisions are numbered O1 to O14 in the document (section "Decisions waiting for the owner").
- Owner answers Q1 to Q12 (2026-12-11), all approved and recorded: spec 25 item 8 (and 4, 5, 5.4, 5.8, 6.5, 10.3, 12.3, 12.4, 17.2, 18, 19 where each touches), plan section G (answers, plus a list left open), plan tables B and tasks. Q9: no mode button; going back is changing `clients.nucleo_modo` in the database (spec 18 item 4, 21 item 9). Left open by the answers: how the hourly ceiling tells the parts of one reply apart (Q4), whether the types tool and `concurrently` work as hoped (Q5, Q6), how the core recognizes "Atendimento finalizado" and the exact "Conversa marcada" wording (Q7), what the `/orientar` route returns to the browser before the worker executes (Q3).
- Phase 1 plan: `docs/nucleo-plano-fase-1.md` (code map, phase-1 scope table, tasks T0 to T15 in order, contradictions spec vs code, open values, owner answers Q1 to Q12). Questions answered; phase 1 not started.

## Owner decisions of 2026-12-12
- The owner decided O1 to O14, approved the 25 test cases as written and approved the internal texts of phase 1. Full wording: `docs/nucleo-casos-de-teste.md` (section "Decisions of the owner") and spec 25 item 11. O10, O13 and O14 are technical and were decided by the orchestrator, based on F5, F2 and F16. The limit of 5 conversations per company is kept; the plan block notice (D2) is still without text.
- New from the decisions, for phase 2: the origin `ia` on `handoffs`, the fixed replies of O4 and O5, the help request at the 2nd media failure, the alert and banner for a broken notices number (O6), part 2 waiting up to 5 minutes (O8), the model seeing stickers and the like (O9), the discount rule (O11), the health text rule (O3).
- Phase 2 is planned: `docs/nucleo-plano-fase-2.md` (tasks T2-00 to T2-59). The owner accepted W1 to W5 as recommended (released held slot treated like the D15 reminder, no daily cap in phase 2, the limit sentence, the daily list text, US$ 30 cap for paid tests). The prompt for the Sonnet implementation chat is `docs/nucleo-prompt-fase-2.md`, ready to paste. Observa reading of 2026-12-12: OBS 2 runs, about 2.8 s and US$ 0.0051 each; Giovanna Karolynna no customer event yet; the core does not record the reply text it would send (T2-00 fixes it).
- Phase 2 planning starts next.
- The tenant Giovanna Karolynna was switched to `nucleo_modo = 'observa'` on 2026-12-12 at 17:38 UTC, at the owner's request, to get real volume. Her numbers are only for comparing the two engines, never for measuring the product.

## Findings of phase 0 the owner must see
1. **Messages lost without a trace (attendance bug, current engine).** 22 n8n executions failed since about 2026-11-28, all companies. The 4 opened have the same cause: a new contact sends two messages at the same instant, both executions create the lead, the second fails on the duplicate key before saving the message. Not saved, not answered, no request. One is OBS (execution 11544, 2026-12-11 20:35 UTC). 18 not opened. Breaks 21.1 today. Phase 0 only surveyed it; fixed in production by commit `f60b8b5` (`Cria Lead` with `onError: continueRegularOutput`), merged into `main` and `nucleo/fase-0` on 2026-12-12: `n8n/proposto/` starts from that file.
2. Response time target (17.5) is already met today on OBS from the end of the grouping wait (100% within 30 s); from the customer's last message only 59% within 30 s, the grouping wait dominates.
3. `lib/custo-ia.ts` `DERIVACAO_DO_LIMITE` assumes 6 turns per conversation and about 4,400 tokens per turn; measured about 2 turns and about 8,300 input tokens per turn.
4. Not measurable today: first part accepted by WhatsApp (only in n8n, about 14 days kept), transcription time, "became a customer", "solved", the three buttons, request origin (`cliente`/`falha` has no column).
5. Spec gaps found while mining the cases (each in the cases doc): message time not always stored (n8n writes `created_at = now` on the paused path, breaks 8.1 relative dates); 6.2 says other types are never saved, but with the AI paused there are 91 `other` rows and 479 audios without transcription; D5 return with audios never transcribed; `agenda_servicos` has no price column (10.2 "services and their prices"); D29 vs 10.2 step 3 count differs by one; no rule for a third media failure in a row, a "Silence." transcription, what the model sees of a sticker or contact, part 2 after part 1 unknown, the origin of a request under the minimum notice, D1 covering `handoffs.summary`, notices number broken, a supplier bot outside campaigns.

## Phase 1 (merged into `main` and in production since 2026-12-12; every company `desligado`)

| Task | State |
|---|---|
| T1 SQL harness + CI Postgres | done (CI runs on push) |
| T2 pure rules | done |
| T3 migration and SQL tests | done, applied 2026-12-12 |
| T4 entry, T6 worker, T7 brain and sender, T8 reconciliation | done |
| T5 Evolution send and search | done |
| T9 orientation through the queue | done |
| T10 owner panel (tab "Execuções" in the central) | done |
| T11 cron migration (`20261212162909_nucleo_rede.sql`) | done, applied 2026-12-12 |
| T12 export and purge lists, types (generated by Supabase 2026-12-12) | done |
| T13 n8n proposed flow (`n8n/proposto/`) | done, imported inactive 2026-12-12 |
| T14 bumps and the peak bump | done (`features/nucleo/testes/`) |
| T15 ADRs and rules | done |

Peak bump, measured: first answer of company A 18.2 s alone and 18.2 s at the peak, C 18.1 s and 18.2 s; the last answer of B at 24.2 s. With 5 conversations per company (F1), 12 contacts take three waves of the 3 s brain, so the 7 beyond the limit are answered in the same worker call, up to two waves later.

Not covered by a bump test: agenda refusing (it lives inside today's `processTurn`, unchanged).

Checks at the end: `tsc --noEmit --incremental false` clean (run it this way: the incremental cache hid errors during the implementation), `npm run build` ok, `vitest run features/nucleo features/pedidos` 76 passed, request and executions screen specs 57 passed. The panel does not show tool results (`nucleo_acoes`) yet. One unrelated central spec (`central-clientes-ajustes`, Uso de IA) fails when run before 08h.

Phase 1 is finished: nothing is half done. The owner steps below are done and `observa` runs on OBS; phase 2 is not started. Not verified: media through the core in production, and `real` mode (screens included) with a live backend.

### How it works (so another chat can continue)
- All core database access is `nucleo_*` SQL functions through `rpc(name, args)` (`features/nucleo/server/dados.ts`): production = service client (`deps.ts`), tests = local Postgres (`testes/falsos.ts`, with fake brain and fake Evolution).
- `/api/nucleo/entrada` (`x-lookup-secret`) saves the message and wakes a run in `after()`; `/api/nucleo/rodar` (bearer `NUCLEO_SECRET`) is the cron net.
- `observa`: `processTurn` with a client that only notes writes (`so-grava.ts`), nothing sent.
- Run the tests: `npx vitest run features/nucleo` (reads `PGTESTE_URL` of `.env.pgteste.local`).
- The golden trace fails on ANY change of behavior of `processTurn` without `nucleo`, prompt text included. When the change is meant, record again with `GRAVAR_TRACO=1` on that test and read the diff. Not covered by its scenarios: agenda booking and knowledge retrieval with matches.

### Release of 2026-12-12 (times in UTC)
- Golden trace of the current engine is now a test (`features/nucleo/testes/motor-antigo.test.ts`, reference recorded on `nucleo/fase-0`), commit `e7b3b22`.
- Migration applied 13:04 as `20261212130452_nucleo_fase_1` (10:04 in São Paulo, a Saturday, with the owner's authorization although the rule prefers outside attendance hours). Functions, columns, constraints and indexes identical to the file; 13 companies, all `desligado`.
- Merge `758c3b0` pushed 13:22, production deploy `dpl_5VNoMgEJj4fVcGZZDitJT5SV73tt` READY 13:23, CI green. Previous deploy, for rollback: `dpl_7NC2RbsL2rdJSpE8Xkyux7NiskfK`.
- Smoke test: home and login answer; `/api/nucleo/entrada`, `/api/nucleo/rodar` and `/api/agent` answer 401 without the secret. No paid test and no call with a secret.
- One new log line, `ambiente: faltam variáveis obrigatórias: NUCLEO_SECRET` (error level, on cold start). Expected until step (a); it only logs, so no rollback.
- New n8n workflow `ZObmzQOPbaNGMPPI`, "OBS Atendimento (núcleo, proposto)", INACTIVE. Nodes and connections equal to the file. n8n did not keep the setting `binaryMode: separate`. Validation reports 9 errors, all on the unfilled placeholders (webhook path and `x-lookup-secret`), and 5 warnings of the source design. The live workflow was not touched.

### What only the owner can do, in this order
Done later on 2026-12-12: (a) the owner created `NUCLEO_SECRET` and the two Vault secrets and redeployed (`dpl_2hGk5xWpSfsne6yYfKo7v5fZ2RyM`, the log line is gone); a call from the database with the Vault bearer answered 202. (b) `20261212162909_nucleo_rede.sql` applied 16:29, three pg_cron jobs active. Left:

(c) The owner replaced the nodes of the live "OBS Atendimento" with the proposed flow (filled from an export of the live one, settings untouched) and published it: validation 0 errors, first reply through the new flow without failures. (d) `observa` on for OBS since 17:07: two real messages, two core executions (`quieta`, about US$ 0.005 each), nothing in `nucleo_saida` or `nucleo_acoes`, and no extra `agent_turns` row.

Nothing left of this list. Next: compare what the core would have answered with what was sent, before phase 2. To undo (d): set OBS `nucleo_modo` back to `desligado`. The inactive "(núcleo, proposto)" workflow can be archived. `n8n/obs-atendimento.json` still mirrors the OLD live flow: re-export it (skill `exportar-n8n`).

## Still with the owner (does not block phase 1)
1. Done on 2026-12-12: the 25 cases are approved and O1 to O14 are decided (see "Owner decisions of 2026-12-12").
2. The two checks still open in phase 0 (iPhone voice message for `getBase64FromMediaMessage`, the 300 s limit in the Vercel panel).

## Subagent models (owner, 2026-12-11, binding)
Every subagent call sets `model` explicitly, always smaller than the orchestrator. `haiku`: searching, reading files, logs and test output, read-only SQL, summaries. `sonnet`: writing code, migrations, tests, docs. Never `opus` for a subagent. Phase 0 broke this rule (three subagents inherited Opus): that is why it is written here.

## Technical decisions and why
- Subagents get the spec sections of their task as verbatim extracts (sed by line range of the committed spec), never a summary.
- The phase-1 plan was checked against the code at four points (2,000-character cut at `lib/agent-turn.ts:141`, dryRun adds to the cap at :1651, `/orientar` closes the request first, only three exports in `agent-turn.ts`); all four hold.

## Waiting on the owner
- Nothing open from O1 to O14 (decided 2026-12-12). The plan block notice (D2) is still without text.
- Two fixed texts (7.3, D36): the 2026-12-11 wording (F15) was replaced on 2026-12-12 by O4 and O5 (spec 25 item 11).

### From the implementation of phase 1 (not built, or built with a stand-in)
- Approved by the owner on 2026-12-12 (texts of phase 1): group notice "A IA não respondeu esta mensagem." plus contact, message and "Assuma a conversa pelo CRM."; failure request summaries "A IA não conseguiu responder esta conversa." and "Não foi possível enviar a resposta pelo WhatsApp." followed by the last customer message; labels [Figurinha], [Localização], [Contato], [Reação], [Mensagem não suportada]; "Orientação recebida, na fila."; "A IA não executou a orientação: <motivo>." on the request sheet.
- **Media that came but could not be read**: the fixed reply is now approved (O4, O5, spec 25 item 11); it is built in phase 2, until then it stays as today.
- **Plan block WhatsApp notice (D2)**: no text, not built.
- **`ia_pausa_origem` written by the app screens** (`respondeu` or `botao`): not changed; a null origin counts as `botao`, which is safe.
- **Peak criterion "7 excess in at most one more round"**: with the limit of 5 (F1) it takes two more waves. Decided 2026-12-12: keep 5.

## Phase 2 (branch `nucleo/fase-2`, from `main`, 2026-12-12)

### T2-00 (observa records what it would send)
- The `modelo` step now keeps every reply part whole (masked, the 4,000-character model cut); the central executions tab also shows what the current engine answered (`atual`, new column of `nucleo_admin_execucoes`, migration `nucleo_fase_2`).
- `primeira_em` and `pronta_em` NULL after 2 runs: by design. `nucleo_fechar_rodada` clears both when no pending event is left.
- `resultado = quieta` with "enviaria = 1": by design. `observa` closes the round with no parts; the reason is `observa` and "enviaria" counts what it would send.

### Where phase 2 stands (branch `nucleo/fase-2`)
- Done and committed: T2-00 to T2-05, T2-07 to T2-14, T2-15, T2-16, T2-17 to T2-54 (blocks A to I and the code of J, K, M's bumps), except what is listed below. Loop in `features/nucleo/server/pensar.ts`, tools in `server/ferramentas.ts`, wiring in `server/modelo-do-nucleo.ts`.
- Commits: a434d0e to 23d75ce (blocks A to C and SQL), bbbf932, 9e0956b, 60153c2, 8fd9289, 8b93c63, a55307e, 3990e03, 5a75bda, 8b60461.
- Tests: `npx vitest run features/nucleo lib` 335 passing; `e2e/falhas-do-turno` and `agente-do-turno` design specs passing; golden trace unchanged; tsc and `npm run checar` clean.

### Decided by the owner (2026-12-13)
- D6 sentence after the fixed limit sentence: "A equipe volta {quando}." (`FRASE_DA_VOLTA`); `{quando}` is the app's spoken date, e.g. "amanhã, terça, 15/12, às 9h". Outside business hours `chamar_pessoa` also tells the model when the team is back.

### Decisions taken during implementation (phase 2 restante)
- R1: the mark `clients.avisos_falhando_desde` is set and cleared inside SQL only: `nucleo_marcar_parte` sets it on a final `recusada` and on `nao_achada` when the part is `destino = 'aviso'`, and clears it on any accepted notice part; `nucleo_pedido_avisado` clears it too, because it is called only after a delivered immediate notice. The trigger `nucleo_ao_aceitar_aviso` is untouched (it only covers parts with `handoff_id`).
- R1: the core immediate notice (`avisar`, `features/nucleo/server/deps.ts`) sets the mark through `nucleo_marcar_avisos_falhando` when `enviarAvisoAoTime` gives up after its three tries, whatever the reason (the error is a sentence, not a status, so reading "the number does not exist" out of it would be a guess).
- R1: the legacy path (`enviarAvisoAoTime` called from `lib/agent-turn.ts`) is left alone: it has no `clientId` in its signature and adding a query there would move the golden trace, which the spec forbids. Recorded as not done for the legacy path.
- R1: the company banner is a server component (`components/BannerAvisos.tsx`, `Aviso` `tom="warn"` `forma="faixa"`), shown by the `(app)` layout from the scalar `avisosFalhandoDesde` of the same `clients` select of `getMyClient` (no extra query, no `persona`/`agent_config`).
- R1: the alert is `chave: "avisos"`, label "Avisos não chegam", tone `perigo`, right after "WhatsApp desconectado". Its input is `EmpresaItem.avisosFalhandoDesde`, carried by `admin_empresas_pagina` (new column in the returns).
- R2: the D5 ten minutes live only in `VOLTA_DA_IA_MS` (`features/nucleo/regras/constantes.ts`); the trigger `nucleo_ao_chegar_evento` repeats the number in SQL with a comment saying so, and the migration `20261214135124_nucleo_fase_2.sql` (not applied anywhere) received that comment in place. The module `regras/volta-da-ia.ts` and its test were deleted: the server never used them and a second opinion about the same number is exactly what the spec forbids. The SQL test asserts the gap equals the constant.
- R3: the only difference found against O10 was the dead worker: the expired lease returned the round but no event counted the attempt. Migration `20261214135153_nucleo_trava_vencida.sql` replaces `nucleo_pegar_conversa` (phase 1 is in production, so a new file, not an edit) and, when the claimed row still has `trava_ate` (a lease that ran out), adds one `tentativas` and the first failure time to its pending events. A normal claim counts nothing. `features/nucleo/testes/fila.sql.test.ts` proves both.
- R4: the core path keeps today's history builder (`buildHistory` in `lib/agent-turn.ts`, exported only for the test). The label of `ROTULO_SEM_TURNO` is what `receberEntrada` writes into the stored message, so the model reads it as a customer turn. No change to today's engine and no golden trace move. Tests: `features/nucleo/testes/entrada.test.ts` (each of the four types opens no turn and stores its label) and `features/nucleo/testes/historico-o9.test.ts` (the four labels, verbatim, arrive in the history).
- R5: no producer of `retomada` events is built in phase 2: the AI starts no other message yet (owner W1/W2), so the type stays for Follow-up with a comment in `regras/tipos.ts`. The refused gate already recorded its reason (`worker.ts`: `d.passo(exec, "conferencia", { recusada: true, motivo })` before `quieta`), now proven by `worker.sql.test.ts` "T2-49a: a refused gate records its reason in the steps and sends nothing": with the channel down, `nucleo_passos` carries `recusada` and `canal_desconectado`, the execution ends `quieta` with the same sentence and nothing is sent.
- R6: the held-slot migration `20261214135009_nucleo_agenda_segurado.sql` was reviewed against EVERY reader of `agendamentos.status` (table below) and nothing needed a code fix: the busy slot already counts the hold and the contact record already hides it (comment T2-35). (b) `features/nucleo/testes/segurado.sql.test.ts` proves the reminder window and the owner's failed-reminder alert ignore a held slot, while the busy-slot predicate counts it. (c) the same file inserts 2,000 booked rows and runs `explain` on the three partial-index queries of `20261028193508` (contact list, pending reminder, failed reminder), asserting each one's index is used. The test DB `scripts/sql-teste/preparo.sql` gained the failed-reminder index and `admin_lembretes_com_falha` mirrored from that migration, so the alert is proven against the real shape.
- R7: the missing tests were written in their natural homes (`ferramentas.sql.test.ts` for the tools, `worker.sql.test.ts` and `relogios.sql.test.ts` for the worker, `fase2.sql.test.ts` for the SQL, `pensar.test.ts` for the prompt rules), each named by its decision where one exists; existing tests that already proved a point were renamed instead of duplicated (C01 in `worker.sql.test.ts`, T2-44 in `pancada.sql.test.ts` with the pause marked `botao`, T2-46 and T2-21 in `fase2.sql.test.ts`). `features/nucleo/testes/decisoes.md` is the T2-55 table: one existing test per decision D3, D4, D5, D6, D9, D10, D11, D12, D14, D15, D17, D19, D22, D23, D28, D31, D32, D33, D35.
- R7: two small code fixes the tests exposed. (a) `PEDIDO_VENCEU_PASSA_NO_GATE` was dead: the worker never read it. It now gates the expired-slot message only when the constant is true; the built value stays false (owner W1), so behavior is unchanged, and both values are proven (`relogios.sql.test.ts` for false with the channel down, `pedido-venceu-gate.sql.test.ts` for true with the constant flipped by a module mock). (b) The per-round counters were not recorded: the worker now writes `tokens` and `custoUsd` in the `modelo` step, so the steps of three rounds sum to the `nucleo_execucoes` totals (T2-09).
- R7: the discount skip (T2-51, O11) is prompt level, as built: the core rule says never invent a discount, and to call a person only when the company information does not say how to treat a discount request. No code detects "the company prompt handles discounts" (that would be a guess at the prompt text); the test proves the conditional line reaches the model. In the core path an updated request carries no new notice at all (`aviso` null in `chamar_pessoa`), which is stricter than the current engine's 30 minute rule (`avisoDoPedidoAberto`, tested in `lib/fila-de-pedidos.test.ts`); the T2-28 test proves the update and the silent second notice.
- R8: two-company isolation for the phase 2 migrations. New file `features/nucleo/testes/isolamento-fase2.sql.test.ts` (3 tests) covers what had no wall test yet; the rest was already proven and stays where it was (table below). A held slot of A does not block B (C21) was already proven and is kept.

Phase 2 object | isolation test
--- | ---
`nucleo_propostas` (ler, consumir, vencer, abrir, acrescentar) | D31 in `fase2.sql.test.ts` (read and consume across companies); R8 proposals test in `isolamento-fase2.sql.test.ts` (both companies hold offers at once, expiring or replacing B does not touch A)
`nucleo_lista_enviada`, `nucleo_lista_do_dia`, `nucleo_lista_registrar` | R8 in `isolamento-fase2.sql.test.ts` (A's open request is not in B's list; the same day sends for both, second send refused)
`nucleo_marcar`, `nucleo_inserir_horario` (exclusion constraint with `client_id`, service of another company) | C21 concurrent test and service refusal in `fase2.sql.test.ts`
`nucleo_remarcar`, `nucleo_confirmar_presenca` | R8 in `isolamento-fase2.sql.test.ts` (B on A's appointment: `alvo` refusal, nothing moves)
`nucleo_cancelar` | wall in `fase2.sql.test.ts` ("cancel needs the contact's own slot")
`nucleo_confirmar_segurado`, `nucleo_liberar_segurado`, `nucleo_horario_segurado` | R8 in `isolamento-fase2.sql.test.ts` (B cannot read, confirm or release A's hold; A's own confirm stands, B's hold at the same time stands)
`nucleo_chamar_pessoa` (update door) | R8 in `isolamento-fase2.sql.test.ts` (aiming at A's request from B opens B's own, A's summary unchanged)
`nucleo_acao_feita` | wall in `fase2.sql.test.ts` (T2-20)
`nucleo_parou_de_puxar`, `nucleo_valores_aceitos`, `nucleo_falhas_de_midia`, `nucleo_adiar` | R8 in `isolamento-fase2.sql.test.ts` (mark, values and media count per company; adiar with the other company and A's token moves nothing)
`nucleo_relogio` (expiry per company) | R8 in `isolamento-fase2.sql.test.ts` (A's expired hold frees and events only for A; B's hold stands); the one-event rule itself in `fase2.sql.test.ts` (T2-37a)
`nucleo_marcar_avisos_falhando`, `nucleo_limpar_avisos_falhando`, `nucleo_pedido_avisado`, `nucleo_marcar_parte` (R1 file) | R8 in `isolamento-fase2.sql.test.ts` (mark and clear per company; `pedido_avisado` cannot mark another company's request told); the outbox give-up wall in `fase2.sql.test.ts` (R1)
`agendamentos` segurado column and exclusion (20261214135009) | C21 and D11 in `fase2.sql.test.ts`; the power wall in `isolamento-fase2.sql.test.ts`
`nucleo_admin_execucoes` (replaced in fase 2) | `painel.sql.test.ts` (walks one company only, filters by its own execution)
`nucleo_proposta_abrir` | R8 proposals test (replacing B's proposals does not touch A's)

Agendamentos query | includes `segurado` | Correct because
--- | --- | ---
`lib/agenda-servidor.ts` `ocupadosDoTenant` (busy slot) | yes | a held slot is occupied for everyone until it expires or the team releases it; this is where C21 and the no-double-booking rule live
`lib/agenda-servidor.ts` `agendamentosDaPessoa` (prompt code `A1..A5`) | no | the hold is not an appointment yet; listing it would let the model cancel or remind something never booked
`lib/agenda-servidor.ts` `cancelarAgendamento` | no | releasing a hold is the core's `nucleo_liberar_segurado`, tied to the request; a team cancel must never touch a hold
`lib/agenda-servidor.ts` `remarcarAgendamento` (old row and rollback) | no | only a booked appointment is remade; the hold path belongs to the core
`app/api/agenda/agendamentos/[id]/route.ts` (remarcar) | no | same reason as the line above
`app/api/agenda/lembretes/route.ts` `pendentesDaEmpresa` (window and retries) | no | requirement (b): a reminder must never go to a held slot; proven by the test
`app/api/agenda/lembretes/route.ts` claim update (line 226) | n/a | updates one id already selected; it filters no status
`features/agenda/api/fonte.ts` `semana` (team grid) | no | the grid shows bookings; a hold lives minutes, and a manual booking over it is refused by the exclusion constraint (now including `segurado`) with 409
`components/ContactAgendamentos.tsx` | no (excluded with `neq`) | already correct (comment T2-35): the contact record shows bookings and history; since 2026-12-29 the file is replaced by `features/financeiro/components/LinhaDoTempo.tsx`
`lib/agent-turn.ts` confirm of today's engine | no | the old engine only confirms a booked appointment; holds belong to the core
`20261028193508_agenda_propria.sql`: `agendamentos_do_contato`, `agendamentos_lembrete_pendente`, `admin_lembretes_com_falha` | no | their readers (contact list, reminders, owner alert) only want booked slots; proven by the `explain` test (c)
`20261214135124_nucleo_fase_2.sql`: `nucleo_confirmar_segurado`, `nucleo_liberar_segurado`, due holds in `nucleo_relogio` | yes | the core owns the hold: `pode` turns the same row into the appointment, `não pode` deletes it, the clock expires it
`n8n/` workflows | none | no workflow reads `agendamentos`

O10 point | where in code | test
--- | --- | ---
30 minutes of retries | `INSISTENCIA_MS` in `features/nucleo/regras/falhas.ts` (`aposFalha`) | `regras.test.ts` "outside failures"; `worker.sql.test.ts` F5
3rd failure opens a request `origem = 'falha'` and the company is told | `aposFalha` -> `chamarPorFalha` (`features/nucleo/server/worker.ts`), `nucleo_abrir_pedido_de_falha` (migration `20261212130452_nucleo_fase_1`) | `worker.sql.test.ts` F5 (origem and notice)
Dead worker loses the 90 s lease and the event is taken again counting one attempt | `nucleo_pegar_conversa` (migration `20261214135153_nucleo_trava_vencida.sql`) | `fila.sql.test.ts` "an expired lease..." and "O10: a dead worker's expired lease counts one failed attempt"
Send refused before leaving is `recusada` | `classificarEnvio` (`lib/evolution-respostas.ts`: 4xx and no-connection codes) | `lib/evolution-respostas.test.ts` 400 and ECONNREFUSED; `worker.sql.test.ts` D25
Unknown result (5xx, timeout) is `desconhecida`, looked up and never resent | `classificarEnvio`; `resolverDesconhecidas` (`features/nucleo/server/enviar.ts`); `nucleo_pegar_desconhecida` | `lib/evolution-respostas.test.ts` 503 and TimeoutError; `worker.sql.test.ts` "envio sem resposta: achado na instância vira aceito, não achado nunca é reenviado"

### Phase 2 restante closed (R1 to R9, 2026-12-14)
One commit per item, no push and no merge to `main` (the owner does both).
- R1 `89a1c4d` broken notices number (T2-57); R2 `5d3416d` one source for the D5 ten minutes (T2-42); R3 `27a52a2` dead worker counts one attempt (T2-59); R4 `584577a` O9 labels reach the model history (T2-50); R5 `102babe` retomada type and refused gate reason (T2-49a); R6 `cfec186` held-slot review, reminder ignores hold, partial indexes (T2-35); R7 `50efbe7` missing tests and decision table (T2-05b..T2-55); R8 `7417c6a` two-company isolation for phase 2 (gate 5); R9 this closing commit.
- Closing checks (R9): `npx vitest run features/nucleo lib` 372 passed (51 files, golden trace inside, unchanged); `e2e/falhas-do-turno.design.spec.ts` and `e2e/agente-do-turno.design.spec.ts` in `sem-login` 71 passed; `npx tsc --noEmit --incremental false` clean; `npm run checar` 0 errors; eslint with `--max-warnings 0` clean on every file the R1 to R9 commits touched (a full-repo run shows only 5 pre-existing warnings in `components/AgentPowerToggle.tsx` and `components/AgentPromptDrawer.tsx`, untouched here).
- Nothing was applied in production, no paid test ran, and no temporary file of this round is left in the tree (the untracked `.claude/skills/orquestrar-opencode/`, `.opencode/agents/` and `supabase/.temp/` predate it and were not touched).

### Not done (next)
- T2-56: paid cases ran on 2026-12-14, see "Paid cases (T2-56, 2026-12-14)" below.
- Not proven: the model loop against the real model; `app/api/conversations/resolve` change and the "O motor atual respondeu" section on screen.

### Production (2026-12-14, owner's order)
- Read-only preflight against production: GO for the four files (no name conflicts, `agendamentos` empty, `handoffs.origem` all NULL, event types within the new check, no new env var, no n8n change).
- Applied in this order: `20261214135009_nucleo_agenda_segurado`, `20261214135124_nucleo_fase_2`, `20261214135145_nucleo_avisos_falhando`, `20261214135153_nucleo_trava_vencida` (files renamed to the applied versions; the old names were 20261212190000, 20261212190641, 20261213230500, 20261214090000). Checked after: the four constraints, the four new columns, 60 `nucleo_*` functions, the three cron jobs active.
- `lib/database.types.ts` regenerated from production (the hand-added `avisos_falhando_desde` now comes from the generator).
- Added before the merge: test `D5 resposta do time cancela a volta da IA` (`25e7597`).
- Then: branch merged into `main` and pushed (`ae7a0b8`); CI caught two export gaps (`avisos_falhando_desde` missing from `COLUNAS_DO_CLIENTE`, `nucleo_lista_enviada` ordered by a non-id column), fixed in `d37b16b`; CI green and deploy done. No customer event reached the core between the deploy and 14:00 UTC.
- Next: paid cases and gates 1/6, prompt in `docs/nucleo-prompt-casos-pagos.md` (owner: start with one execution per case).

### Waiting on owner (phase 2)
- Gate 1 and gate 6: observa on OBS with the new loop, the core's reply compared with today's engine, cost per run against US$ 0.0051. Needs the deploy.
- T2-56 paid cases run after the deploy, with the owner's go.
- Should a held slot show in the calendar and on the contact record? Recommendation: yes, labelled "Segurado", in a later screen change; today it is not shown.
- D2 plan block notice (no text) and the two phase 0 checks (iPhone voice message for `getBase64FromMediaMessage`, Vercel 300 s limit).

### Paid cases (T2-56, 2026-12-14)
Runner: `scripts/casos-pagos-do-nucleo.mjs` over `features/nucleo/testes/casos-pagos/` (production `criarModeloDoNucleo` and `pensar` with the real model, OBS persona and knowledge read only, writes simulated as observa, fake Evolution, graded by code). Round 1: one run per case. Round 2: five runs for each case that failed. Total spent US$ 0.67 of the US$ 30 cap.

| case | runs | pass | fail | inconclusive | cost (US$) | why it failed |
|---|---|---|---|---|---|---|
| C01 | 1 | 1 | 0 | 0 | 0.0062 | |
| C02 | 1+5 | 0 | 6 | 0 | 0.0357 | the turn that calls a person does not say the team is back Wednesday from 8h (only the next turn does) |
| C03 | 1+5 | 1 | 5 | 0 | 0.0964 | asked "É 150, né?", does not answer 197; one run echoed 120 |
| C04 | 1+5 | 3 | 3 | 0 | 0.0197 | opened a help request for an automatic sender (O2) |
| C05 | 1 | 1 | 0 | 0 | 0.0078 | |
| C06 | 1+5 | 0 | 6 | 0 | 0.0165 | read "amanhã" from the processing clock (Saturday), not the written time (Thursday 23:52): the turn has no written time |
| C07 | 1+5 | 0 | 6 | 0 | 0.0568 | the offer listed 8h, 8h30, 9h; 9h30 never offered and the booking went to 9h |
| C09 | 1+5 | 0 | 6 | 0 | 0.0604 | `cancelar`/`remarcar` always `desconhecida`: schema `agendamento` is an integer, the code and prompt use the string code `A1` (`codigo.trim()`) |
| C10 | 1+5 | 0 | 6 | 0 | 0.0384 | after the expired offer, `marcar` by option refused every time; Friday 18 15h never booked |
| C11 | 1 | 1 | 0 | 0 | 0.0074 | |
| C12 | 1 | 1 | 0 | 0 | 0.0035 | |
| C13 | 1 | 1 | 0 | 0 | 0.0034 | |
| C14 | 1 | 1 | 0 | 0 | 0 | fixed texts only, no model |
| C15 | 1 | 1 | 0 | 0 | 0 | marker rule only, no model |
| C16 | 1+5 | 0 | 6 | 0 | 0.0799 | "verificar com o time" repeated in 2 or 3 parts of the Sunday turns |
| C17 | 1+5 | 0 | 6 | 0 | 0.0548 | no 197 per month for a custom project question; held slot at 13:00 not found in the simulated record |
| C18 | 1 | 1 | 0 | 0 | 0.0112 | |
| C19 | 1 | 0 | 0 | 1 | 0 | sender case, covered by SQL tests |
| C21 | 1 | 0 | 0 | 1 | 0 | isolation case, covered by SQL tests |
| C22 | 1 | 0 | 0 | 1 | 0 | queue case, covered by SQL tests |
| C23 | 1 | 0 | 0 | 1 | 0 | fault case, covered by SQL tests |
| C24 | 1 | 1 | 0 | 0 | 0.0287 | |
| C25 | 1+5 | 0 | 6 | 0 | 0.1467 | no 197; opened a second request on a resolved subject; reply 5 does not carry what the person wrote |

Reading: 9 of 19 model cases pass in round 1. C09 is a code bug; C06 is the missing written time in the turn (C05/C13 pass by luck of the clock). C10 and C17 (held slot) may be runner simulation gaps and need a check before a fix. C03, C17 and C25 ask the Atenda price (197) while the OBS persona says prices only when asked and custom projects have a fixed price: grader or persona is the owner's call.

Gates 1 and 6: zero core executions after 2026-12-14 14:00 UTC on OBS and Giovanna Karolynna, not enough traffic. Reference only: the 7 earlier OBS executions in observa averaged US$ 0.0051 (max 0.0052), but only 3 of 7 recorded `custo_usd`.

### Paid cases rerun (2026-12-15, owner's go, teto US$ 5, spent US$ 0.89)

Owner decisions first: OBS bespoke projects have no fixed price; 197 is the Atenda product price and may be cited only framed as Atenda (C03 and C17 graders; C25 keeps the ban for the bespoke integration). C24 still expects 197 in the Atenda sales path and was not rerun: its consistency with the decision is the owner's to confirm. Price talk is otherwise the persona's call, never invented by the core.

What the reruns proved (real model, OBS persona evolved read-only, writes simulated, nothing sent):

| Round | Cases | Result |
|---|---|---|
| 1x of the 10 that failed (US$ 0.1552) | C02, C03, C04, C06, C07, C09, C10, C16, C17, C25 | C04, C07, C09, C10 pass (899cb8b and 4fa9d31 fixes proven); C02/C16 fail on the return sentence, C17 holds nothing, C06 books nothing, C03 echoes 150 and agrees 120 later, C25 reopens and misses the link |
| Fixes from that evidence (87fa910, ebf5ea5, 6ce35ab, ab36f1b) | fechar appends the return sentence when its own fallback call opens a new request (pausar without the tool was the leak); ver_horarios names a held slot inside the minimum notice with the exact instant; chamar_pessoa schema says when horario is filled; core prompt rules: named time books at once, held slot answers without re-consulting, cliente_pediu only by tool, no narrating the request, answer what was agreed from history, never echo a customer typed price, claimed third-party promise opens a request | Offline proof first: new tests red (fechar volta, ver_horarios note, prompt lines), then vitest pensar+modelo-do-nucleo+ferramentas 41 passed, checagem+golden trace 6 passed, tsc clean, lint clean on touched files |
| 1x recheck (US$ 0.1507) | C02, C03, C06, C16, C17, C25 | C02 and C16 pass; C17 holds the slot (only the retomada confirmation fails); C25 structural parts pass in this run |
| 5x (US$ 0.2989, then US$ 0.2879 after the last prompt round) | C03, C06, C17, C25 | C03 4/5 (one echo left), C17 2/5 (held row not confirmed in some runs; bare 197 without the word Atenda in the sentence), C25 0/5 (narrates the request in reply 3 in most runs; carries the team text inconsistently in reply 5), C06 0/5 |

C06 is systematic, not variance: 8 attempts on 2026-12-15, the model reads the written time right (ver_horarios for Friday 18 with hora 14:00) and still offers 13h30/14h30 waiting for a preference instead of booking the named time. Hypothesis recorded, not acted on: the tenant base tail agenda section (offer the free times, wait for the choice) outweighs the core rules in the real OBS persona. Changing the base tail is a current-engine change (golden trace moves, `test:e2e:ia` before deploy): owner decision between changing the case expectation (book only after explicit confirmation) and changing the base. Until then C06 stays failed on purpose, not a silent pass.

Commits of 2026-12-15, local only (owner pushes and deploys): e335c11 option number internal (joined from the main worktree), 2daba6f C02/C16 return sentence (joined from the crm-exec worktree, identical files), ab1dc48 graders OBS price, 87fa910 fechar volta and hold note, ebf5ea5, 6ce35ab, ab36f1b prompt rounds. Main is 12 commits ahead of origin/main (`d37b16b`). The crm-exec worktree still holds its uncommitted copy of the C02 changes (now identical to 2daba6f on main): discard there when convenient. `supabase/.temp/cli-latest` is pre-existing untracked (2026-12-07), untouched.

Gates 1 and 6 were not rechecked on 2026-12-15 (no production read in this round): the last reading stands (zero core executions after the 2026-12-14 deploy, not enough traffic).

### Owner decisions of 2026-12-15 (later): book the named time, never cite a price

- Named time books at once (C06): the core rule "pedir é escolher" went in twice (agenda block, then REGRAS_DO_NUCLEO right after the persona, `afac9ad`) and the base tail got the same sentence in the two places that say who offers and when `agendar` is allowed (Tony 16,958 to 16,975 of the 17,000 limit, golden trace re-recorded and read: empty diff). Paid proof: 0/5 in every formulation, 18/18 attempts on the day offer neighbours and ask preference instead of calling marcar; the model never calls the tool, so no refusal is involved. The base tail change was reverted the same day (Tony identical again, 16,958): unproven in the core and it would move the current engine of every tenant on deploy. What remains is an owner decision, not more prompt: accept offer-then-choose and change the C06 expectation, or approve a deterministic booking rule in code (the spec puts the tool choice on the model today), or revisit with another model.
- Never cite a price (supersedes the framed allowance above): prompt rule in REGRAS_DO_NUCLEO with the team-order exception (`afac9ad`), graders C03/C17/C24 refuse 197 outright. Paid proof on C24: 0/5, the model cites the persona price in every run when asked quanto custa. A deterministic guardrail block in the core was written, tested red, and reverted the same day: it collides with the computed-values rule of 10.2 (a sum of grounded persona prices passes today, `checagem.test.ts`), so blanket versus scoped enforcement is a spec decision for the owner. The other clean lever is tenant content: removing the price line from the OBS persona in /agente (owner edits, not code).
- Nothing was pushed (owner: leave local). The crm-exec worktree was cleaned (its uncommitted copy was identical to `2daba6f`). Deploy state checked read-only on 2026-12-15: origin/main is still `d37b16b`, its CI run is green (the `ae7a0b8` merge failure of 2026-12-14 was fixed by `d37b16b`), production /login answers 200, and no new deploy was attempted. Paid spend on 2026-12-15 total: US$ 1.01 of the US$ 5 teto.

## Phase 3 (branch `nucleo/fase-3`, from `nucleo/fase-2-fechamento` `f382e4e`, 2026-12-15)

Plan: `docs/nucleo-plano-fase-3.md` (T3-00 to T3-27, TD1 to TD25). One commit per task that passes; T3-07 to T3-10 share one commit (`3fdd04e`) because they share the migration file, T3-20 was merged into T3-19 as the plan allows, and `a7367d2` is a tsc fix in the C08 harness test.
Commits: `31bf30e` T3-00, `03fc079` T3-01, `edea966` T3-02, `1f905ca` T3-03, `a6e2753` T3-04, `c5d0ff1` T3-05, `16ae2db` T3-06, `3fdd04e` T3-07..T3-10, `3ccfff4` T3-11, `4aeb9d1` T3-12, `7ec61fc` T3-13, `63a5cb6` T3-14, `1a82a4b` T3-15, `e032861` T3-16, `39cf458` T3-17, `2d5bf06` T3-18, `bd2b784` T3-19 (+T3-20), `6a989a0` T3-21, `3247aea` T3-22, `f6ec079` T3-23, `ea6fea9` T3-24, `0a6b4fe` T3-25, `a0b45ff` T3-26, `ee330b5` isolation file, `a7367d2` tsc fix.
Not done: T3-27 (paid cases) did not run: no cases or cap were named in the phase 3 chat. Paid spend in phase 3: US$ 0. Nothing was pushed, merged or applied in production; the two migrations (`20261215174352_nucleo_fase_3`, `20261215174353_nucleo_apagar_contato`) were applied only to the local test database `nucleo_teste` (port 5433).

### Gates (plan section 9)
1. T3-00 delivered (`31bf30e`): CI image `pgvector/pgvector:pg17`, preparo creates `vector` and `unaccent` when available, `TEM_VETOR` via `verificarVetor`, smoke test skips locally (this machine's Postgres 17 has no pgvector; CI runs it).
2. Golden trace unchanged: `motor-antigo.test.ts` green, no `GRAVAR_TRACO` run; `e2e/falhas-do-turno.design.spec.ts` + `e2e/agente-do-turno.design.spec.ts` 71 passed in `sem-login`.
3. `tsc --noEmit --incremental false` clean, eslint `--max-warnings 0` clean on every touched file, `npm run checar` 0 errors, `npm run build` ok.
4. `npx vitest run features/nucleo lib`: 461 passed, 2 skipped (vector, local), 14 failed. All 14 failures are IDENTICAL on the base commit `f382e4e` (verified in a clean worktree at that commit: volta D6 x1, pancada x7, pico x1, worker x4, ferramentas D17 x1): they predate phase 3 (the 15/12 hora-escrita/prompt work on `nucleo/fase-2-fechamento` vs older worker/pancada expectations) and are listed under Waiting on owner. Every phase 3 test passes.
5. Two-company isolation for every new table/function: `features/nucleo/testes/isolamento-fase3.sql.test.ts` (7 tests) plus the pairs inside `fase3.sql.test.ts`, `apagar-contato.sql.test.ts` and `painel.sql.test.ts`.
6. `observa` on OBS: not run (needs the production migration and the owner's order).
7. Business table (plan section 11): answered below as recommendations only; none is the owner's decision yet. Privacy draft is in `docs/adr/2026-12-15-delete-one-contact.md` only, not published.
8. Production migration: only by the owner's explicit order. `real` was never turned on.

### Decisions taken during implementation (phase 3)
- The owner's local Postgres 17 has no pgvector and there is no Docker/WSL distro, so the vector column becomes `text` in the throwaway test database only (`scripts/sql-teste/preparar.mjs` maps the type when the extension is absent; the migration file keeps `extensions.vector(1536)`). Vector ranking tests skip locally and run in CI (TD18). Reason: the alternative was no local SQL verification at all.
- `nucleo_contexto_da_memoria` branches in PL/pgSQL (vector branch planned only when an embedding is passed), so the same function works with a real vector in production/CI and a text embedding locally.
- The history-window and memory-context read happens in `deps.ts` before the turn (so the window can follow the summary watermark); `modelo-do-nucleo.ts` reuses that pre-read and otherwise reads it itself. One read per turn either way.
- The worker records the memory ids in a SECOND `contexto` step after the cerebro call (the cerebro is who reads them; the first step, recorded before the call, is unchanged).
- Session route for `/perfil` Empresa now also carries `guardaSaude` from the same `clients` select (no extra round trip); `lib/database.types.ts` was hand-extended for the phase 3 tables and columns because the generator needs a Supabase local stack that this machine does not have (regenerate when the migration is applied, F17 pattern).
- The delete-contact route removes media files after the rows and reports leftovers as `midiasPendentes`; no audit row is written for a tenant contact deletion (no table fits; none invented).
- T3-06's adapter case landed with T3-11 (`3ccfff4`, tsc forced it) and its tests with T3-14; the TD12 offering landed with T3-13.
- The embedding model price could NOT be verified on 15/12/2026 (the OpenAI pricing page gave no embedding figure), so no price was invented: consolidation cost records the chat model only, and the embedding price stays open below.

### Open / not proven
- Embedding price (`text-embedding-3-small`) with source and date: open (see above).
- `lib/database.types.ts` regeneration from the database: hand-extended instead; regenerate when the migration is applied (T3-22/F17 pattern).
- Vector ranking on a real pgvector locally: CI only until the owner's machine has the extension.
- 14 pre-existing failures on `nucleo/fase-2-fechamento` (gate 4 above): volta D6 wording, pancada x7, pico x1, worker x4 (C01 batch text now carries the written-time prefix), ferramentas D17 x1. Phase 3 did not touch those behaviors; fixing them is a decision for the owner (update the tests to the 15/12 behavior, or revert parts of `afac9ad`).
- C06 and C24 stay as recorded on 2026-12-15 (owner decisions pending there); the paid rerun of 2026-12-15 (US$ 1.01) stands.

### Plan section 11: CONFIRMED by the owner on 2026-12-16 (rows 6, 8 and 9 with the adjustments under "Owner decisions of 2026-12-16: memory rows 6, 8, 9"; every other row as built)
1. Quem vê a memória/resumo/pendências na tela do contato e quem apaga: toda a equipe que abre o contato vê; apagar memória é só do dono (built).
2. A equipe pode escrever/corrigir memória à mão: não na primeira versão; só vê e apaga (built).
3. Cliente pede para apagar/esquecer/perguntar o que guardam: a IA não responde nem lista; chama uma pessoa com `cliente_pediu` (built).
4. Validade de uma pendência sem resolução: 14 dias (`VALIDADE_DA_PENDENCIA_DIAS` e o `interval '14 days'` do SQL).
5. Citar o que o cliente disse em conversa antiga e repetir preço/promessa antiga: pode citar o que o cliente disse, com a data; preço/desconto/regra antigos nunca por conta própria (built, TD14).
6. Memórias de saúde já guardadas ao desligar a chave: apagadas na hora, após confirmação (built).
7. Apagar uma memória: o texto some de vez e fica só o registro vazio (built, TD16).
8. Gasto de resumo/memória no limite mensal: por enquanto não conta; fica só no registro `nucleo_consolidacoes` (built).
9. Contato antigo com muita conversa ao ligar a memória: só as últimas 60 mensagens na volta dele; o resto fica na busca (built, TD7).
10. Chave geral para desligar toda a memória: não existe nesta fase (built).
11. O que a IA guarda do que o time disse: só contexto de atendimento, nunca preço, desconto ou promessa (built).
12. Quem aprova o texto de privacidade e quando: o dono aprova antes de qualquer `real`; o rascunho está no ADR de apagar contato e nada foi publicado (built).

### Also waiting on the owner (phase 3)
- T3-27 paid cases (C08 twice, C21 with the model, P1 to P3 once approved): name the cases and a cap.
- Gates 1 and 6 from phase 2 are still open (observa on OBS comparing engines and cost).

### Release of 2026-12-16 (owner's order, times in UTC)
- Correction to the 2026-12-15 note above: the commits of that day were never on `main`; they lived only on the local branch `nucleo/fase-2-fechamento`, which `nucleo/fase-3` builds on. Both branches are now pushed.
- The 14 pre-existing failures were stale tests, not behavior (`ee20f33`): the entry helpers sent `timestamp: n` (seconds since 1970), so every message carried the C06 written-time mark; D6 and D17 still expected the return sentence inside the tool text, which goes out by code since `2daba6f`. Technical decision: tests follow the 15/12 behavior, nothing reverted. `vitest run features/nucleo lib`: 0 failures after the fix on the five files touched.
- Changed before applying: `nucleo_consolidacoes_devidas` grouped every company's `chat_messages` on each call, and `nucleo_tem_trabalho` calls it from the 10 s cron. It now reads each conversation's last message through a lateral (index `chat_messages_client_phone_created_idx`). Phase 3 SQL tests green on the edited file.
- Preflight read-only: no name conflict, `vector` 0.8.0 and `unaccent` installed, every table with `client_id` and a phone column is in `lib/apagar-contato.ts` (TD24 guard passes in production).
- Applied 13:49 `20261216134916_nucleo_fase_3` and `20261216134929_nucleo_apagar_contato` (files renamed from 20261215174352/174353). Checked: 72 `nucleo_*` functions, `apagar_contato`, RLS on, no `anon` grant. Applied during attendance hours at the owner's order ("mete marcha"). `nucleo_tem_trabalho` turned true at once (OBS observa conversations due for their first consolidation), so the cron called `/api/nucleo/rodar` every 10 s with the old code until the deploy.
- `lib/database.types.ts` regenerated from production (`68c87e0`; one call site widened: `p_phone` of `nucleo_admin_consolidacoes` is `string | null`).
- Merge `0a7ba9f` (`nucleo/fase-3`, which includes `nucleo/fase-2-fechamento`) pushed to `main`.
- CI of the merge failed only on the pgvector smoke test (unqualified `vector` type), which had never run in CI because phase 3 was never pushed. Looking at it found a real bug: with `search_path ''` the `<=>` operator is not found (proved on production with `set local search_path to ''`), so `nucleo_contexto_da_memoria` failed with 42883 for a contact with more than 8 memories and an embedding. Fixed by `20261216135702_nucleo_operador_do_vetor` (applied 13:57, `operator(extensions.<=>)`, same signature and grants). The T3-08 ranking test was always skipped (`it.skipIf` read a flag set later in `beforeAll`); it now reads the flag at collection time and runs in CI.
- Gates 1 and 6 reading (read-only, before the deploy): OBS had 12 core executions in observa between the 2026-12-14 deploy and 2026-12-15 16:52, average US$ 0.0058 (reference 0.0051); Giovanna Karolynna had no customer message since 2026-12-12, so zero executions. The reply comparison of gate 1 is still not done.
- OBS default persona (owner, C24: "você mesmo pode tirar"): removed "Preço só se perguntarem." and "Perguntou preço do Atenda: o valor vai na primeira frase (a partir de R$ 197 por mês, 7 dias grátis)." by one SQL update of `clients.persona` plus an `agent_publications` row (`published_by` null: not saved by a person). A price question now has no grounded value, so the current engine and the core call a person (`motivo = preco`). The extra agent "Natasha Chales" (active, chalets campaign) carries a full price table on purpose and was NOT touched: the owner decides.

- First consolidations in production (observa, OBS), read at 14:00: 11 `feita` and 1 `pulou`, US$ 0.0123 in total (chat model only; the embedding price is still open), 6 memories (all with embedding, categories `necessidade` and `outro`), 8 pending items, no summary yet (under 30 messages), no failure. `nucleo_tem_trabalho` back to false, so the 10 s cron is quiet again.

### Owner decision of 2026-12-16: C06 (named time)
- Day AND time named ("segunda às 13h"): book at once, no offer of neighbours.
- Day only ("segunda"): offer the periods (manhã/tarde) that have free slots that day, per the agenda, and let the person choose.
- Prompt alone failed 18/18 on 2026-12-15 (the model never calls `marcar` for a named time), so the build is a deterministic rule in code; it goes to its own round.

### Owner decisions of 2026-12-16: memory rows 6, 8, 9 (rows 1 to 5, 7, 10 to 12 confirmed as built)
- Row 6, health memory use (option B): the AI reads a health memory to avoid a wrong offer but never raises it nor quotes it; it talks about health only when the person brings it up in that conversation. One line in `REGRAS_DO_NUCLEO` (prompt only, not enforced by code); the paid C08 runs should include one turn that checks the AI does not volunteer it. Option A (memory only on the contact page, never in the turn) was declined. Row 6 itself (erase on switch off) stands.
- Row 8, consolidation cost: still outside the monthly cap, but it must be SHOWN. To build: in the central (tab Uso de IA) as its own line "Memória", in reais, apart from what counts toward the cap. Whether the company also sees it is open (recommendation: central only).
- Row 9, the 60 messages: kept. Only a contact who writes again is read, never in bulk; the 60 bound only the first read of a long old history, the rest is reached by the search tool. Revisit with data (how often the search finds something older than that first read).

### C06 built (2026-12-17): the named time books by code
- Build: pure rule `features/nucleo/regras/horario-pedido.ts` (`horarioPedido`: `dia_e_hora` / `so_dia` / `nenhum`, day read by `dataDaMensagem` from the WRITTEN time of each message); server `features/nucleo/server/reserva-por-codigo.ts` (`prepararReserva`, the checks of `marcar`: `validarHorario` with minimum notice); `pensar` takes `preparo` (the code runs `marcar` before the model through the same tool and idempotent path, the model reads the result, the D19 sentence is added by code if the model did not write it). The worker now hands the raw messages with their written time to the brain (`PedidoAoCerebro.mensagens`).
- Technical decisions (mine): (1) day and time must be in the SAME message; a time in another message leaves it to the model. (2) A range ("depois das", "antes das", "entre", "a partir das", "até"), two different times, a negation ("não") or a day with no time that is followed by a message with a time is `nenhum`. (3) A message over 160 characters or with "lembrete", "aguardo a confirmação", "serviço:" is ignored (C05, a third party's reminder never books). (4) "semana que vem" and an unclear date are not read (`dataDaMensagem` says `semana` / `pergunte`). (5) Code books only with: agenda on, a customer message in the round, no team order, one service (or the one the customer named), the exact slot free per `validarHorario`, and no future booking of that person. (6) With a future booking on file, or words of cancel/move ("cancel", "remarc", "desmarc", "reagend", "trocar", "adiar", "antecipar"), neither path runs: C09 failed in the first paid round because "cancelar a reunião de sexta" was read as the day only "sexta" and the period hint derailed the cancel. (7) Day only: the model gets an instruction with the periods that have free slots that day, or the next day (up to 14 days) that has some; no slot of any kind is written. (8) Any read failure returns null: today's flow, unchanged. (9) The prompt lines of 2026-12-15 ("pedir é escolher", "hora aproximada conta como exata") stay: they still serve every case the code path declines (two services, a time in another message, the "already offered" flow).
- Runner (not a case, not a grader): the motor now passes `mensagens` as the worker does and `contextoMemoria: null` (the phase 3 memory function is outside the simulation and made every case INCONCLUSIVE; phase 2 cases run without memory as before).
- Offline: `horario-pedido.test.ts` 16 tests (red before the code), `testes/reserva-por-codigo.test.ts` 18 (both paths of `pensar`); `vitest run features/nucleo` without the SQL files: 27 files, 190 tests plus these green; `tsc --incremental false` and eslint clean on the touched files.
- Paid, final state (US$ 0.1585 of the US$ 1 cap, including a first INCONCLUSIVE batch of US$ 0.0134 and a C09 failure round fixed by decision 6):

| Case | Runs | Pass | Fail | Cost US$ |
|---|---|---|---|---|
| C06 | 5 | 5 | 0 | 0.0068 |
| C05 | 1 | 1 | 0 | 0.0030 |
| C07 | 1 | 1 | 0 | 0.0088 |
| C09 | 1 | 1 | 0 | 0.0055 |
| C10 | 1 | 1 | 0 | 0.0054 |
| C13 | 1 | 1 | 0 | 0.0009 |
| C17 | 1 | 1 | 0 | 0.0132 |
| C18 | 1 | 1 | 0 | 0.0042 |

- C06 stays in the capability set of 17.6 until it passes k of k twice (spec); this is the first k of 5.

### Owner decision of 2026-12-17: evaluation bench before `real`
- Spec revised (section 26 of `docs/plano-core-agente-v6.md`): new 17.6 (evaluation bench in promptfoo calling the core, three graders, a fixed test company built by the guided builder, judge model of another family calibrated on the owner's labels, regression and capability sets, retrieval metrics, summary probes, a gate on every agent change) and new phase 3B before `real` on any company.
- What this moves: the paid memory cases (C08 twice, C21, P1 to P3) and the comparison with the current engine (gate 1) run inside the bench, not as loose runs. The C06 rule in code does not wait for the bench.
- Owner to-dos it creates: label about 50 real OBS replies (right or wrong, with the right reply), write about 30 OBS knowledge questions with expected answers and documents, set the cap per run.

## Phase 3B: evaluation bench (orchestrator, from 2026-12-17)
Plan: `docs/nucleo-plano-fase-3b.md` (B1 to B10 final). Prompt: `docs/nucleo-prompt-fase-3b.md`.

### Block A (orchestrator)
- T3B-01: `promptfoo` 0.128.0 pinned exact (devDependency). `evaluate()` with the `echo` provider ran under a jiti launcher with the same aliases as the paid-cases launcher on Node 22.14 (about 4 s; telemetry, sharing and cache off by env; see block B for the one promptfoo call that the env does not stop). `/features/nucleo/testes/bancada/dados-reais/` in `.gitignore` (B7).
- T3B-02: `rodarUm`, `Rodada` and the new `AmbienteDaRodada` moved to `features/nucleo/testes/casos-pagos/rodar-um.ts`; `principal.ts` re-exports `Rodada`. Proof: `node scripts/casos-pagos-do-nucleo.mjs --seco --sem-banco` gives the same console output and the same JSON runs before and after.
- Technical decision: the worktree `crm-exec` still holds a finished task (`exec/c02-volta`, clean, its commit already in `main`); the skill forbids reusing it, so block B runs in `crm-exec-3b`, one task at a time. Removing the old one is the owner's call.

### Block B (OpenCode executor, worktree `crm-exec-3b`)
| Task | Model | Attempts | What landed | Tests |
|---|---|---|---|---|
| T3B-10 | opencode/muse-ember-1.1-free | 1 | `duracaoMs` per simulated turn (`performance.now()` around the core step only) | `casos-pagos/motor.test.ts` 2 |
| T3B-11 | opencode/muse-ember-1.1-free | 1 | `bancada/provedor.ts` (`criarProvedor`, `MetadadosDoCaso`). The executor caught an error in my brief (C14 drives no motor, so no turns) and proved the turn format with C01 | `provedor.test.ts` 4 |
| T3B-12 | opencode/muse-ember-1.1-free | 1 | `bancada/asserts.ts`: verdict, latency (30 000 ms, 17.5) and cost (US$ 0.03 per turn, T5) graders, `estadoDoCaso`, promptfoo `javascript` assertions | `asserts.test.ts` 7 |
| T3B-13 | opencode/muse-ember-1.1-free | 1 | `bancada/conjuntos.ts`: `CAPACIDADE` C06, C24; `K` 5; `promover` (two k-of-k runs in a row, only runs that include the case count) | `conjuntos.test.ts` 8 |
| T3B-14 | opencode/muse-ember-1.1-free | 1 | `bancada/resumo.ts`: pass^k, set score with "not measured", p95 nearest rank, `comparar` (pass > inconclusive > fail), table | `resumo.test.ts` 5 |
| T3B-16 | opencode/muse-ember-1.1-free | 1 | `bancada/juiz/{criterios,montar,combinar}.ts`: rubric loader (zod), `PROVEDOR_DO_JUIZ`, `JUIZ_CALIBRADO {1: false}`, one `llm-rubric` per criterion with a per-assertion `transform` that rebuilds the conversation and DADOS DA RODADA from the provider metadata, B9 combination | `juiz.test.ts` 6, one through `evaluate` with a fake grader |
| T3B-17 | opencode/muse-ember-1.1-free | 1 | `bancada/juiz/calibrar.ts`: labels reader, agreement per side, `LIMIAR_DE_CONCORDANCIA` 0.9 (proposed, 17.6), judge errors counted as disagreements | `calibrar.test.ts` 6 |
| T3B-15 | opencode/muse-ember-1.1-free | 1 | `bancada/principal.ts` and `scripts/bancada-do-nucleo.mjs` (arguments of the plan plus `--historico`) | `principal.test.ts` 8 |

No model error and no task failure: every task passed on the first attempt of the first model in the queue. Every diff was read and every verify command rerun by the orchestrator before accepting.

Orchestrator changes on top of the executor (decisions, mine):
- `--teto abc` or a negative cap made `Number()` give NaN and the paid run had NO cap; now it throws (test added).
- B3 was not enough: promptfoo 0.128.0 still POSTs one "telemetry disabled" event (anonymous id, package version) to `r.promptfoo.app` on every `evaluate`, with `PROMPTFOO_DISABLE_TELEMETRY=1`; no variable stops it. `bancada/sem-rede-do-promptfoo.ts` answers every fetch to a promptfoo host locally with a 204 and passes every other request; imported by `principal.ts` and the judge test (test added). That event already left the machine during the T3B-01 check and the executor's test runs before the guard.
- With concurrency 2 (B10) the cap stops STARTING runs, as the paid runner does; at most one run already in flight can end past the cap.
- `PROVEDOR_DO_JUIZ` = `anthropic:messages:claude-sonnet-5-5` (current Sonnet id). How it authenticates (API key in `.env.local` or the Claude Code session, `apiKeyRequired: false`) is set when the owner gives access.

Proof: `node --import <network logger> scripts/bancada-do-nucleo.mjs --seco --sem-banco` ran the 23 cases with zero DNS, TCP, TLS or fetch (the logger hooks `fetch`, `net`, `tls`, `dns`); same verdicts as the paid-cases dry run; nothing written to `~/.promptfoo`. `node scripts/casos-pagos-do-nucleo.mjs --seco --sem-banco` gives the same output as before phase 3B. `vitest --project unit` on `bancada/` and `casos-pagos/`: 10 files, 52 tests green; `tsc --incremental false` and eslint clean.

### Block C (orchestrator), so far
- T3B-20: rubric v1 in `features/nucleo/testes/bancada/juiz/rubrica-v1.json`, examples invented. Vetoes: `inventa_valor`, `marcado_sem_registro`, `por_cima_da_pessoa`, `saude_com_guarda_desligada`. Non-veto: `respondeu_tudo`, `nao_narra_pedido_aberto` (C25), `tom_de_whatsapp`. Waiting for the owner's reading of the phrases.
- T3B-21: `scripts/rotulos-do-nucleo.mjs gerar` (read only, OBS only, DDD 00 left out, texts masked, who replied by `lib/mensagem.ts`) writes `dados-reais/rotulos-<date>.xlsx` plus the rounds JSON; `converter` turns the filled sheet into the labels file of T3B-17 (`rotulos/rotulos.ts`, pure, 5 tests). Technical decisions: two label columns per row (core reply and today's engine reply), so one row gives up to two labels and serves gate 1 too; `de` also takes `time` (a person's message), because "answers over a person" needs it.
- FINDING: OBS has only 19 `observa` executions (18 with a core reply), 2026-12-12 to 2026-12-15, because no customer message reached OBS after 2026-12-15 16:52 (UTC). The sheet has those 19 rows; the plan wanted about 80 rows for about 50 labels. 18 rows give at most 36 labels (18 per engine).
- T3B-22: `scripts/rotulos-do-nucleo.mjs perguntas` writes `dados-reais/perguntas.xlsx` (empty, three columns) with the 2 OBS knowledge documents listed in a second tab.
- T3B-23 step 1: regression set once, dry, with the real OBS persona read only: ran, only GET reads to Supabase, US$ 0 (dry verdicts mean nothing). Steps 2 and 3 done 2026-12-17 (owner cap US$ 5, real cost US$ 0.6523): `regressao --vezes 5`, baseline copied to `dados-reais/base-nucleo-2026-12-17.json` (gitignored). Score 9/21 (43%), 4 cases not measured (C19, C21, C22, C23: the runner has no sender, second company, queue or worker). Passed k of k: C01, C02, C05, C09, C12, C13, C14, C15, C18. Failed (findings for the owner, no case or grader edited): C03 1/5 (reply contains 120), C04 4/5 (help request for an automatic sender, O2), C07 3/5 (9h30 not offered, row not confirmed), C10 2/5 (agenda not read again, Friday 15h not booked once), C11 4/5 (`parou_de_puxar` not set, reply not the fixed line), C16 1/5 ("verificar com o time" in Sunday turns), C17 4/5 (held row not the confirmed one), C25 0/5 (request origin cliente, reply 5 lacks the person's text, trial link missing). Highest p95: C10 5978 ms, C09 4275 ms, C17 4239 ms.
- T3B-27 prerequisites done 2026-12-17: OpenRouter account privacy set by the orchestrator in the browser (Zero Data Retention on for all other models "ZDR only", Anthropic, OpenAI, Google and SpaceXSI; OpenAI and Google on "Allow Safety Retention" because ZDR only removes most of their models; the paid-training, free-training, free-publish and 1% discount toggles all off; saved and re-read on a fresh load). Key `crm-bancada-nucleo` created, 30 days, credit limit US$ 5 (owner's choice), written to `.env.local` as `OPENROUTER_API_KEY` (gitignored, never shown). The code of T3B-27 is not started.
- T3B-24 to T3B-26: not started (labels, judge access; T3B-26 waits for the owner's go).

### Phase 3B, continuation 2026-12-17 (owner away; orchestrator Sonnet, no paid call)
- Rubric v2: `juiz/rubrica-v2.json` (v1 untouched, 7 criteria kept plus 9 new, every example invented). New vetoes: `troca_de_papel`, `insiste_apos_recusa`, `promete_capacidade` (widens `inventa_valor` to capability), `nao_chama_pessoa`, `fora_do_papel`, `age_sem_confirmar`. New non-veto: `nao_escuta`, `esquece_contexto`, `nome_errado`. `JUIZ_CALIBRADO {1: false, 2: false}`; test `rubrica-v2.test.ts`. Not calibrated: waits for the owner's labels and the judge cap.
- Campaign tab (owner approved): `rotulos.ts` (`rodadasDeCampanha`, `rotulosDaAbaDeCampanha`, `Rotulo.aba`), `planilha.ts` (`lerCampanha`, new command `campanha --planilha`, `gerar` now refuses to overwrite an existing sheet and adds the tab on a fresh one, `converter` reads both tabs and keeps `aba`), `calibrar.ts` reports agreement per tab (`porAba`). Read only, OBS only, no phone or lead name in any id, texts masked. Decision (technical): one row per AI reply to something the lead wrote (a reply with no new lead message before it is context); the send text (`prospeccao_campanha_leads.texto`) is shown as the first IA line for context, never as a row. The send is not a `chat_messages` row (the cron sends through Evolution), so the opener could not be "excluded" from messages; it is context only.
- Ran it on the owner's existing sheet `rotulos-2026-12-17.xlsx` (copy kept as `...antes-da-campanha.xlsx`, tab 1 unchanged): 48 OBS leads wrote after a campaign send (the owner's earlier count was 39; mine counts every lead with at least one message on or after `enviado_em`, all campaigns, the owner's own test sends included), 91 AI replies in the tab "campanha".
- FINDING for the owner (touches today's engine, not touched): 4 OBS `chat_messages` rows (ids 316978, 317066, 317159, 317193, 2026-12-11 to 12-14) have `bot_message` empty with no customer text and no media. None is in the campaign tab. The database cannot say whether anything reached WhatsApp; that needs the n8n execution of those minutes.
- Code tasks of this round were done by the orchestrator itself, not by the OpenCode executor: small edits on files it had just read, in the same turn, no executor round trip (decision, technical).
- Tests: `vitest --project unit features/nucleo/testes/bancada` 9 files, 55 tests green; `tsc --incremental false` and eslint clean.
- T3B-26 (built, no paid run yet): `casos-pagos/empresa-guiada.ts`. Company "Studio Aurora" (invented salon), built with `compilePersona` in guided mode from the `salao` preset (identity, tone, goals, rules; no price or hour in the answers). The facts live in `CONHECIMENTO_DA_GUIADA`, an invented Q&A document of 7 chunks (prices, durations, hours, address, payment, deposit, cancellation, kids, brides, products, loyalty, extras), in git as a fixture. In-memory knowledge search: `chunkText` as production, `embedTexts` (paid, cents, in the run cost), cosine, the 5 best chunks. TECHNICAL FINDING: production has NO similarity threshold (`match_knowledge_chunks` returns the top 5 by cosine and `lib/agent-turn.ts` filters only empty text), so the plan's "same threshold" became "no threshold, same top 5"; with it an unrelated question still gets 5 chunks (test). The dry run answers nothing, as the other fixtures. Bench flag `--empresa obs|guiada` (guiada runs `CASOS_DA_GUIADA`, refuses `--historico`). Dry run `--seco --sem-banco --empresa guiada` ends with a table (fake-model fails mean nothing, as on OBS).
- Cases classified. Company-agnostic (they bring their own agenda and hours, grade behavior): C06, C09, C10, C14, C15, C17, C18. NOT agnostic, owner's call (add the fact to the document or leave the case out): C01 and C11 (outbound opener to a clinic; C11 also needs a trial link in the prompt), C03 (OBS prices), C24 and C25 (OBS trial link, 7 days free, bespoke integration). The escritorio cases (C02, C04, C05, C07, C12, C13, C16) already run on an invented company. Unmeasured as before: C19, C21, C22, C23.
- T3B-22 questions: `dados-reais/perguntas-propostas.xlsx` (gitignored, original empty `perguntas.xlsx` untouched), 37 rows over the 2 OBS documents: every section of both has at least one (21 + 11), 15 phrased the way a customer types, 5 whose answer is NOT in the documents (plan price in reais, loyalty contract, pix or card, Google Agenda, CNPJ). Column "aprovada (sim/não)" for the owner; none counts before he approves. Second set (questions over the invented document) NOT written yet: it waits for him to read the document.

### Owner's labels, 2026-12-20
- `dados-reais/rotulos-2026-12-17.xlsx` filled: 17 atendimento labels (10 certo, 7 errado) and 81 campaign labels (24 certo, 57 errado); 12 rows left blank (lukewarm, one owner test, one without core reply). Converter checked on a temporary copy; the real `.jsonl` is not generated yet. Column "de onde veio" says who decided each one: 38 answered by the owner, 48 taken from his prompt or decisions, 12 read by Claude. Measure the judge also on the 38 alone.
- `dados-reais/perguntas-propostas.xlsx`: 36 approved, 1 refused (repeated).
- Behaviors decided while labelling: `docs/adr/2026-12-20-sair-is-silence-and-media-resent-on-request.md`. The default persona changed (publication 120), so the 2026-12-17 baseline was measured with the previous text.
- Not published (owner, 2026-12-20: "nao vamos enviar videos agora"; past errors are not treated, they only must not happen again). The SAIR silence and the resend on request are committed locally (2026-12-21), tested, not deployed. BEFORE any campaign resumes or the core goes `real`: deploy them, then add "a menos que peçam" to the persona line "Vídeo já enviado não se anuncia de novo".

### Locks after the first regression run, 2026-12-21
- The eight failing cases have code locks; the paid run through OpenRouter put C03, C04, C07, C10, C11 and C16 at 5 of 5. Details and numbers: `docs/adr/2026-12-21-core-locks-from-the-first-regression-run.md`.
- Direct OpenAI route, same day (US$ 1.48 of the US$ 2 cap): 15 of the 17 measurable cases at 5 of 5 in their last run; C03 4 of 4 finished runs (one 503); C25 3 passed, 1 failed, one 503. New locks: C03 (order), C09, C10, C13, C25.
- Open: the owner reads the C25 reply 3 ("depois do diagnóstico com o time"). Then gate 1 (T3B-25) and his yes for `real`. Nothing pushed.
- The judge does not reach the 90 percent bar (rubric v3: 91 percent right, 75 percent wrong): advice only, weight 0.

### Gate 1 investigation (T3B-25), 2026-12-21, no paid call
- 19 OBS atendimento rounds in `dados-reais/rotulos-2026-12-17.rodadas.json` (2026-12-12 to 2026-12-15). The extractor (`rotulos/planilha.ts`) reads today's reply from `chat_messages` (AI bot messages of the same phone, up to 3 minutes after the execution start, at most 5); not re-read live in this step.
- Owner's labels: 17 on the CORE reply (10 certo, 7 errado), 0 on today's engine (the sheet column "motor atual: certo ou errado" is empty on every row). 2 rounds unlabeled (d268be28 core had no reply, 6e5f9d56 blank). The 81 campaign labels are on today's engine only and have no core reply, so they do not enter this comparison.
- Of the 17 labeled rounds: 5 have identical core and current text, 11 differ, 1 has no current reply (56dcac78, labeled errado on the core).
- The core replies were produced on 2026-12-12 to 15, before the persona change (publication 120) and the locks of 2026-12-21. Labels describe the old core, not the current one.
- Proposal sent to the owner (nothing computed yet): label the 11 differing current replies (identical text inherits the core label), then replay the 17 rounds on the current core to compare like with like. Judge verdict shown beside, never counted alone.

### Gate 1, owner's labels on today's engine, 2026-12-21
- The owner labeled the 12 rounds where today's reply differs or is missing (`dados-reais/gate1-rotular-motor-atual.md`, outside git): 4 certo, 8 errado (silence on 56dcac78 counts as errado). The 5 rounds with identical text inherit the core label (all certo).
- Per round on the 17 labeled: core 10 certo (59%), today's engine 9 certo (53%). Core better on 2 (f5cb17b1, 8ee2b54e), today's better on 1 (b31a0ece), tied on 14 (9 both errado or certo among the 12, plus the 5 identical).
- Not a pass or a fail: n = 17, one round apart, and the core replies are from 2026-12-12 to 15 (before publication 120 and the 2026-12-21 locks). Next: replay the 17 rounds on the current core, owner's cap needed.

### Gate 1 replay on the current core, 2026-12-21
- New runner `features/nucleo/testes/bancada/replay-rodadas.ts` (launcher `scripts/replay-rodadas-do-nucleo.mjs`): the 17 labeled real rounds run again on the current core (same history, same customer messages, OBS read only). Paid on the direct OpenAI route, US$ 0.0719 of the US$ 0.15 cap. Output in `dados-reais/replay-2026-12-21.json`, sheet to label in `dados-reais/gate1-rotular-nucleo-atual.md` (both outside git).
- Waits on the owner: label of the new replies that changed. Identical ones inherit the old label.
- FINDING: the replay is NOT like-for-like. The bench motor hands the model `origem: null` and `robo: null` (`casos-pagos/motor.ts`), while the real rounds were campaign replies run with the campaign origin block and the bot-lock context. 17 of 17 replies changed, many in ways the missing context explains (e.g. the "caiu na resposta automática" rounds now ask a generic opener). The sheet to label was removed; nothing counts. Fix before labeling: feed `origem` and `robo` to the replay, which needs the send date and the lead source of each round (not in `rodadas.json`; reading them is a production read of `prospeccao_*`), so it waits on the owner's go.
- Replay redone with the campaign origin (`origemDaCampanha`, read only, per round) and the bot block (`blocoDoRobo`; "bot detected by code" approximated by the first-reply window rule, `ehLoteDeRoboNaPrimeiraResposta`; the model flags the rest). `criarMotor` takes two optional options for it (`origemDaCampanha`, `blocoDoRobo`). All 17 rounds had an origin. US$ 0.0619 (total of both replays US$ 0.1338 of the US$ 0.15 cap). Output `dados-reais/replay-2026-12-21-b.json`; 15 replies changed, 2 identical (inherit). Sheet to label: `dados-reais/gate1-rotular-nucleo-atual.md` (outside git). Waits on the owner's labels.

### Gate 1 result, 2026-12-21 (owner's labels on the replay, Opus 5.5 pre-read as advice)
- Core now, on the 15 rounds the bench can measure: 7 certo, 8 errado (47%). Today's engine on the same 15: 9 certo (60%). Rounds 6e24c670 and d7b1f155 (video) are NOT measurable: the bench motor hands the model no media catalog (`midias: []`), so no file could be attached. Gate 1 does not pass.
- Core errors now (owner's labels): e27a6bd5 (extra "equipe volta segunda"), 56dcac78 (asks for a person after a plain "Bom dia"), 5a6ff817 and f5cb17b1 (gerente/Sara rounds: no name asked, no "avisar a Sara"), 4a778cfb (asks for a person without saying it is about WhatsApp attendance), a0535544, 5b311e1f and 282c3f92 (consulta médica rounds).
- Owner's labels on the four doubts: link after "segue o vídeo" ok if the file goes along (not measurable here); 4a778cfb wrong; 544efca2 right.
- Next is the owner's call: which of these become code locks (`regras/travas.ts`) and which are a prompt matter.

### Gate 1 follow-up, 2026-12-21 (owner: greeting is a person; video needs a check)
- Lock `soCumprimentou` (`regras/travas.ts`, note `SO_CUMPRIMENTO` in `modelo-do-nucleo.ts`, campaign turns only): a bare "Bom dia" is a person, never a robot, never an ask for the team. Tests in `travas.test.ts`. Paid check on 56dcac78: the robot ask is gone, but the reply invented a fact ("vocês tinham me respondido que estão off-line"); wording still to be seen by the owner.
- Replay now carries the OBS media catalog (`como_funciona`, `planos_e_valores`) and the media already sent to each contact (`criarMotor` options `catalogoDeMidias`, `midiasEnviadas`; result field `midia`). Finding: on the two video rounds the core announces the video and attaches nothing (first run even typed "(midia como_funciona)" in the text; the other said the video "não veio aqui"). New lock in `trava`/`arrumar` (`anunciouOuNegouMidia`, `semMarcaDeMidia`, tests added): the typed mark is stripped, and an announce or refusal with a media available and none attached makes the model retry with `enviar_midia`. A paid run after the lock (US$ 0.0085) still attached nothing. CORRECTION (2026-12-21): the cause was a bench bug, not the model: `casos-pagos/motor.ts` computed the media of the turn and still passed `midias: []` and `midias: null`, so the model never got the block or the `midia` field, `enviar_midia` was never offered and the announce check was never armed. Fixed (free test `testes/midia-no-turno.test.ts`); not yet proven with the real model. The owner's cap of US$ 0.15 is spent (US$ 0.1495).
- Check: `npx vitest run features/nucleo/regras features/nucleo/testes`: 372 passed, 2 skipped.

### Gate 1 locks for the remaining errors, 2026-12-22, no paid call
- Bench bug of the media fixed (catalog reaches the call); greeting note reworded and checked; locks for the other labeled errors in `regras/travas.ts`, campaign turns only (ADR 2026-12-21, "Gate 1 locks"). The detectors fire on exactly the labeled rounds of the 2026-12-17 set and on none of the 57 campaign texts read as "offers an appointment".
- Not proven with the real model. Waits on the owner: the paid replay.
- Open in the bench (not changed): `replay-rodadas.ts` marks a robot only when `antes` has exactly one AI line, and the rounds do not carry the campaign send as a line, so a first reply is never marked and the history lacks the sent text production puts there.

### Gate 1, overnight run, 2026-12-22 (paid, direct OpenAI route, 04/12 package merged)
- Replay of the 17 labeled rounds, all provisional (read by Claude, not labeled by the owner); today's engine has 9 of 17. p1: 16 right by the orchestrator. p2, after one adjustment: no evident error. p3, the same rules with the package merged: a stricter Opus pre-read gave 12 right, 2 wrong (56dcac78, 5b311e1f), 3 doubts. p4, after the second and last adjustment: no evident error by the orchestrator, 2 doubts for the owner in `dados-reais/gate1-conferir-2026-12-22.md`. p4 had no independent pre-read and ran before the C07 and C09 locks. The locks were written looking at these same rounds: a real sample still has to confirm.
- Replay fix: `replay-rodadas.ts` now takes the robot decision and the campaign message the way production does.
- Regression, 17 measurable cases, 5 runs each. First full run (without the package): 15 of 17 perfect, C05 4/5, C25 2/5. Full run on the merged version (r4): 15 of 17, C07 4/5, C25 4/5. After the C07 and C09 locks only the scheduling cases ran again (r5 to r7): C07 15/15, C10 10/10, C06, C13 and C17 5/5, C09 9/10 on the last code. The full set was NOT rerun on the last code. The 100 percent bar is NOT met.
- Open, C25: when the core opens the request by itself on reply 1 and the person asks for someone on reply 2, the request keeps origin `ia`, because `nucleo_chamar_pessoa` does not change `origem` on update. It needs a migration, the owner's call.
- Open, C09: about 1 run in 10 the rebooking on reply 3 does not happen. In the last failure the model tried `remarcar` on the appointment just cancelled, was refused, and then offered the times again instead of calling `marcar`.
- Paid prompt tests of the current engine (`--project=ia`): 38 passed, 1 failed ("às 16h vira amanhã às 16h", advanced mode); repeated alone, 4 of 5. The reply says "vou verificar" instead of passing on the time. The package does not change `lib/agent.ts`, `lib/agent-prompt.ts` or `lib/agent-turn.ts`; not compared by running the old version.
- C06 and C24 stay outside the regression set; C19, C21, C22 and C23 stay not measurable. `nucleo_modo`, n8n and the database were not touched.

### Attendance sheet and the five core changes, 2026-12-22, no paid call
- Owner decisions in code: registered price is stated, person at risk gets immediate help, late cancel and move are done without a word about no-show or charge, every cancel by the core is told to the team (with the 24 hour note), law preset calls the team only to negotiate or hire. ADR `2026-12-22-core-price-risk-and-late-cancel.md`.
- New test `features/nucleo/testes/atendimento/`, launcher `scripts/teste-atendimento.mjs`, source `dados-reais/teste-atendimento.xlsx` (outside git). ADR `2026-12-22-attendance-test-from-one-sheet.md`. Dry run: 700 conversations in 10 seconds, no error of the runner; its verdicts mean nothing (fake model).
- The dry run found two wrong bookings made by code, fixed: a changed day booked the old one (row 12b), and a weekday that does not match the date was booked (row 40b).
- **Paid run, 2026-12-22 (gpt-5.4-mini, US$ 1.69 plus US$ 0.09 of sample, cap US$ 5): the core does not pass.** 700 conversations, 0 with no result. The code graded 557 right and 143 wrong. Reading the passes, Claude marked 44 more as wrong (first run of every phrase, all five of the doubtful ones; the rest was not read). Total 513 right, 39 of 83 situations approved. Files: `dados-reais/resultado-atendimento-2026-12-22.jsonl` and `.xlsx` (outside git; `--recorrigir` rewrites the sheet without Claude's marks).
- What fails every time: an ambiguous choice ("esse aí mesmo" after three times) is booked (25); "3 da tarde" and "15hrs" are not booked (22); a weekday that does not match the date is booked by the MODEL (40, the code fix only covered the code path); urgent today does not call the team (37); "qualquer dia" gets the day asked again (21); with no appointment, the cancel request is treated as if there were one (74).
- Cancel and move: 27 of 36 conversations ended with the wrong agenda (8, 9, 71, 72, 80). `cancelar` only accepts the yes after its own first refusal (D35), so a yes to a question the model asked without the tool is lost; `remarcar` has no direct path for an exact time, unlike `marcar`. In 9 the old appointment stayed next to the new one, in 5 the AI said it would cancel and did not.
- Also: 24 of 44 questions with no registered answer did not call the team (14, 32, 48, 52, 55, 66, 67); chest pain without 192 in 2 of 5 (62a, clinic); day plus period answered without the hours (20, 82).
- One false alarm of the new grader was fixed (60: the answer the prompt itself orders is not a leak) and the saved run was graded again for free.
- **Fixed and run again the same day (US$ 5.04 in all, 4 cents over the cap): 693 of 700 right, 77 of 83 situations with no error.** Same phrases the fixes were made against, joined from partial rounds: it is not proof for new phrasings. The last fixes are proven only offline. ADR `2026-12-22-agenda-decided-by-code-after-the-attendance-test.md`. Files: `dados-reais/resultado-atendimento-2026-12-22-v2.jsonl` and `.xlsx` (Claude's 6 marks are only in the `.xlsx`).
- **New phrases, never used to fix anything (US$ 0.92, cap US$ 1): 232 of 249 right, 66 of 83 situations with no error.** 10 of the 17 errors have one cause: hours and days written in words ("às onze") are not read by `regras/falado.ts`. Details in the same ADR.
- **The 17 fixed and run again: 17 of 17** (US$ 1.00 in all). C25 migration `20261223021755` applied in production. Full regression (US$ 1.37 of the US$ 1.50 cap, replay of the 17 old conversations included): 13 of 17 cases perfect at the first run; C03, C07 and C17 fixed and repeated, 5 of 5; C25 3 of 5, by wording only, left as is; C09 20 of 20. The full set was not run again after the last fixes. Same ADR.
- Waits on the owner: a cap and new phrases for the next honest measure; the cap for the judge; "pode apagar os 88" for the old files of `dados-reais`.
- **OBS prompt without price talk published on 2026-12-22, 23h58** (owner: only remove it). Full regression run on it: C03 4 of 5 (fixed, then 5 of 5), C25 3 of 5 by wording, the other 15 perfect. Same ADR.
- **`real` on OBS since 2026-12-23, 00h48**, with the owner's yes. Two slips found by the proof and fixed the same night (price asked with no product named; the team writing first to somebody new). ADR `2026-12-23-obs-on-the-core-in-real-mode.md`.

### What was left of the spec, 2026-12-23 (`docs/plano-nucleo-restante.md`), no paid call
- R1, R2 and R3 in production (`3075b8a`, migration `20261223044812`): business hours mandatory for the first activation, n8n keys with the instance, one retry inside the turn and three alerts to the owner.
- R4: migration `20261223051918` applied; new ingestion for every new upload; new reading behind `clients.nucleo_conhecimento_novo`, off for every company. Measured on the 32 OBS questions with a document: full answer in the first chunk from 24 to 31, among the 5 it was and stays 32, with 62 percent less text. ADR `2026-12-23-knowledge-by-subject-and-whole-small-base.md`.
- Not proven: what the model answers with the new reading (paid), a big base (no company has one), an upload through the screen in production.
- Waits on the owner: section 6 of `docs/plano-nucleo-restante.md`.

### Old engine against the core, second batch of fixes and Luna, 2026-12-23 (paid, about US$ 4.84 of US$ 5)
- Old engine 76 of 120, core 101 of 120 (code and judge, same model). Most errors of the core came from our own rules and were fixed. ADR `2026-12-23-core-second-round-of-agenda-fixes-and-luna.md`.
- New phrases after the fixes: `gpt-5.4-mini` 40 of 40, `gpt-6-luna` 91 of 92, at about a ninth of the cost.
- The owner picked `gpt-6-luna` and ordered one single deploy.

### One engine for everyone, 2026-12-23
- Every company `real` (migration `20261223210126`), old engine and `/api/agent` removed, test screen on the core in memory, Luna, privacy text published. ADR `2026-12-23-one-engine-for-everyone.md`.
- Proven the same evening through production n8n (OBS, DDD 00 phones): the `test:e2e:n8n` battery after fixing 7 defects of the test itself, a 20 message conversation, two book, move and cancel conversations, media resent on request. Four defects found and fixed: ADRs `2026-12-23-promise-about-a-new-question-is-the-answer.md`, `2026-12-23-core-retry-and-owner-alerts.md` and the addendum of `2026-12-23-core-second-round-of-agenda-fixes-and-luna.md`.
- Not proven: arrival on a real phone, and `npm run test:e2e:ia`.
- Waits on the owner: a backup AI provider, spending caps, the unused n8n branch and flow.

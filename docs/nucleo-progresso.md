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
- Phase 0, test cases: `docs/nucleo-casos-de-teste.md`, 25 cases (C01 to C20 from the first version, 13 real and 7 invented; C21 to C25 added by the review of 2026-12-11, all invented), NOT approved yet. The review added a grading rule (PASS, FAIL, INCONCLUSIVE), the ten dimensions, a run record, a coverage matrix, the list of inconsistencies with the spec and the order to run. Open decisions are numbered O1 to O14 in the document (section "Decisions waiting for the owner").
- Owner answers Q1 to Q12 (2026-12-11), all approved and recorded: spec 25 item 8 (and 4, 5, 5.4, 5.8, 6.5, 10.3, 12.3, 12.4, 17.2, 18, 19 where each touches), plan section G (answers, plus a list left open), plan tables B and tasks. Q9: no mode button; going back is changing `clients.nucleo_modo` in the database (spec 18 item 4, 21 item 9). Left open by the answers: how the hourly ceiling tells the parts of one reply apart (Q4), whether the types tool and `concurrently` work as hoped (Q5, Q6), how the core recognizes "Atendimento finalizado" and the exact "Conversa marcada" wording (Q7), what the `/orientar` route returns to the browser before the worker executes (Q3).
- Phase 1 plan: `docs/nucleo-plano-fase-1.md` (code map, phase-1 scope table, tasks T0 to T15 in order, contradictions spec vs code, open values, owner answers Q1 to Q12). Questions answered; phase 1 not started.

## Findings of phase 0 the owner must see
1. **Messages lost without a trace (attendance bug, current engine).** 22 n8n executions failed since about 2026-11-28, all companies. The 4 opened have the same cause: a new contact sends two messages at the same instant, both executions create the lead, the second fails on the duplicate key before saving the message. Not saved, not answered, no request. One is OBS (execution 11544, 2026-12-11 20:35 UTC). 18 not opened. Breaks 21.1 today. Phase 0 only surveyed it; fixed in production by commit `f60b8b5` (`Cria Lead` with `onError: continueRegularOutput`), merged into `main` and `nucleo/fase-0` on 2026-12-12: `n8n/proposto/` starts from that file.
2. Response time target (17.5) is already met today on OBS from the end of the grouping wait (100% within 30 s); from the customer's last message only 59% within 30 s, the grouping wait dominates.
3. `lib/custo-ia.ts` `DERIVACAO_DO_LIMITE` assumes 6 turns per conversation and about 4,400 tokens per turn; measured about 2 turns and about 8,300 input tokens per turn.
4. Not measurable today: first part accepted by WhatsApp (only in n8n, about 14 days kept), transcription time, "became a customer", "solved", the three buttons, request origin (`cliente`/`falha` has no column).
5. Spec gaps found while mining the cases (each in the cases doc): message time not always stored (n8n writes `created_at = now` on the paused path, breaks 8.1 relative dates); 6.2 says other types are never saved, but with the AI paused there are 91 `other` rows and 479 audios without transcription; D5 return with audios never transcribed; `agenda_servicos` has no price column (10.2 "services and their prices"); D29 vs 10.2 step 3 count differs by one; no rule for a third media failure in a row, a "Silence." transcription, what the model sees of a sticker or contact, part 2 after part 1 unknown, the origin of a request under the minimum notice, D1 covering `handoffs.summary`, notices number broken, a supplier bot outside campaigns.

## Phase 1 (in progress, branch `nucleo/fase-1`)
Owner decisions of 2026-12-11 recorded (spec 25 item 9, plan section F). Tasks in the order of plan section D.

| Task | State |
|---|---|
| T1 SQL harness + CI Postgres | done |
| T2 pure rules | done |
| T3 migration and SQL tests | done |
| T5 Evolution send/search (lib/evolution-respostas.ts) | done |
| T7b part 1: processTurn injection (lib/turno-do-nucleo.ts), golden trace equal | done |
| T4, T6, T7a, T7c, T8, T9 server (features/nucleo/server, /api/nucleo) | in progress |
| T10 to T15, peak bump | pending |

### Design of the server part (so another chat can continue)
- All core DB access is SQL functions (`nucleo_*`) through one port `rpc(name, args)`, in `features/nucleo/server/dados.ts`: production = service client, tests = the local Postgres. So the worker is tested against the real SQL with a fake brain and a fake Evolution.
- `/api/nucleo/rodar` (bearer `NUCLEO_SECRET`) runs worker lanes and sender lanes together; `/api/nucleo/entrada` wakes it in `after()` and waits for the grouping time.
- `observa`: `processTurn` with a recording client (`nucleo.svc`) and `semAvisos`.
- Sender skips Evolution for test phones (DDD 00), like n8n "Telefone real?".
- Reconciliation recovers customer messages only; a `fromMe` found later than a recovered message means it is saved without opening a turn (spec correction pending, see Waiting on owner).

## Still with the owner (does not block phase 1)
1. Approve the 25 cases (or 20 plus 5) and answer O1 to O14 of the cases document.
2. The two checks still open in phase 0 (iPhone voice message for `getBase64FromMediaMessage`, the 300 s limit in the Vercel panel).

## Subagent models (owner, 2026-12-11, binding)
Every subagent call sets `model` explicitly, always smaller than the orchestrator. `haiku`: searching, reading files, logs and test output, read-only SQL, summaries. `sonnet`: writing code, migrations, tests, docs. Never `opus` for a subagent. Phase 0 broke this rule (three subagents inherited Opus): that is why it is written here.

## Technical decisions and why
- Subagents get the spec sections of their task as verbatim extracts (sed by line range of the committed spec), never a summary.
- The phase-1 plan was checked against the code at four points (2,000-character cut at `lib/agent-turn.ts:141`, dryRun adds to the cap at :1651, `/orientar` closes the request first, only three exports in `agent-turn.ts`); all four hold.

## Waiting on the owner
- Approve the 25 test cases (17.3) and answer O1 to O14.
- Two fixed texts (7.3, D36): approved on 2026-12-11 (spec 25 item 9, F15).
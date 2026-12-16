# Prompt for the phase 3 chat (smaller model)

Paste everything below the second line into a new chat on a smaller model, in `C:\Users\franck\Desktop\Desk\projetos\crm`, checked out on branch `nucleo/fase-2-fechamento`. The 12 business questions of plan section 11 are NOT answered by the owner yet: the plan is built with the recommended value of each one, in one constant or one SQL function body, and your closing lists them all under "Waiting on owner".

---

You are implementing PHASE 3 of the agent core (nucleo) in the repo `C:\Users\franck\Desktop\Desk\projetos\crm`. Chat with the owner in Portuguese (BR); code, docs and commit messages in English; never an em dash or an en dash anywhere, in any text.

## Read first (in this order, only what you need)
1. `docs/nucleo-plano-fase-3.md`: THE plan. Tasks T3-00 to T3-27 in blocks A to K, technical decisions TD1 to TD25 (final), scope, isolation list (section 8), gates (section 9), and the 12 owner questions (section 11).
2. `docs/nucleo-progresso.md`: state, what phases 1 and 2 left, the paid cases rerun of 2026-12-15 and what remains open there (C06, C24, C25, gates 1 and 6).
3. `docs/plano-core-agente-v6.md`: the spec. Read only the sections a task cites, and read them verbatim (the exact lines), never a summary of them.
4. `docs/nucleo-casos-de-teste.md`: C08 and the memory lines of C21 (phase 3 must pass them), plus "Decisions of the owner (2026-12-12)".
5. `docs/nucleo-prompt-fase-2.md`: how the previous chat was briefed. `.claude/rules/` files load by the paths you touch; `engineering.md` always applies.

## Decisions already binding (do not reopen)
- D1: health data only if the company turns it on, default off. O3: switch OFF means no health detail in any text (summary, memory, pending, request, notice, qualification, dashboard); acceptable wording is "cliente tem uma dúvida de saúde sobre o procedimento". Switch ON means anamnesis with no further restriction.
- D7: everything is kept while the account exists; nothing expires on its own except what the plan states (pending expiry, memory `vale_ate`).
- D27: deleting one contact and its memory is owner only, enforced on the server.
- D32 and D33 (sources and guardrail): summary, pending, memory and old-search results are never guardrail sources for price or rule (plan TD14).
- From phase 2, already in code and not to be changed here: W1 to W5, O1 to O14, the tool registry shape, the golden trace rule below.
- The embedding model enters prices only with source URL and date recorded in the price table (plan section 7). If you cannot verify the price, record it as open in the progress file; never invent it.

## The 12 open questions (plan section 11, rows 1 to 12)
Not answered yet. Build each dependent task with the recommended value in ONE named constant or ONE SQL function body, so the owner's answer later is a one-line change. At closing, list all 12 under "Waiting on owner" in `docs/nucleo-progresso.md`, one line each with your recommendation, even the ones you already built with the default. Never present a recommendation as the owner's decision.

## Scope
All tasks of `docs/nucleo-plano-fase-3.md`, in its order (block A first: T3-00 gives the test database pgvector). Out of scope, do not start any of it: new knowledge, documents and contradictions (row 4, C20); backup vendor and alerts (row 5); the Follow-up product and any AI-started message; a Supabase test project; turning `real` on for any company; the privacy policy text (draft goes only in the ADR, plan T3-21, never published by you).

## How to work
- First action: create branch `nucleo/fase-3` from the branch you are checked out on (`nucleo/fase-2-fechamento`). Never commit on `main` or on `nucleo/fase-2-fechamento` after that. One commit per task that passes its tests (message `Agent core: T3-xx <what>`; no AI footer, no Co-Authored-By). Never push, never merge: the owner does that.
- Do not stop between tasks. Run blocks A to K in order in this same chat, one commit per task, until the plan is done or a stop condition below hits.
- Do not stop to ask. A technical value (timeout, name, format, engineering number) you decide and record under "Decisions taken during implementation" in the progress file, one line of reason. A business question goes to "Waiting on owner" and you move to the next task.
- Never invent a value shown to a customer, an enum, an ID, a price, a credential or a schema. `null` and "not applied" are valid. If a task needs a value that is in neither the spec, the plan, nor these decisions: stop that task, record the blocker in the progress file, and move to the next independent task.
- Golden trace: today's engine must stay byte-identical. The blocks of phase 3 reach only the core path. If `features/nucleo/testes/motor-antigo.test.ts` moves, STOP everything and report: that is a breach, not a re-record. `GRAVAR_TRACO` is forbidden in this phase.
- Tests: write the test a task lists before or with the code, named by what it proves (decision name where one exists). Run only the touched area per task (`npx vitest run features/nucleo/<area>`); the whole `features/nucleo` plus `lib` only at the gates of plan section 9. SQL tests run on the local test database: Postgres 17, port 5433, database `nucleo_teste`, URL in `.env.pgteste.local` (outside git). Port 5432 is another Postgres of the owner: never touch it. No Docker. Types: `npx tsc --noEmit --incremental false` (incremental hides errors here). Lint: there may be no lint hook in your chat, so run `node node_modules/eslint/bin/eslint.js --no-warn-ignored --max-warnings 0 <touched files>` yourself after every edit and fix every warning before moving on.
- Isolation is mandatory, not a final sweep: every new table and function gets its two-company test (same phone in both) in the task that creates it, following plan section 8. A task without its isolation test is not done.
- Migrations: write the two files of the plan (`nucleo_fase_3`, `nucleo_apagar_contato`), name `<14-digit UTC>_<snake>.sql` after `20261214135153`, `--` header with a rollback note, no dash character in the header, apply ONLY to the local test database. A file not applied in production is edited in place, never stacked. Every new table enters `TABELAS_DO_CLIENTE` (and export, minus `embedding`) in the same delivery (T3-22), and `npm run checar` plus `e2e/central-clientes-conta.design.spec.ts` must pass before you call the phase done (the lesson of `d37b16b`).
- Regenerate `lib/database.types.ts` in the same delivery as the migrations when the local tooling allows; if it does not, record that as open in the progress file (plan T3-22 and F17 of phase 2). Never hand-write a row type or cast a query result with `as`.
- Subagents: always pass `model` explicitly, always smaller than this chat's model. Smallest available to read, search, logs, read-only SQL and test output; mid tier to write code, tests, migrations and docs. Never the chat's own top model for a subagent. Give each subagent the verbatim spec lines of its task, never a summary, and ask for a report of at most 30 lines. Do not read large files or long outputs yourself: delegate and take the conclusion.
- Stop conditions (stop everything, commit what passes, update the progress file, report): the golden trace moves; a test fails twice for the same cause; a spec section contradicts the plan on behavior; a task needs a production write, a secret, or an owner decision that is not in section 11 or in the decisions above.

## Forbidden
- Anything in production without the owner's explicit order in this chat: applying a migration, push or deploy, n8n (any workflow change or activation), `clients.nucleo_modo`, secrets or env vars, publishing the privacy text.
- Paid tests (T3-27, `test:e2e:ia`, `test:e2e:n8n`, `test:e2e:bateria`) unless the owner names the cases and a cost cap in this chat. With a cap: OBS tenant in test mode, write tools simulated, track cost after each run, stop at 80% of the cap and report.
- Changing what today's engine (`processTurn` path for `desligado`) sends, or recording a new golden trace.
- Building anything out of scope above, mass sending, or a full own agenda, or a visual automation builder.
- Loading a synthetic tenant or bulk data into production, even rolled back (production is not a test bench).

## Closing
Before stopping (end of the plan, the gates of section 9 done, or a stop condition): update `docs/nucleo-progresso.md` (what is done with commit hashes, what is next, "Waiting on owner" with the 12 questions of section 11 one line each plus your recommendation, test counts, paid spend), commit, remove untracked temporary files of this chat (never `supabase/.temp/`, it predates you), and give the owner a summary in Portuguese of at most 10 lines: what is done, what is waiting for him, what needs his order (production migration, push, paid runs). If the owner said he is going to sleep, run `shutdown /s /t 120` after the final commit.

# Prompt: phase 2 paid cases (T2-56) and gates 1/6

Paste below the line into the implementing agent, in `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `main`.

---

Phase 2 of the agent core is in production since 2026-12-14 (merge `ae7a0b8`, fix `d37b16b`, CI green, four migrations applied, see "Production (2026-12-14)" in `docs/nucleo-progresso.md`). What is left is proof with the real model. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

## Read first
`docs/nucleo-progresso.md` (phase 2 sections), `docs/nucleo-casos-de-teste.md` (the 25 cases, grading, owner decisions), `docs/nucleo-plano-fase-2.md` section N and section 7, spec `docs/plano-core-agente-v6.md` section 17.3.

## Task 1: paid cases (T2-56), owner's go given 2026-12-14
- Cases: the 16 of phase 2 (C02, C03, C04, C05, C06, C07, C09, C10, C11, C12, C13, C16, C17, C18, C24, C25) plus the 7 regression ones (C01, C14, C15, C19, C21, C22, C23). C08 and C20 are out.
- First round: ONE execution per case. Then 5 executions only for the cases that failed or were inconclusive.
- Spending cap US$ 30 for all of it; track the real cost after every case (`lib/custo-ia.ts` prices) and stop at US$ 24 and report. Estimate: about US$ 1 for the first round.
- Where: OBS tenant in test mode with write tools simulated (O13): the database lines are read from the record of simulated actions; a case whose record cannot be read is INCONCLUSIVE. Never send a WhatsApp message, never write to a real customer's conversation, never touch Giovanna Karolynna's tenant.
- If no runner exists yet, build it in `features/nucleo/testes/` over `pensar()` (`features/nucleo/server/pensar.ts`) with the real model, fake Evolution, and the OBS persona and knowledge read read-only. Grading by code, as the cases doc says (no judge model).
- Output: a table "case | runs | pass | fail | inconclusive | cost | why it failed" in `docs/nucleo-progresso.md`, one commit.

## Task 2: gates 1 and 6 (observa)
SELECT only on production: for executions after 2026-12-14 14:00 UTC, compare the core's would-be reply (step `modelo`) with what today's engine sent (`atual`, `nucleo_admin_execucoes`), and the cost per run against US$ 0.0051. Report differences in one line each. If there are fewer than 10 executions, say so and stop: there is not enough traffic yet.

## Forbidden
Migrations, deploy, push without the owner's order; n8n; `clients.nucleo_modo`; secrets in chat or in files; Postgres port 5432; editing a test to make it pass; using Giovanna Karolynna's numbers to judge the product.

## Close
Update `docs/nucleo-progresso.md`, commit, and give the owner at most 10 lines in Portuguese: pass rate, cost spent, failures that need a fix, what is next (turning `real` on for OBS is the owner's decision).

# Agent core, phase 2: what is left to close (spec for the implementer)

Written 2026-12-13 from a read-only audit of branch `nucleo/fase-2` (26 commits after `main`, last `33ef46d`). Of the 67 task entries of `docs/nucleo-plano-fase-2.md`, 45 are done, 18 partial, 2 not started, 2 dropped. This file is self-contained: it says what to build, in which order, and how to prove each item. The plan, the spec and the progress doc give detail when an item cites them.

## 0. How to work (read before anything)

- Repo `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `nucleo/fase-2` (already checked out). Next.js 16: read `node_modules/next/dist/docs/` before touching app code; middleware is `proxy.ts`, route `params` is a Promise.
- Talk to the owner in Portuguese (BR). Code, docs and commit messages in English. UI strings in Portuguese. NEVER an em dash or en dash in any text, doc, comment or message.
- One commit per item (R1, R2, ...) once its tests pass. Message `Agent core: R<n> <what> (T2-xx)`. No AI footer, no Co-Authored-By. Never push, never merge to `main`: the owner does that.
- Do not stop to ask. A technical value (name, timeout, format) you decide and record in `docs/nucleo-progresso.md` under "Decisions taken during implementation" with one line of reason. Anything that changes what the end customer or the company sees and is not decided here goes to "Waiting on owner (phase 2)" in the same file; then move on.
- Never invent a value (enum, ID, port, schema, credential, a number or text shown to a customer). `null` is a valid state.
- Rules files that apply: `.claude/rules/engineering.md` (always), plus `agent-ai.md`, `data.md`, `testing.md`, `realtime.md`, `ui.md`, `admin.md` for the files you touch. Read them. Key ones: every query tenant scoped by `client_id`; new RLS uses `(select auth.uid())`; new tables RLS on, no grant to `anon`; `service_role` only on the server; one pure `lib/` (or `features/nucleo/regras/`) module per business rule, never copied; dates only through `lib/fuso.ts`; base UI only from `components/ui/`; no `select("*")`.
- Local test database ONLY: Postgres 17 on port 5433, database `nucleo_teste`, URL in `.env.pgteste.local` (outside git, variable `PGTESTE_URL`). Port 5432 is another Postgres of the owner: never touch it. No Docker.
- Tests: only the area you touched, e.g. `npx vitest run features/nucleo/regras/pode-puxar.test.ts` or `npx vitest run features/nucleo/testes/fase2.sql.test.ts`. Types: `npx tsc --noEmit --incremental false` (incremental hides errors in this repo). Lint the files you edited: `npx eslint <files> --max-warnings 0`. `npm run checar` after any migration or doc path change.
- Golden trace: today's engine (the `processTurn` path for companies in `desligado`) must send exactly what it sends today. Do not re-record the trace (`GRAVAR_TRACO=1`); if an item would move it, stop that item and record why in "Waiting on owner".
- FORBIDDEN: anything in production (Supabase migrations or SQL writes, Vercel deploy, git push, n8n, `clients.nucleo_modo`, env vars, secrets); paid tests (`test:e2e:ia`, `test:e2e:n8n`, `test:e2e:bateria`, any call to the real model); deleting `supabase/.temp/`.

## 1. Items, in order

### R1. O6: broken notices number (T2-57, case C16)
Owner decision O6: when the notices number is broken, an alert in the owner's central and a banner for the company. Banner text, exactly: "Os avisos não estão chegando no número de avisos. Confira o número cadastrado." (already in `features/nucleo/regras/textos.ts`).
- State: new nullable column `clients.avisos_falhando_desde timestamptz`, in a NEW migration file `supabase/migrations/<14-digit UTC after 20261212190641>_nucleo_avisos_falhando.sql` with a `--` header. Readable by the tenant's users under the existing `clients` RLS; written only by SQL functions or server code with `service_role`.
- Set it (only if NULL) when a notice gives up: (a) the core outbox, a `nucleo_saida` row with `destino = aviso` that ends failed after its retries; (b) Evolution answering that the notices number does not exist. Clear it when the next notice to that company is accepted (`nucleo_pedido_avisado` path). Do it inside the existing SQL functions, in the same transaction.
- The legacy path (`enviarAvisoAoTime`, used by companies in `desligado`): also set it after its last failed try, ONLY if the golden trace stays unchanged; otherwise leave the legacy path alone and record it.
- Central: one more alert in `alertasDaConta` (`lib/admin-alertas.ts`, pure): key `avisos`, label "Avisos não chegam", tone `perigo`, placed right after "WhatsApp desconectado" in the documented order (update the order comment). The input field comes from the central's list source (`lib/admin-empresas.ts` and its SQL); add the column to that select explicitly.
- Company banner: a new `components/BannerAvisos.tsx` following the pattern of `components/WhatsAppBanner.tsx` / `BannerLimiteIa.tsx` (same base components and tokens, no new layout), shown to every user of the company while the column is not NULL. Read the column in the same place the app shell already reads `clients` for the other banners (one timestamp, no extra query if the shell already loads that row; never `persona`/`agent_config`).
- Tests: unit test of the alert rule (present, absent, order); SQL test on the local DB: give up sets it, a later accepted notice clears it, a second company is untouched; C16 lines that can be checked by code. Add the new column to the purge/export only if `lib/admin-purga.ts` lists columns (it lists tables; then nothing to do).

### R2. One source for the D5 ten minutes (rule drift)
Today `features/nucleo/regras/volta-da-ia.ts` holds the D5 rule but only its own test uses it, and the trigger `nucleo_ao_chegar_evento` in `20261212190641_nucleo_fase_2.sql` hardcodes `interval '10 minutes'`. Fix: keep one exported constant `VOLTA_DA_IA_MS` (in `regras/constantes.ts` or the existing module) as the source; add a SQL comment next to the interval "keep equal to VOLTA_DA_IA_MS (features/nucleo/regras)"; add a comment in the TS module saying the SQL trigger repeats it; add a SQL test that reads `volta_da_ia_em` after a customer message and asserts the gap equals `VOLTA_DA_IA_MS`. If `volta-da-ia.ts` has logic the server does not use, delete that logic (keep the constant) rather than keep a second opinion. Do not edit the already-written migration if it only needs a comment: put the comment in the new R1 migration as a `comment on function`, or edit the file (it is not applied anywhere yet; say which in progress).

### R3. O10 check of the phase 1 failure paths (T2-59)
Read O10 in `docs/nucleo-casos-de-teste.md` ("Decisions of the owner (2026-12-12)"). Confirm in code and tests: retries for 30 minutes; on the 3rd failure a request with `origem = 'falha'` and a notice to the company; a dead worker loses its 90 s lease and the event is retaken counting one attempt; a send refused before leaving is `recusada`; a send with unknown result (502, timeout) is `desconhecida`, looked up by the WhatsApp id and NEVER resent. Fix only what differs, with a test per fix. Write in progress a short table "O10 point | where in code | test".

### R4. O9 check: what the model sees (T2-50, case C10)
Owner decision O9: sticker, location, contact and reaction do not open a turn alone, but the model sees that they arrived. Check that the history given to the model (core path, `pensar` and the history builder it uses) shows `[Figurinha]`, `[Localização]`, `[Contato]`, `[Reação]` (labels in `regras/textos.ts`). Add a unit test on the history builder (one per label) and a test that one of them alone opens no turn. If today's engine needs a change for this, do NOT change it (golden trace); the requirement is for the core path.

### R5. `retomada` events (T2-49a)
No code produces `retomada` events; the 12.5 gate already runs on the D5 return and the expired held slot. Decision (technical): phase 2 has no other AI-started message (owner W1/W2), so no producer is built now; the event type stays for Follow-up. Do: a comment at the type in `regras/tipos.ts` saying so, a line in progress, and a test that a refused gate records its reason (the missing half of T2-49a).

### R6. Held-slot migration review (T2-35)
`20261212190000_nucleo_agenda_segurado.sql` adds `segurado`. Required before the owner applies it: (a) a list, in progress, of EVERY query in the repo that filters `agendamentos.status` (grep `lib/`, `app/`, `features/`, `supabase/migrations/`, n8n JSON in `n8n/`), each marked "includes segurado: yes/no, correct because ..."; fix any that is wrong (reminders must NOT go to a held slot; the busy-slot query MUST count it); (b) a SQL test that the reminder query ignores a held slot; (c) a test that runs `explain` on the three partial-index queries of `20261028193508` and asserts the index is still used.

### R7. Missing tests (partial tasks)
One test each, named by the decision where there is one (17.4 style, e.g. `D17 aviso na hora`). Fake brain and fake Evolution, as in the existing `features/nucleo/testes/*.sql.test.ts`.
- T2-05b: `enviar_midia` adds the media part to the reply.
- T2-09: per-round counters in `nucleo_passos` sum to the totals in `nucleo_execucoes`.
- T2-12: the ambiguity case (two possible readings, the AI asks) and C01 still green.
- T2-21: a write function that fails rolls back the booking AND the `nucleo_acoes` row.
- T2-25: `D35 remarcar confirma antes`; two appointments, the AI names which one.
- T2-28: one open request per subject (a new fact updates it, one notice); `origem` `ia` vs `cliente` by the `cliente_pediu` argument; `D3 sem repetir aviso em 30 minutos`.
- T2-29: a duplicate delivery (C22 style) does not double the notice.
- T2-31: `D17 aviso na hora` (outside business hours the notice still goes) and `D22 dia distante avisa na hora`.
- T2-37b: both values of `PEDIDO_VENCEU_PASSA_NO_GATE` (false: the message goes even when the conversation is old, inside business hours; true: the gate applies).
- T2-38: team answer end to end: "pode" confirms the held slot in place and lifts the minimum notice for that slot only; "não pode" releases it and the next turn offers what exists; an order the AI cannot execute keeps the request open with one notice.
- T2-39 / T2-40: `D14 conversa continua com pedido aberto`, `D4 so menciona se perguntado` (prompt block present; mention rule in the base text).
- T2-44: before sending, the worker rechecks the AI is still active and not turned off by hand (D5 return raced by a button pause).
- T2-47: `D10 parou de puxar` writes `parou_de_puxar_em`, and a new customer message clears it.
- T2-51 (O11, C24): the discount rule is in the core prompt, and is skipped when the company prompt already handles discounts.
- T2-55: create `features/nucleo/testes/decisoes.md` (or the location the plan names), a table "decision | test name | file" for D3, D4, D5, D6, D9, D10, D11, D12, D14, D15, D17, D19, D22, D23, D28, D31, D32, D33, D35; every row must point to an existing test. Rename existing tests to the D name where they already prove the decision (do not duplicate).

### R8. Two-company isolation (gate 5)
For every table and SQL function added in phase 2 (`20261212190641_nucleo_fase_2.sql`, `20261212190000_nucleo_agenda_segurado.sql`, R1's file) that has no isolation test yet: a test with two companies proving company A cannot read or change company B's rows, and that a held slot of A does not block B (C21, already present: keep).

### R9. Close
Run `npx vitest run features/nucleo lib`, the golden trace specs (`e2e/falhas-do-turno`, `agente-do-turno` design specs, as progress line "Tests" did), `npx tsc --noEmit --incremental false`, `npm run checar`, eslint on every file touched. Update `docs/nucleo-progresso.md`: each R item with its commit hash, test counts, "Decisions taken during implementation", "Waiting on owner (phase 2)", and the list in section 2 below as "needs the owner". Remove untracked temporary files you created (never `supabase/.temp/`). Final message to the owner in Portuguese, at most 10 lines.

## 2. Not in this spec (needs the owner or production)

- Applying the three phase 2 migrations in production (`20261212190000_nucleo_agenda_segurado`, `20261212190641_nucleo_fase_2`, R1's file): only by the owner's explicit order, outside attendance hours. The branch must not be deployed before they are applied.
- Gate 1 and gate 6: observa on OBS with the new loop, the core's reply compared with today's engine, cost per run against US$ 0.0051. Needs the deploy.
- T2-56 paid cases (US$ 30 cap accepted on 2026-12-12): run after the deploy, with the owner's go.
- Owner decision pending: should a held slot show in the calendar and on the contact record (recommendation: yes, labelled "Segurado", in a later screen change).
- D2 plan block notice (no text) and the two phase 0 checks (iPhone voice message, Vercel 300 s limit).

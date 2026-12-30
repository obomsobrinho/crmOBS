# Plan: one service, from the agenda to the charge (Financeiro, sixth round)

**Status: 2026-12-29, BUILT on branch `claude/financeiro` (local commits). Nothing applied or deployed.** It wins over
`docs/plano-financeiro.md` wherever the two differ (`docs/plano-financeiro-tabelas.md` wins over this file); everything not mentioned here stays as it is there
(section 0d is the latest state of the screens). Points marked (P) were chosen for him: build them as
written and list them in the final message.

The owner asked to go straight to implementation: no new design round, no market research, no prototype.
Reuse the screens and pieces that exist. Small adjustments come after he uses it.

## Decisions taken while building

- In the timeline a live charge wins over "Cancelado": money owed never hides behind a canceled appointment.
- A charge that only has a success fee (nothing due, nothing received) has its own sentence, not "Pago".
- A typed price is positive or empty; zero is refused by the routes.
- **[SUPERSEDED 30/12: only "Faltou" is cleared, "incluso" survives]** Moving an answered appointment ("Faltou", "Já incluso") clears its answer.
- A canceled charge of an appointment has its own muted "Cancelado" row at the day it was created (not one
  replaced by "Corrigir"); the appointment returns to "A confirmar".
- **[SUPERSEDED 30/12: the agenda no longer saves services, and "last save wins" is gone]** The agenda settings save the whole list of services in one transaction (`agenda_salvar_servicos`): a list
  that still carries a service already out of the agenda is refused and revives nothing; names may be swapped.
  Known limit: the last save wins, so an old settings tab saved after a service was turned on in the
  Financeiro takes that service out of the agenda again.
- The agenda offers 20 services at most (`SERVICOS_NA_AGENDA_MAX`), also when turned on in the Financeiro.
- While an appointment is "Já incluso" in a live charge it cannot be charged: "Desfaça antes de cobrar."
- Removing a service asks for confirmation.
- **[SUPERSEDED 30/12: the agenda sends no value]** The agenda settings send a value only when it was changed there, so a value edited in the Financeiro is not overwritten.
- The timeline reads again when it opens and on focus; no realtime.

## 0. Where the work happens

- Worktree `C:\Users\franck\Desktop\Desk\projetos\crm\.claude\worktrees\financeiro`, branch `claude/financeiro`,
  local commits only. The financeiro migrations `20261227120000` to `20261227120600` were NEVER applied in
  production, so they are edited in place. The tables `agenda_servicos` and `agendamentos` ARE in
  production and used by the live agent: change them only by addition, in a financeiro migration.
- No push, merge, deploy, production migration or n8n change. Production is SELECT only.
- Mixed audience: no "paciente", "consulta" or "procedimento" in fixed text. No em dash or en dash.
- Commits without any AI footer or co-author (the owner's global rule).

## 1. What the owner decided

1. **A service exists once.** Name, duration, value and whether the agenda offers it. Registered once, used by
   the agenda and by the charge.
2. **Booking does not create a charge.** The appointment shows as **Previsto** with the value of its service.
3. **Previsto is never summed in "A receber".** It appears apart.
4. **After the time passes, it waits in "A confirmar"** (replaces "Sem valor"): **Atendido** or **Faltou**. Atendido
   opens the charge (A receber or Já recebido). Faltou closes it with no charge.
5. **"Já incluso"**: a return, or a session of something already charged, closes without charging twice.
6. **The contact sheet shows one timeline** in place of the separate appointments and Financeiro blocks: date,
   service, value, situation; a click opens the charge; the totals are one line on top.
7. **Payment methods are configurable.** Ready ones: **Pix, Cartão de crédito, Cartão de débito, Dinheiro**.
   Everything else is a custom one with the company's own name (for example "Convênio").
   "Transferência", "Boleto" and "Outro" stop being ready ones.
8. **The agent never tells the value** of a service on WhatsApp because of this work. It follows only its prompt.
9. **The search field stays** in every filter of the list. Today it disappears in "Sem valor", he reported it as broken.
10. "A receber / Já recebido" in Nova cobrança is approved: do not redesign it.

## 2. One service

### Data (technical choice)
`agenda_servicos` becomes the single table, because `agendamentos.servico_id` and the live core functions already
point at it. `financeiro_servicos` is removed from the migrations (never applied, no data to move).

In `20261227120000_financeiro_base.sql`, in place of `financeiro_servicos`:
- `agenda_servicos` gains `preco bigint` null (0 to 100000000000, cents) and `na_agenda boolean not null default true`.
- `duracao_min` becomes nullable, with the check `not na_agenda or duracao_min is not null`. The range 5 to 480 stays.
- The name check goes from 80 to 120 characters, with 80 kept when `na_agenda` (the agenda form's limit).
- Unique partial index `(client_id, public.sem_acento(nome)) where ativo`, and the trigram index for the search.
  **Trap:** production may hold active services with the same name, and then this index fails. Add to the
  release steps a SELECT that lists such duplicates; the owner solves them by hand. Do not merge them by code.
- Update the rollback header and `scripts/sql-teste/preparo.sql` only if the base table there differs from production.

Functions (`20261227120100`, `20261227120200`, `20261227120300`): `financeiro_criar_cobranca` (saves the typed
service), `financeiro_salvar_servico`, `financeiro_remover_servico`, `financeiro_servicos_busca`,
`financeiro_servicos_pagina` and `financeiro_falta_lancar` read and write `agenda_servicos`.
- A service typed in Nova cobrança is saved with `na_agenda = false` and no duration: it never appears in the
  agenda by surprise. If an active one with the same name exists, use it and do not touch its agenda fields.
- A saved price is never changed by a charge (today's rule). A service with NO price receives the first value typed, as happens today with a service of the agenda.
- The price of an appointment comes from `servico_id`; without it, from the active service of the same name.
- (P) The value of a Previsto is the CURRENT price of the service, not a copy taken at booking: no change in the
  live booking functions. The value stays editable at "Atendido".

### The agent and the agenda must not change
- `lerAgendaDoTenant` (`lib/agenda-leitura.ts`) gains `.eq("na_agenda", true)` and nothing else. It serves the
  agent's turn: **never add `preco` to that select**. The price reaches the agenda screens through a separate read.
- **[SUPERSEDED 30/12: the route takes no services and no `preco`]** `app/api/agenda/config/route.ts`: the lists it reads ("atuais", "salvos") filter `na_agenda`. A service taken out of
  the agenda becomes `na_agenda = false` and stays in the services list, instead of `ativo = false`. A new name
  equal to an active service outside the agenda turns that one on, instead of inserting a duplicate.
- `preco` is optional in that body: absent means "do not touch" (the montagem wizard does not send it), null means
  "no price". Validate it in `features/agenda/schemas.ts` or in the route like the other fields.
- The core functions (`nucleo_*`) are not edited.

### Screens
- **[SUPERSEDED 30/12: a read-only list with a link to Serviços]** **Agenda, Configurações, Serviços** (`ListaDeServicos` in `components/agenda/CamposDaAgenda.tsx`): a "Valor (R$)" column,
  optional, with the money mask of the Financeiro (`CampoDeValor`). Shown in the agenda settings; hidden in the
  montagem wizard, by a prop.
- **[SUPERSEDED 30/12: the page `/servicos`]** **Financeiro, Configurações, Serviços** (today `ServicosDialogo.tsx`): name, value, a switch "Atende na agenda" and,
  when on, the duration. Also "Novo serviço", which does not exist today. Search and pages of 10 stay.
- Turning off or removing a service with future appointments is allowed: they keep their name
  (`servico_nome`) and stay booked.
- The company with the agenda on cannot lose its last agenda service: same sentence as `problemaDosServicos`,
  enforced on the server in the Financeiro path too.
- After saving on one side, the other side shows it without a reload (invalidate both query keys).

## 3. From booked to charged

| Moment | Where it shows | Actions |
|---|---|---|
| Confirmed, `fim` in the future | Filter "Previstos"; timeline "Previsto" | none (cancel and move stay in the agenda) |
| Confirmed, `fim` passed, not answered | Filter "A confirmar" with its count; timeline "A confirmar"; agenda detail | Atendido, Faltou, Já incluso, Não cobrei |
| Atendido | The charge, in its own filters | those of the charge |
| Faltou, Já incluso | Timeline only | Desfazer |

`segurado` and `cancelado` never enter Previstos nor A confirmar. The notices number stays out (`p_fora`).

- **Atendido** opens the existing `NovaCobranca` with contact, service and value filled. Same form, same one
  transaction. "A receber" is what he calls pay later, "Já recebido" is received now. No second form.
- **Faltou** is one click with Desfazer, as today.
- **[SUPERSEDED 30/12: a future appointment can be included too, from the service in the customer sheet]** **Já incluso** appears only when the contact has a live charge. One: closes on it. More than one: pick which.
- **Não cobrei** stays as today (value 0,00, a courtesy in the history), as a secondary action.
- Buttons: Atendido (primary), Faltou (outline), the other two in a "Mais" menu. Same order in the list
  (`FaltaLancar.tsx`), in the agenda detail (`HorarioFinanceiro.tsx`) and in the timeline: ONE shared component.
- The rule `horario_nao_cobravel` (only after `fim`) stays (P).

Data: `financeiro_horarios.situacao` accepts `'faltou'` and `'incluso'`; new `cobranca_id`, present exactly when
`incluso`, with a composite foreign key `(client_id, cobranca_id)`. In `financeiro_resolver_horario`:
- The charge must be live and of the same contact, or `nao_encontrado`. Lock order: contact queue, then rows, as the others.
- "Incluso" answers the appointment only while its charge is live. Charge canceled: the appointment returns to "A confirmar".
- `financeiro_corrigir_cobranca` moves the link to the new charge.
- Contact deletion (`apagar_contato_e_financeiro`) must still pass with an `incluso` row.

**[SUPERSEDED 30/12: the lists take `p_pular`, not a keyset]** Reads: rename the screen words, not necessarily the functions. New `financeiro_previstos` (keyset `inicio, id` ascending, 10
per page, name search) and its total: the sum of the values and how many have none. `financeiro_falta_lancar` and its total gain `p_busca`.

### The list in A receber
- **[SUPERSEDED 30/12: one "Mostrar" select]** Filters, in this order: Em aberto, A confirmar (count), Atrasadas, Do período, Recebidos, Previstos.
  "A confirmar" and "Previstos" exist only with the agenda on, or with something in them, as "Sem valor" does today.
- **[SUPERSEDED 30/12: except the ones included in a live charge]** (P) "Previstos" shows every future appointment, not only those of the period, with "Previsto: R$ x" above the list and,
  when it applies, "n sem valor". The three cards on top do NOT change.
- The search field is always there and searches in the active filter by contact name; the placeholder does not change
  between filters. The row of filters must not move when switching. An empty search says so ("Nada encontrado para ...").
- The URL value `sem_valor` becomes `a_confirmar`; nothing was published, so no redirect.

## 4. Payment methods

Data (`20261227120000`):
- `financeiro_config`: `client_id` primary key, `formas text[]` (subset of the four ready ones), `vezes_maximo smallint`
  between 1 and 24. No row means the four on and 24, today's limit. Never seed another value.
- `financeiro_formas`: `id`, `client_id`, `nome` (1 to 40), `ativa`, unique active name by `sem_acento`. Same RLS and
  grants as the other financeiro tables.
- `financeiro_pagamentos.forma` accepts the four ready ones and `personalizada`, with `forma_id` (composite foreign key)
  and `forma_nome` (the name when it was recorded) present exactly when `personalizada`.

Rules:
- Turning a method off removes it from new payments and never changes what was recorded. A custom one is turned off,
  never deleted. At least one method must stay on, ready or custom.
- (P) Renaming a custom method does not rewrite old payments. The totals per method group by `forma_id` and show the current name.
- The name of a ready method cannot be reused for a custom one.
- The server checks that the method is on and that `vezes` fits the limit, after the idempotency check: a retry of a recorded payment is
  never refused because the settings changed in between. New refusal code `forma_desligada`: "Essa forma de pagamento foi desligada.
  Escolha outra."
- Installments exist only on the credit card, still one payment for the full value. Limit 1 hides the field.
- One place decides the options and the labels: `lib/financeiro.ts` (`FORMAS`, `ROTULO_DA_FORMA`, `rotuloDaForma`) plus the
  list read from the company. `lib/billing.ts` and `components/perfil/*` also say "cartão": that is the Atenda subscription, do not touch.

**[SUPERSEDED 30/12: the dialog is only "Formas de pagamento", no tabs]** Screen: the "Serviços" button in the header of the Financeiro becomes **"Configurações"** (owner only, server enforced),
one dialog with two tabs:
1. **Formas de pagamento**: the four ready ones with a switch; "Máximo de parcelas no cartão" under the credit card; below,
   the custom ones with "Adicionar forma", rename and switch.
2. **Serviços** (section 2).

The attendant sees only the active methods when charging. With a single active method, it comes chosen.

## 5. The timeline of the contact

In `components/FichaContato.tsx`, one block **"Linha do tempo"** replaces `ContactAgendamentos` and `BlocoFinanceiro`. The sheet is also the side panel of
the conversation: it must fit a narrow column and must not slow the conversation down (keep the lazy load).

New SQL read `financeiro_linha_do_tempo(client_id, phone, cursor, limit)`, newest first, 10 per page, keyset. Its rows:
- Every appointment except `segurado`, at its `inicio`. If it has a live charge, the row carries value, balance and situation.
- Every charge with no appointment, at its creation day. A charge replaced by "Corrigir" does not appear; a canceled one appears muted.
- One appointment with its charge is ONE row, never two.

Each row: date (with the time for an appointment), service, value and one situation: Previsto, A confirmar, Pago (with the day of
the last payment), Falta R$ x, Atrasado R$ x, Cortesia, Incluso, Faltou, Cancelado. One pure function in `lib/financeiro.ts` decides it, tested, used by
the memory source too.
- Row with a charge: click opens `FichaDoCliente` on it. "A confirmar" shows the actions of section 3 in the row. "Incluso" opens the charge it belongs to.
- **[SUPERSEDED 30/12: the balance is the "Financeiro" block of the contact card]** On top, only when something is owed: "Em aberto R$ 900,00, atrasado R$ 300,00" (`financeiro_contato_resumo`, unchanged). Previsto is not in it.
- "Nova cobrança" stays at the end. Nothing yet: "Nada registrado ainda."
- What `ContactAgendamentos` shows today must not be lost: who booked (AI or team) and "confirmou presença".
- Appointment without the Financeiro reading (error): "Tentar de novo", never an empty timeline.
- Remove `ContactAgendamentos.tsx` and `ContatoFinanceiro.tsx` when nothing uses them. `FichaDoCliente` (Financeiro) stays as it is.

## 6. Order of work

1. SQL: single service, methods, incluso, previstos, timeline; `lib/database.types.ts`; SQL tests.
2. Pure rules in `lib/financeiro.ts`, schemas, routes, browser source and the memory source, with the parity test
   (`features/financeiro/testes/ponta-a-ponta.sql.test.ts`) covering each new method.
3. Search field fixed and filters renamed; shared appointment actions.
4. Configurações (methods, services) and the value in the agenda settings.
5. Timeline.
6. Previews (`/design/financeiro`, `/design/agenda`, `/design/contatos`), e2e, docs.
7. Independent review, fixes, final checks.

**[SUPERSEDED 30/12: tables use numbered pages]** One local commit per step. Lists go through `useInfiniteQuery` like the existing ones, writes only through SQL functions with an idempotency key.

### Who does what (the owner's order, 2026-12-29)

The main chat runs on Opus and ONLY orchestrates: it splits the work, writes each brief, reads the diff, decides the technical doubts,
runs the final checks and commits. Smaller models write the code. Subagents are authorized for all of it.
- **haiku**: reading, searching, listing usages. **sonnet**: implementing, tests, fixes, and the independent review (another agent, never the one that wrote it).
- Always pass `model` explicitly. Never let a subagent inherit Opus.
- Each brief names the step of this plan, the files it may touch, the rules of section 0 and the proof expected. The subagent does not commit.
- Steps 1 and 2 run one after the other, they share files. After them, step 4 and step 5 may run at the same time, one agent each, with no
  file in common; step 3 goes before both because they use its shared component. Never two writers on the same file.
- One agent at a time runs Playwright or the SQL tests: they share the preview and the database.
- The main chat checks the diff and the result of the tests itself before each commit; a subagent's report is not proof.
- A subagent that fails twice on the same point: the main chat fixes that point itself and moves on.
- The free models (skill `orquestrar-opencode`) are allowed but not needed: use the ones above.

## 7. Proofs

Each risk needs its own test:
- A service saved in the agenda appears in Nova cobrança with its value, and the other way round only with "Atende na agenda" on.
- **The agent never sees the price nor a service outside the agenda** (`lerAgendaDoTenant` result, exact fields).
- Saving the agenda settings or the montagem without `preco` keeps the prices.
- A future appointment changes no card; canceled or moved, it leaves Previstos.
- Atendido twice, or in two tabs, gives one charge. Faltou and Desfazer. Incluso: other contact refused, charge canceled, charge corrected.
- A method turned off: refused for a new payment, kept in the history, accepted in the retry of a recorded one.
- The timeline: one row per appointment with a charge, page borders with equal dates, contact of another company, attendant's access.
- The search field is visible in all filters and the filters do not move.
- 375, 768, 1024 and 1440 px, light and dark, `?pior=1`, `?leitura=1`, `?papel=atendente`, `?empresa=advocacia`.

Commands (split them and run independent ones at the same time; each about a minute):
- `npx tsc --noEmit --incremental false`; `npx eslint --max-warnings 0 <touched paths>`; `npm run checar`
- `npx vitest run --project unit financeiro agenda`; `npx vitest run --project sql features/financeiro/testes` (local Postgres on 127.0.0.1:5433, database `nucleo_teste`).
  Because `agenda_servicos` changes, also the SQL tests of the core that use it: `fase2`, `ferramentas` and `isolamento-fase2` in `features/nucleo/testes/`.
- Preview: `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=teste NEXT_TELEMETRY_DISABLED=1 npm run dev -- -p 3057`
  in the background. It may already be running: check the port first. Stop it before `npm run build` (both write `.next`).
- `E2E_PORT=3057 npx playwright test --project=sem-login financeiro.design --workers=5`; then `agenda.design clientes.design`.
  `agenda.design.spec.ts` (`painel-agendamentos`) and `financeiro.design.spec.ts` (`painel-financeiro`) test the two blocks the timeline replaces.
- Never run the login, ia, n8n or bateria suites.

State at the start (`9c8cbef`): SQL 58/58, unit 35/35, e2e financeiro 63 tests (62 passed in the full run and the remaining one
passed after its fix), agenda and clientes 89/89, build ok.

## 8. Done means

- Sections 2 to 5 work in the previews and the proofs of section 7 pass.
- A reviewer that did not write the code (subagent, model sonnet, never the parent model) tried to break it and answered READY. Fix and ask again until it does.
- `docs/plano-financeiro.md` section 12 gains the duplicate names SELECT and the new additive columns; its corrected lines are marked REPLACED.
  An ADR for the single service table, indexed in `docs/adr/README.md`. `docs/handoff.md` updated.
- Everything committed locally, the tree clean, the preview running until the end.
- The final message says what to test and where, the (P) points, and what was not proven: real login, receipt upload, migrations on the production schema.

## 9. Last one out turns off the computer (the owner's order, 2026-12-29)

Another chat, "Equipe parada e pendências" (folder `usina viva`), works at the same time. Whoever finishes LAST shuts the machine down.
The marks live in `C:/Users/franck/.claude/apagar-a-luz/`: `financeiro.txt` is ours, `usina-viva.txt` is theirs.
1. At the start: delete only our own old mark, if there is one.
2. With section 8 done, or stopped for good on something only the owner can solve (everything safe committed, the reason in the final message): stop the
   preview and the background jobs, write the final message's content to the mark file, and then look for `usina-viva.txt`.
3. It is there: `shutdown /s /t 120`. It is not there: leave the machine on, the other chat turns it off when it finishes.
Write the mark BEFORE looking at the other one, so two chats ending together never both leave it on. Never write or delete the other
chat's mark, and never decide by the state of its session: one waiting for the owner's answer has not finished.

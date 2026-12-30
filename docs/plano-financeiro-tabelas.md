# Financeiro: tables, one place for services, and the service as the parent

Owner's feedback of 30/12/2026 on the preview. Extends `docs/plano-financeiro-servico-unico.md`; where
the two disagree, this file wins. Screen strings in Portuguese, no em or en dash.

**State (30/12/2026): the design was approved by the owner on `/design` (commit `97f0a8d`), with the adjustments of section 9. Now everything is implemented, in the order of section 10, until section 11 is met.**

Which section wins when two disagree: 9, then 8, then 3 to 6.

## 1. What he asked
1. The list is a TABLE with numbered pages, never an infinite scroll of cards. Same family as Contatos and Campanhas.
2. The row of filter chips becomes ONE filter. "A receber / A pagar" goes to the right.
3. The customer sheet has no hierarchy: everything weighs the same, "Atrasado" is lost in the middle, the "..." next
   to the chevron is confusing, "Abrir conversa" should use the empty right side.
4. The timeline must look like a timeline.
5. Services leave the settings dialogs and get a page of their own.
6. The appointment is part of the service (treatment), not the other way round: one service (charge) has many
   appointments, many installments and many payments. Quotes (orçamento) are NOT part of this round.

## 2. Data
A charge (`financeiro_cobrancas`) IS the service being done for a contact. It already holds items, installments and
payments. What was missing is the appointments: they could only be attached after they happened.

- **Migrations were never applied: edit the `20261227...` files in place**, no new file. Regenerate or hand-align `lib/database.types.ts` the way the previous steps did.
- `financeiro_resolver_horario`: `incluso` is accepted for a confirmed appointment in the past OR future; `faltou` stays past only.
- `financeiro_proteger_horario`: moving an appointment drops only `faltou`. `incluso` survives a move: it is about the service, not the time.
- `financeiro_previstos` and `financeiro_previstos_total`: leave out an appointment included in a live charge (its value is already in that charge).
- `financeiro_cobrancas_do_contato` also returns `atendimentos` (jsonb array, soonest first, limit 50): the charge's own `agendamento_id` plus every `financeiro_horarios` row with `situacao = 'incluso'` pointing at it: `{id, servico, inicio, fim, status, proprio}`. `segurado` never appears. In TypeScript, `Lancamento.atendimentos`.
- `financeiro_linha_do_tempo` also returns the description of the including charge (`incluso_descricao`), null when there is none.
- When a charge is replaced by "Corrigir", the included appointments already follow it. Keep that, test it with a future one.
- The rules stay in one place: labels and situations in `lib/financeiro.ts`.

### Numbered pages
Lists of the Financeiro page and of Serviços: 10 per page, page number in the URL (`pagina`, 1 omitted), total from the server.
- `financeiro_parcelas_pagina`, `financeiro_recebidos_pagina`, `financeiro_falta_lancar`, `financeiro_previstos`, `financeiro_despesas_pagina`, `financeiro_servicos_pagina`: replace the cursor parameters by `p_pular integer default 0` (0 to 10000), same order, same index. Remove the cursor code nobody uses.
- `financeiro_parcelas_pagina` gets the filter `aberto` (late and to come together, by due date). The two chained lists on the client go away. `a_vencer` goes away if nobody else uses it.
- Totals: exact counts, one function per list or one `financeiro_total(p_lista, ...)`, whichever is smaller. Its WHERE must be the same as the page's (share it if possible, or a test that compares both). "A confirmar" keeps its capped count for the badge ("99+") and needs an exact one for its pages.
- Source: `parcelas`, `recebidos`, `faltaLancar`, `previstos`, `despesas`, `servicos` take `pagina` and return `{ itens, total }`. Hooks: one `usePagina` (`useQuery`, `keepPreviousData`, `refetchOnWindowFocus`). Page past the end (last row of the last page left) goes to the last existing page.
- The timeline, the services and payments of the sheet, the history and the pickers stay incremental: they are feeds, not tables.
- The optimistic "keep the row with Desfazer until the person leaves" of "A confirmar" and "A pagar" stays, inside the page on screen.
- Follow with an ADR (`docs/adr/2026-12-30-management-tables-use-numbered-pages.md`) and one line in `.claude/rules/engineering.md` under "Never size for a small audience": a management table (Financeiro, Serviços, Campanhas) uses `<Paginacao>` with 10 per page read on the server; feeds and chat keep the infinite scroll.

## 3. The list (Financeiro page)
One card. No inner cards, no border per row: a header line and hairlines, like `features/contatos/components/ListaClientes.tsx` and `features/campanhas/components/tabela.tsx`.

**Toolbar, one line**: search (left), then ONE `Select` "Mostrar" (`Em aberto`, `Atrasadas`, `A confirmar`, `Previstos`, `Do período`, `Recebidos`; same visibility conditions as today; "A confirmar" shows its count inside the option), then, only when there is something to confirm and that filter is not on, a quiet link "4 a confirmar" that turns it on. Far right: the segmented "A receber | A pagar" (owner only). On A pagar: `Select` (`Em aberto`, `Do período`, `Pagas`) on the left and "Nova conta" next to the segment. The underlined tabs above the list go away.

**Columns** (real `<table>`; the whole row opens the sheet through a button in the first cell stretched over the row; the action stays above it):

| List | Columns |
|---|---|
| Em aberto, Atrasadas, Do período | Cliente · Serviço (with the reference) · Parcela ("2 de 4", "Única") · Vencimento (date; when late, red "há 12 dias" under it) · Falta (bold, right; "de R$ 420,00" under it only when THIS installment was partly paid) · action "Receber" |
| Recebidos | Cliente · Serviço · Parcela · Data · Forma · Valor |
| A confirmar | Cliente · Serviço · Horário · Valor · "Atendido", "Faltou", "Mais" |
| Previstos | Cliente · Serviço · Horário · Valor (the sum line stays above the table) |
| A pagar | Conta · Vencimento (or "Paga em") · Valor · "Editar", "Paguei" / "Desfazer" |

- Numbers right aligned, `tabular-nums`. Header `text-rotulo text-ink-3`. Row height about 52px. Hover tints the row.
- The name shows once per row, one line, truncated with `title`. Red is only for late.
- "Receber" is `outline`, small, the same on every row: the primary color belongs to "Nova cobrança".
- Under 768px the table becomes rows of two lines: name and value, then service, installment and due date, action at the right. No horizontal scroll at 360px. Touch targets 44px.
- `<Paginacao>` under the table, always with "Mostrando 1 a 10 de 23". Changing filter, search, period or tab goes back to page 1. Keep the height of the table while a page loads (previous rows dimmed), no jump.

## 4. The customer sheet
Reading order: who, how much is missing, what to do now, then detail.

1. **Header**: name (`text-pagina` size), phone under it. At the right "Abrir conversa" (outline, icon) and a close X. No footer with "Fechar".
2. **Balance**: ONE leading number. "Falta" with `R$ 900,00` large; at its right, when late, the badge "R$ 300,00 atrasado". Under it a thin bar paid/total (reuse `components/ui/medidor.tsx` if it fits) and one line "R$ 700,00 pagos de R$ 1.600,00". Settled: "Tudo pago" in the good tone and the total. Not a boxed grid of three equal numbers.
3. **Tabs**: Serviços, Pagamentos.
4. **Serviços**: a list split by hairlines, never a card inside a card. Closed row: chevron at the LEFT, description, under it "Falta R$ 900,00" / "Quitado" / "Cancelada" etc., total at the right. The one opened from the list comes open.
   Open, in this order, each with a small heading:
   - items only when there is more than one, or a discount, or the item differs from the description (then the discount and total lines too). Never repeat the total/paid/missing block;
   - **Parcelas**: one line each: "2 de 4", due date, state (badge only for Paga and Atrasada; "A vencer" is plain gray text), value. The NEXT installment to receive (the first with a balance) has the only primary button of the sheet, "Registrar pagamento". The other open ones have a quiet `ghost` "Receber". Paid ones are gray;
   - **Agendamentos**: the appointments of this service: day and time, service name, state (Marcado, Atendido, Cancelado). "Incluir agendamento" opens a picker with the confirmed appointments of the contact that belong to no charge (from the timeline source). An included one (not `proprio`) has "Tirar" (undo). Section hidden when it is empty AND there is nothing to include; the button hidden in read mode, on a canceled or anonymized charge;
   - **foot**, one quiet line: "Alterar cobrança" (labelled menu, owner only: Corrigir, Dar desconto, Dividir de novo o que falta, Cancelar cobrança) and "Histórico". An action that cannot be done is not listed; when Cancelar is out because there are payments, the menu ends with the gray sentence "Para cancelar, desfaça os pagamentos antes."
5. **Pagamentos**: date and method as the line, value at the right, service under it; receipt and "Desfazer" as quiet links in the same line below. Undone ones struck and gray.

## 5. The timeline (contact card)
A vertical line with a node per event, no card per event.
- A 2px line (`bg-line`) on the left, nodes centered on it with an icon by kind and state: appointment to come (calendar, brand outline), attended/paid (check, good tone), late (danger tone), missed or canceled (X, gray), charge with no appointment (receipt), to confirm (clock, warning tone). Each icon has a text equivalent. The line is not decoration: it stops at the last event.
- Groups by month: "Janeiro de 2027", sticky is not needed. Between future and past a marker "Hoje" on the line, only when both sides are on screen.
- Event: first line service (semibold) and value at the right; second line day and time in gray ("Qui, 31/12, 09:00 às 09:30"); third line ONLY when it says something new: "Falta R$ 600,00", "Pago em 27/12", "Faltou", "Parte de Tratamento completo", "Confirmou presença". No gray badge for the ordinary state; color only for good, late and to confirm.
- An event with a charge is clickable as a whole and opens the sheet. "Atendido", "Faltou" and "Mais" only on the ones to confirm. A future appointment with no charge gets a quiet "Incluir em um serviço" (reuses the charge picker of `AcoesDoAtendimento`) when the contact has a live charge. "Desfazer" is a quiet link.
- The open balance on top stays, as the leading line of the block, with "Nova cobrança" at its right.
- Works in both surfaces (Conversas side panel, 300px and up, and Contatos) and in the dark theme.

## 6. Serviços: a page
- Route `/servicos`, owner only on the server (same guard as `/agente`), menu group "Configuração", between Agente and Equipe, icon `Tags` or similar, label "Serviços". Preview `/design/servicos`.
- Title "Serviços", search, primary "Novo serviço". Table with numbered pages: Serviço · Valor ("Sem valor" gray) · Duração ("30 min" or a gray dash-free "Não se aplica" when out of the agenda) · Na agenda (`Switch`; turning on with no duration opens the edit dialog asking for it) · menu Editar, Remover. The Duração and Na agenda columns appear only with the agenda on, or when some service is in it.
- Create and edit in ONE dialog: Nome, Valor, "A agenda oferece este serviço" and, with it on, Duração. Reuse the logic of `ConfiguracoesServicos.tsx` (`financeiro_salvar_servico`, `financeiro_remover_servico`, idempotency key, limit of 20 in the agenda, repeated name).
- `ConfiguracoesDialogo` keeps only payment methods: the button of the Financeiro says "Formas de pagamento" and the tabs go away.
- Agenda settings: the block "Serviços" becomes a read-only line list (name, duration, value) with the link "Editar em Serviços". Saving the agenda no longer sends services: `agenda_salvar_servicos` and its tests, `features/agenda/api/editaveis.ts` and what only they use go away. Turning the agenda on with no service in it is still refused on the server, with the sentence pointing at Serviços. This also ends the known limit "last save wins".
- `lerAgendaDoTenant` (the live agent's read) does not change.

## 7. Done when
- Every flow above works in `/design/financeiro`, `/design/contatos` and `/design/servicos`, light and dark, 360, 768, 1280 and 1600px.
- SQL, unit and `sem-login` tests of the touched areas pass; tests that described the old screen are rewritten, not deleted without a replacement.
- `npx tsc --noEmit --incremental false`, eslint on touched files, `npm run checar`, `npm run build` clean.
- Local commits only. No push, no deploy, no migration in production, no n8n.

## 8. What the design critique changed (30/12/2026, score of the old screens: 24 of 40)
Tokens: `text-pagina`, `text-numero`, `text-cartao`, `text-corpo`, `text-apoio`, `text-legenda`, `text-rotulo`. Spacing 4, 8, 12, 16, 24. One lead per surface. Red marks ONLY what is late. The brand color marks one action per surface.

**Page top (owner only).** The three equal number cards become ONE card with three parts split by hairlines. The figure of the side on screen (A receber or A pagar) is `text-numero`; the other two are `text-pagina`. Labels `text-rotulo` gray. "Atrasado" is `text-legenda` with only the amount in red. At 360px it is one line ("A receber R$ 620,00 · R$ 620,00 atrasado") that opens the rest. Everything the numbers do today (go to a list, the chart) stays, with a visible hover and focus.

**List.** Columns: Cliente · Serviço · Vencimento · Falta · action. "Parcela" is not a column: "2 de 4" and the reference go in `text-legenda` under the service. Cliente `text-corpo` semibold; Serviço `text-apoio` `ink-2`; "há 12 dias" in red `text-legenda` under the date; Falta `text-corpo` bold in ink, tabular. "Receber" outline `chrome`. Rows 52px. "4 a confirmar" is `brand-ghost`. The other lists follow the same shape (no Parcela column in Recebidos either).

**Sheet.** Padding 24, 24 between blocks, 8 to 12 inside.
1. Name `text-pagina`, phone `text-apoio` gray; "Abrir conversa" (outline `control`) and X at the right.
2. "Falta" `text-rotulo`, amount `text-numero` in INK, badge "R$ 300,00 atrasado" beside it, one line "R$ 700,00 pagos de R$ 1.600,00". No box and no progress bar.
3. The ONE primary right under it: "Registrar pagamento" (`brand`, `field`, full width at 360), with `text-legenda` under it saying what it pays: "Tratamento completo · 2 de 4 · venceu 18/12". It is the next installment with a balance of the charge the sheet was opened from, else the oldest open one of the contact. Not there when nothing is open.
4. Tabs, then the service rows: chevron left, name `text-cartao`, "Falta R$ 900,00" gray `text-legenda`, total `text-apoio` right.
5. Open service: "Parcelas" and "Agendamentos" (`text-rotulo`), hairline rows of 40 to 44px. Every open installment has a `ghost` "Receber"; only the late one has a badge; paid ones are gray with "Paga", no green pill.
6. Foot: "Alterar cobrança" and "Histórico", both `ghost`.
The focus ring of the sheet itself must not show as a purple line on its left edge.

**Timeline.** Newest first. The balance leads the block ("Em aberto R$ 1.500,00", `text-pagina`, the late part in red `text-apoio`), "Nova cobrança" outline at its right. The block comes before Arquivos in the contact card. Node 20px, 16 between events, 24 between months. Service `text-corpo` semibold, value `text-apoio` right, date `text-legenda`. Color: danger for late, amber for to confirm, brand outline for upcoming; what is done is GRAY, paid included. "Atendido" and "Faltou" are both outline `chrome`, "Mais" ghost. No "Desfazer" on an included appointment (the sheet has "Tirar"). Canceled ones: one gray line. 10 events, then "Ver mais".

**Serviços.** Columns: Serviço · Valor · Na agenda (`Switch`, with "30 min" beside it when on, nothing when off) · menu. The row opens the edit dialog. "Sem valor" in gray, no other filler.

## 9. The owner's adjustments after seeing it (30/12/2026, approved)
Everything in the approved preview stays. Only this changes:

1. **"4 a confirmar" next to the filter goes away.** The count stays inside the option "A confirmar" of the "Mostrar" select. Nothing beside the filter.
2. **Contatos becomes a table with numbered pages**, like the Financeiro: `<Paginacao>`, 10 per page, page in the URL, total from the server for the filter and the search on screen, the contact card stays at the right. Same columns as today. **The product owner's list Clientes (`features/central/components/ListaCentral.tsx`) too.** Conversas, Pedidos, Pipeline, the Execuções tab and the feeds stay as they are: they are queues or history, not tables.
   - Reuse one table piece: `features/financeiro/components/tabela.tsx` moves to `components/` (a move commit of its own) and Financeiro, Serviços, Contatos and Clientes use it.
   - Realtime of Contatos: an event still changes only its row. On page 1 with no search the row may take its place at the top and the last one leaves; on another page it is patched where it is. Never a jump of the page under the person's hand.
   - The open contact stays open when the page changes.
3. **The open balance must explain itself.** "Em aberto R$ 1.500,00" leaves the timeline and becomes a block of its own in the contact card, **"Financeiro"**:
   - lead: "Em aberto R$ 1.500,00", and when late "R$ 300,00 atrasado" in red;
   - under it, one hairline row per service (charge) with a balance, late first, then by due date: name and "Falta R$ 900,00" at the right; second line says WHICH part and when: "Parcela 2 de 4, R$ 300,00, venceu em 18/12" (red only when late) or "Vence em 04/01". The rows always add up to the lead. Three rows, then "Ver mais N";
   - clicking a row opens the customer sheet with that service open (parts and payments). "Ver financeiro" opens the sheet of the person; "Nova cobrança" outline. Both hidden or disabled by the same rules as today (read mode, roles);
   - nothing open: one quiet line ("Nada em aberto") with the same two actions. No charge at all: only "Nova cobrança". 
   - In the sheet, the badge "R$ 300,00 atrasado" says what it is about: the line under the primary button already names the installment; with more than one late installment it says how many ("2 parcelas atrasadas").
4. **The contact card is redesigned as a whole** (`components/FichaContato.tsx`, both surfaces: Contatos and the side panel of Conversas), with one clear hierarchy. Order: who it is (avatar, name, phone, since when, messages) with "Abrir conversa" and the tags; Entendimento (where it exists today); Dados; Financeiro; Notas; Arquivos; **Linha do tempo LAST, because it grows without end** and what is under it could not be reached. Same content, same actions, same rules; no field is removed. Blocks split by hairline and spacing, not boxes; empty blocks take one line. The design skill (`impeccable`, commands `layout` and `polish`, plus `reference/craft-floor.md`) leads it, with a critique of the result before accepting.
5. **An appointment to come says so in words**: "Agendado" on its state line in the timeline ("Agendado · Parte de Tratamento completo"), not only the calendar icon.
6. Wording: one name per action everywhere ("Dar desconto" in the menu, in the dialog title and in its button; "Desfazer pagamento" likewise).

## 10. Order of the work
One commit (local) per step, tests of the touched area green before it. The main chat only orchestrates and checks; subagents write, with the model always explicit: haiku to read and search, sonnet to implement, test and review. Agents working at the same time never share a file.

1. **Data of section 2.** The work is almost done in the branch `claude/financeiro-dados-wip`: take only `supabase/migrations/` and `features/financeiro/testes/` from it (`git checkout claude/financeiro-dados-wip -- <paths>`), check them against section 2 (they were never run to the end), finish, make `features/financeiro/testes/ponta-a-ponta.sql.test.ts` compile again. The source, hooks and memory are already in this branch and may need fixes.
2. **Serviços for real**: route `app/(app)/servicos` (owner only on the server, `loading.tsx`, full prefetch list if it reads nothing on the server), saving the agenda no longer sends services, removal of `agenda_salvar_servicos` and what only it used, the montagem flow that still edits services keeps working (it uses the editable list: keep one path to write, decide the smallest one and record it), `e2e/campanhas.design.spec.ts` menu list, route lists of the cursor, scroll and mobile specs.
3. **Adjustments 1, 3, 5 and 6** (Financeiro, timeline, new block).
4. **Adjustment 4** (contact card), after 3.
5. **Adjustment 2** (Contatos and Clientes). Both functions are live in production: a NEW migration, dated after the last one, that keeps the deployed code working (drop and recreate with the new parameter at the end, with a default, so calls by name still match; never two overloads, PostgREST would refuse both). Exact totals in new functions with the same WHERE. Time old against new on the local test database only.
6. **Docs**: ADR `docs/adr/2026-12-30-management-tables-use-numbered-pages.md` and one for "the service holds appointments, installments and payments"; the line in `engineering.md`; `CLAUDE.md` (route `/servicos`, sources), `.claude/rules/financeiro.md`, `docs/plano-financeiro.md` section 12 (release order with the new migration), `docs/handoff.md`; memory `financeiro-modulo.md`.
7. **Independent review** by a subagent that wrote nothing (sonnet): correctness, tenant isolation, money, the live agent's reads and reschedule, production compatibility of step 5, and the design against sections 3 to 9 at 360, 768, 1280 and 1600px, light and dark. Fix and review again until READY.

A business doubt this file does not cover: the simplest path, marked provisional in this file, and go on.

## 11. Done when
- Sections 2 to 9 work in the real screens' code and in `/design` (`financeiro`, `contatos`, `servicos`, `clientes`, `agenda/configuracoes`).
- Green: unit, SQL (financeiro and core suites) and the `sem-login` specs of every touched area; `npx tsc --noEmit --incremental false`, eslint on touched files, `npm run checar`, `npm run build`. Slow checks run in parallel parts.
- The review says READY.
- **Local commits only. No push, no deploy, no migration or write in production, no n8n.** This branch also carries the new visual of the whole app, which is not in `main`: publishing is the owner's decision, awake.
- The final message says what is ready, what he tests first, every provisional decision, and what publishing takes.

## 12. Usage limit and turning the machine off (the owner's order, 30/12/2026)
- Read the plan usage with `mcp__ccd_session_mgmt__get_usage` before each step and each batch of agents, and look at BOTH windows (5 hours and weekly). On 30/12 at 01:38 both were at 86%; the 5 hour one resets at 01:50 and the weekly one at 04:00 (Sao Paulo).
- **At 95% of either window**: start nothing new, let what is running finish or stop it, commit what is safe (a `WIP` commit if it is halfway), and write in section 13 where it stopped and the next step.
- Then, if that window resets within 3 hours, **wait for the reset and go on** (`ScheduleWakeup`, one long wait at a time, doing nothing meanwhile). If it does not, or at 98%, turn the machine off as below.
- **When section 11 is met AND section 14 is done (or there is no usage left for it), or stopped for good**: everything committed, preview and background jobs stopped, final message written here in section 13 as well (he reads it in the morning). Then look at the other sessions (`mcp__ccd_session_mgmt__list_sessions`): if one is `working`, wait for it to finish; it is not ours to kill. Then `shutdown /s /t 120`.
- The mark files of `docs/plano-financeiro-servico-unico.md`, section 9, are of the night before and no longer count.

## 14. With what is left: a design review of the other lists (the owner's request, 30/12/2026)
Only after section 11 is met and committed, and only while there is usage left (section 12).
1. **Survey** every screen of the app that shows a list (start: Equipe, Pedidos, Execuções and the other tabs of the central, Campanhas, the knowledge base, invoices in Perfil, quick replies, tags) with the `impeccable` critique, on `/design`, 360 and 1280px, light and dark. For each: is it a management list that should be a table with numbered pages, does it keep the hierarchy of the Financeiro, what weighs too much.
2. **Improve the DESIGN only**, worst first, one screen per commit so each can be undone alone, reusing the shared table and `<Paginacao>`. Allowed: layout, hierarchy, spacing, table form. Not allowed: business rules, texts that change meaning, removing data or actions, SQL or routes. A list that needs new SQL to have pages gets the table look and is written down as a proposal.
3. **Never change** Conversas, Pipeline and the open conversation. Pedidos is a work queue: only write the opinion, do not turn it into a table.
4. Each changed screen: its `sem-login` spec green, screenshots looked at, and the same independent review for the set.
5. In section 13 write a short table for him: screen, what was wrong, what changed or what is proposed, commit.

## 13. Progress
- Step 1 (data of section 2): `31c7623`. The shared table moved to `components/tabela.tsx`: `e8f05c4`.
- Step 2 (Serviços for real): `e7d2c8c`.
- Step 3 (adjustments 1, 3, 5, 6): `b670107`.
- Step 5 (Contatos and Clientes as tables): `ae9a4e3`, before step 4 because they shared no file.
- Step 6 (docs): `387bb8f`.
- Step 4 (contact card): `11fdf4d`.
- Step 7 (independent review, two rounds): one blocker found and fixed, a rescheduled "Já incluso" appointment could be charged twice (`23957c0`); bursts and stale rows in Contatos and two cases of the montagem (`0b83ada`); page numbers and touch targets on the phone (`36562eb`). Verdict: READY.
- Section 14: done, one screen per commit (table below), reviewed: READY.
- Last full run: sem-login 1355 passed, SQL 268, unit 1204; tsc, eslint, checar and build clean. After it, two small accessibility fixes with 482 screen tests green.

### Mensagem final para o Franck (30/12/2026)
**Pronto, em commits locais na branch `claude/financeiro`.** Nada foi publicado, nenhuma migration aplicada em produção, n8n intocado. As telas foram provadas com dados de exemplo e o banco no Postgres de teste; nenhuma foi usada ainda com dados reais.

**Teste primeiro, nesta ordem:**
1. `/design/contatos` com um contato aberto: a ficha nova e o bloco Financeiro.
2. `/design/financeiro`: o filtro único, as páginas e a ficha do cliente.
3. `/design/servicos`, depois `/design/clientes`, no computador e no celular.

**A revisão achou um erro de dinheiro, já corrigido:** um atendimento "Já incluso" que fosse remarcado voltava como se não tivesse sido cobrado e podia ser cobrado duas vezes.

**Seção 14, o visual das outras listas** (cada commit se desfaz sozinho):

| Tela | O que estava errado | O que mudou | Commit |
|---|---|---|---|
| Equipe | caixas dentro do cartão, convite pesando mais que a lista, e-mail cortado no celular | tabela de membros, convite sem caixa, e-mail inteiro | `ced8e67` |
| Histórico de pagamentos (Perfil) | cerca de 140px por fatura no celular | tabela, cerca de 90px por fatura | `6e8d09d` |
| Abas do cliente (central) | "Financeiro" cortada e "Ações" fora da tela no celular | a faixa rola de lado e mostra a aba aberta | `0fbfd12` |
| Clientes no celular | 7 linhas por empresa | informações agrupadas em menos linhas | `0f9124f` |
| Execuções | um cartão por execução | um cartão só, com linhas finas | `ba6817d` |
| Pedidos abertos (central) | caixa dentro de caixa | linhas finas | `7b9c4fd` |

Ficaram como estão, por já estarem boas: Campanhas, base de conhecimento e Pedidos (é fila de trabalho, não vale virar tabela).
Propostas, não feitas: páginas numeradas na Equipe pedem SQL novo; no histórico de pagamentos pedem um total que a rota de cobrança não devolve hoje.

**Decisões provisórias:** a lista em "Provisional decisions", logo abaixo.

**Para publicar** (a ordem completa está em `docs/plano-financeiro.md`, seção 12):
1. Decidir se o visual novo do app inteiro vai junto: ele está nesta branch e não está na `main`.
2. Procurar serviços ativos com nome repetido na mesma empresa e resolver à mão; se houver, a migration falha.
3. Fora do horário de atendimento, aplicar todas as migrations ANTES do código, inclusive `20261230120000_listas_em_paginas.sql`, e publicar logo em seguida. Se o código subir antes, o agente no ar perde a agenda.
4. Fechar as abas abertas nas configurações da agenda antes de publicar: a aba antiga dá erro ao salvar.
5. Rodar os testes logados, que usam o banco real e não rodaram nesta noite.

**Visto e não mexido:** na prévia de Conversas a 768px a coluna da conversa fica espremida e corta a caixa de escrever. Não conferi se já era assim na `main`.

### Provisional decisions
- The montagem writes services line by line through the Serviços routes and, with Agenda unchecked, does not save typed lines.
- A canceled charge shows only the appointment that created it.
- "Ver financeiro" opens the sheet at the first open service, else the newest charge.
- A single installment row says only "Venceu em 18/11"; with several late ones the row names the oldest.
- Read mode with no charge says "Nenhuma cobrança".
- "Ver mais N" shows all at once.
- Contatos below 1024px shows the list or the contact.
- Totals of a filtered Contatos view refresh on a new or deleted contact and on focus, not on every message.
- After deleting a contact the page has 9 rows until the next read.
- In the montagem, swapping the names of two services is refused ("já existe"): one of them is renamed first.
- Contatos now moves a row live, on the tenant channel that already existed; before it only read again on focus.
- "Nenhum arquivo recebido ainda." is a new sentence; with no files the three tabs of Arquivos are hidden.

## 15. The contact card in tabs, who owes in Contatos, and Serviços beside its list (30/12/2026, approved: "Direção A")

The reference is the prototype `docs/prototipo-ficha-e-servicos/direcao-a.html`. The owner asked for all of it, database included. This section wins over sections 5 and 6 where they differ.

- **Contatos, list**: column "Em aberto" (open balance, and under it what is late), and the filters "Todos", "Em aberto" and "Com atraso" in sight; the other filters stay in the filter button. Tags and completeness only show when the list has the width. With nobody open the list takes the whole screen.
- **Contact card** (Contatos only; the conversation keeps the stacked card, same blocks): tabs Resumo, Financeiro, Dados, Memória, Histórico, each with its address (`aba`, and `ver` inside Financeiro). A visited tab stays mounted, so typed text survives.
- **Resumo**: what the AI understood, "Para resolver" (late payment, appointment nobody answered, what the AI left pending; hidden when empty), the money in one bar, the next appointment, notes.
- **Financeiro**: A receber (by month, the late one on top), Por serviço, Pagamentos. Registering a payment and creating a charge open in place, not in a dialog.
- **Serviços**: the list with description, price and agenda; the open service beside it (`servico` in the URL), read or edited there. New fields: `descricao` (300), `inclui` (600, one per line), `combinar_antes` (200). They are for the team: the AI does not read them.
- **Out for now** (owner): the preview "Como fica no WhatsApp".
- SQL: `financeiro_abertos` (balances of the phones of one page), `financeiro_devedores` (who owes, for the filters), texts in `financeiro_salvar_servico` (null keeps, empty clears).

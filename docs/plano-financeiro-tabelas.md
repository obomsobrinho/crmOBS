# Financeiro: tables, one place for services, and the service as the parent

Owner's feedback of 30/12/2026 on the preview. Extends `docs/plano-financeiro-servico-unico.md`; where
the two disagree, this file wins. Screen strings in Portuguese, no em or en dash.

**Order (owner, 30/12/2026): the design is closed first on `/design`, he approves it, only then the rest (SQL, routes, tests, section 2) is implemented.** The data work already started is parked in the branch `claude/financeiro-dados-wip`.

**Section 8 (the design critique) wins over sections 3 to 6 where they disagree.**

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

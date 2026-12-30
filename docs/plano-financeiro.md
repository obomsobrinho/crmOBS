# Plan: Financeiro (the tenant's own receivables and payables)

**Status: 27/12/2026. The owner delegated the open points ("siga o que o Simples Dental normalmente
faz, mas de uma forma que o advogado consiga usar também") and ordered the build after a subagent
review (done the same day: 5 blockers and 13 fixes, then 3 more in a second reading, all applied here). Being built on branch `claude/financeiro`. NOT merged, NOT deployed, migrations NOT applied: see
section 12.** Section 2 separates what he decided from what was chosen for him.
**Second round built on 28/12/2026 (section 0). Below it, a line marked REPLACED is history: do not follow it.**

**Sixth round (2026-12-29), built on the branch, nothing applied or deployed: `docs/plano-financeiro-servico-unico.md` (it wins over this file).**

## 0. Second round (28/12/2026): the simpler model. WINS over anything below that differs

The owner used the preview and simplified it. Decided by him:
| # | Decision |
|---|---|
| S1 | Money fields format while typing (digits fill from the cents, as in bank apps: 1, 0, 0, 0, 0 shows 100,00; never raw digits). |
| S2 | A down payment is never larger than the total. |
| S3 | Opening something shows the TOTAL, what was paid and what is missing, not only what is missing. |
| S4 | "Receber" confuses (it reads as "I will charge"). The action is "Registrar pagamento". |
| S5 | Splitting creates SEPARATE simple charges, each with its date: 300 today plus 3 of 300 is "1 de 4" to "4 de 4", never "Entrada" plus "1 de 3". |
| S6 | A card paid in installments is ONE payment, recorded as "Cartão de crédito, 3x". |
| S7 | Discount is on the whole treatment, never on one part. |
| S8 | Opening the CUSTOMER shows the history: the services done and the payments made, tied together. |
| S9 | Services: type any name or search a list of saved ones, which covers clinic and law office. |
| S10 | A late bill of an earlier month counts in "a pagar no mês". |
| S11 | The endless monthly charge is out ("não vai acontecer"): no Mensal option, no daily job. A fixed fee is split like anything else. |
| S12 | A contact that becomes the notices number leaves the lists and stays in the totals. |

Idea noted, not decided: collecting from late customers on WhatsApp lives in the future Follow-up (list the
late ones, message ready for each), under the active messaging rules of `CLAUDE.md`.

**Reference** (Simples Dental help center, read again 28/12/2026): a budget receives procedures found by
search, a discount for the budget, then "Parcelar" with a down payment; approving creates debts in the
patient record; a debt links back to its treatment.

### Model
- `financeiro_cobrancas` = one **lançamento**: the services done for one customer, total, discount, final value.
- `financeiro_itens` (new) = the services of it: `cobranca_id`, `nome` (1 to 120), `valor` >= 0, `ordem`. 1 to 20.
  `descricao` is built from the names. The sum of the items is `valor_bruto`; `desconto` (whole) is a column of the
  lançamento, below the sum, with an optional reason; the parts sum exactly `valor_bruto - desconto`.
- `financeiro_parcelas` = the simple charges, "n de N" when N > 1, kinds `parte` and `exito` only.
- `financeiro_servicos` (new) = the saved list: `nome`, `preco` null, `ativo`, unique by `(client_id, sem_acento(nome))`
  among active ones. Any member reads. Creating a lançamento saves an unknown name with the value typed as **(REPLACED: no `financeiro_servicos` and no separate "Serviços" dialog: the one list is `agenda_servicos`; `docs/plano-financeiro-servico-unico.md`, section 2)**
  the suggested price; it never changes the price of a saved one. The owner renames, prices and removes in a "Serviços" dialog.
  `agenda_servicos.preco` is REMOVED: one price list only. A past appointment suggests the saved service with
  the same name; the active agenda services also appear in the search, without duplicates. **(REPLACED: `agenda_servicos` has `preco` and is that list; `docs/plano-financeiro-servico-unico.md`, section 2)**
- `financeiro_pagamentos.vezes` smallint null, 2 to 24, only with `cartao_credito`. The whole value counts on the payment date.
- Discount given later (owner, reason): on the open balance of the whole lançamento, taken from the LAST part
  backwards (technical choice). A part brought to zero with nothing paid shows "Abatida" and is not in Pagas.
- Partial payment and the excess rule stay as in section 4. Renegotiate stays, as "Dividir de novo o que falta".
- Removed: `mensal_*` columns, `financeiro_encerrar_mensal`, `financeiro_gerar_mensais`, the schedule migration, the kinds `unica|entrada|parcela|mensal`.
- Success percentage stays as an optional choice.
- Contact deletion also turns the item names into "Contato apagado"; the saved list is not personal data and stays.

### Screens
- **Nova cobrança**: customer; services (search or type, value, "Adicionar outro"); discount (optional); the final total large;
  "À vista" or "Dividir". Dividir asks the down payment (optional, below the total, refused live with the reason) and in how many times IN TOTAL,
  and lists "1 de 4" with date and value, editable. Reference and success sit under "Mais opções".
- **Registrar pagamento**: title with customer and service, value, method; credit card opens "Em quantas vezes" (1x default). Button "Confirmar pagamento".
- **Customer sheet** (replaces the charge sheet; opens from any row, from the contact card and by URL): name, conversation link;
  three numbers Total, Pago, Falta (late in the state color); tabs **Serviços** and **Pagamentos**. Serviços: one card per lançamento, newest first,
  with date, services and values, discount, total, paid, missing, its parts with state and "Registrar pagamento"; owner actions
  (desconto no total, dividir de novo, cancelar) in one menu per card. Pagamentos: every payment of the customer, newest first, date,
  method with "3x", value, of which service, receipt, undo (owner). Coming from a row, that card is open and in view.
- The list row shows the service, "2 de 4", the value missing and, when there is more than one part or a partial payment, "de R$ total".
- Tabs, permissions, preview, mobile and copy rules of sections 8 and 9 stay.

## 0d. Fifth round (2026-12-29): it wins over 0c and everything below

The owner found "Paga depois / Pagou agora / Dividir" confusing (splitting and paying now overlap: a split at
the counter is normally the credit card) and the cards too tall. He asked for a market reading first.

**Market reading.** Mais Terapias: the entry has "Status atual" ("Em aberto" / "Recebido"), "Como será
recebido?" (the method) and an optional "Parcelamento" ("À vista" / "Parcelado"); a card in N times is one
entry with the full value. 4Medic: "Pago" yes or no, the method, and "Pagamento restante" for what stays open.
iClinic: "forma de pagamento" and "recebido"; "Parcelar" with an optional "entrada". Conta Azul: payables and
receivables apart, each with late, open and done.

- **Two situations only: "A receber" and "Já recebido".** A receber: "Parcelas" (À vista, 2x, 3x) and the due date; split, each line has its own and the first drags the others.
  Já recebido: value received, date, "Forma de pagamento" and, on the credit card, "Parcelas no cartão" (one
  payment, full value). Received less than the total: "Falta receber R$ x" with its own due date and "Parcelas"; that
  is the down payment, so the separate "Entrada" field is gone. In two or more, the part received is
  installment 1 and the payment falls on it.
- The same payment fields serve "Registrar pagamento".
- What is left never falls due before the payment date.
- **One short row of cards: "A receber", "A pagar", "Saldo"** (received minus paid). The two first have the same
  shape and rule: what is owed in the period, plus the late ones when it is running today; below, "Atrasado" (only
  in the running period) and "Recebido" or "Pago". (P) The chart, the comparison and the methods open in "Ver gráfico";
  the phone shows the two first cards.
- (P) "Falta receber, no total" left the cards; the list "Em aberto" still shows every open installment. "Vencem no
  período" is now "Do período" in both tabs, and adds up to its card.

## 0c. Fourth round (2026-12-29): it wins over 0b, over 0 and over the rest

What the owner asked after testing, and how it was answered. The answers marked (P) are proposals of the
implementation, PROVISIONAL until the owner confirms them.

- **Paying at once is part of "Nova cobrança".** The form asks how it stands: "Paga depois" (due date),
  "Pagou agora" (value paid, method, card times, date) or "Dividir". Charge and payment go in ONE
  transaction with one key (`financeiro_criar_cobranca.p_pagamento`): a retry never records either twice and
  a refused payment leaves no charge. (P) A smaller value leaves the rest open, with its own due date.
  (P) In a split, the down payment or the first installment can be marked as already paid.
  "Salvar e registrar pagamento" and its second dialog are gone. "Paga depois" is the default, so money is
  never recorded without choosing the method.
- **"Falta lançar" is gone as a place (P).** Every attendance is a service. The ones with no value yet are
  the filter "Sem valor" (second in the row, with its count) inside "A receber": "Informar valor", "Faltou" or "Não cobrei". "Não cobrei" opens the **(REPLACED: the filter is "A confirmar", with Atendido, Faltou, Já incluso, Não cobrei; `docs/plano-financeiro-servico-unico.md`, section 3)**
  same form at 0,00 and saves a courtesy, so the service stays in the customer's history. The situation
  `sem_cobranca` does not exist any more. The charge is still born after the appointment (O1).
- **One period for the whole screen**: day, week (Monday to Sunday), month or two chosen dates, at most 366
  days (`lib/financeiro-periodo.ts`). It drives the cards, the chart, "Vencem no período", "Recebidos" and
  "Pagas". "Atrasado", "Falta receber" and the open bills are of today. The period of today is not written in the URL.
- **"Entrou" is compared with the period before (P)**, only up to the days already lived; one day is compared
  with the same weekday of the week before.
- **Cards in the language of the Painel (P)**: what came in with the chart per day (per month above 62 days)
  and the methods; what is still to receive, late against in time; what was left and the bills. Each
  number opens the list that adds up to it: "Contas a pagar" opens "Do período" (the late ones come along in the
  period of today), beside "Em aberto" (every open bill) and "Pagas". The phone shows three numbers and "Ver gráfico e contas".
- **Every field of "Nova cobrança" has the same height**, and the contact field has its label.

## 0b. Third round (29/12/2026): gaps found by three reviews. WINS over section 0 where it differs

The owner asked for a finished version instead of one more round with him, so these are the builder's
choices, PROVISIONAL like table 2b, each easy to undo.
| # | Choice | Why |
|---|---|---|
| T1 | Discount is owner only, at creation too (403; the attendant does not see the field) | Same rule as the discount given later |
| T2 | A lançamento may be worth zero ("Cortesia"): no parts, in the customer's history, in no total | The history must show every service done |
| T3 | The owner sees "Quem fez o quê" inside each lançamento (created, received, undone, discount, split, canceled, fixed) | The record existed with no screen |
| T4 | "Corrigir" (owner, only with no valid payment): the form opens filled; saving cancels the old one and creates the new one in ONE transaction, tied in the history | A typing mistake is the most common need |
| T5 | The filter "Pagas" becomes "Recebidos": every valid payment of the month in the selector, newest first, partial ones included, so the list explains "Entrou" | Pagas listed parts, never the money |
| T6 | The owner sees "Em aberto: total" (all open balance, any date) | "How much do they owe me in all?" had no answer |
| T7 | Replacing a receipt is owner only; attaching the first one stays open to all | A replaced file is gone |
| T8 | "Paguei" on a bill asks the date (today by default) and the row offers "Desfazer" | One click changed the month with no way back in view |
| T9 | The dialog of a payment stays open until the answer; every save shows a short confirmation | A lost answer could register the money twice |

Data rules added: contact deletion and charge creation take the same advisory lock per company and phone, and
creation refuses a contact that no longer exists; a charge from the agenda uses the phone spelling of the
existing contact (`grafiasDeDigitos`); the database itself refuses to move or cancel a charged appointment; lists,
search and sheet show the CURRENT contact name, the snapshot only when there is none.

## 1. The problem

The owner of a small clinic or law office cannot tell, without a notebook and a spreadsheet, **who
paid, how much is missing, who owes and for how long, and how much came in this month**. If the
spreadsheet is still needed after this module, it failed. This is not an accounting system.

Not to be confused with the Atenda subscription (`lib/billing.ts`, `lib/asaas.ts`, `billing_events`):
separate names, tables, routes and screens. Everything here is prefixed `financeiro_`.

Out of this version: invoices (nota fiscal), health insurance, commission and split per professional
(next in line: section 11 keeps the door open), stock, bank reconciliation, DRE, medical records,
legal documents, any payment processing (no Pix generation, boleto, link, card or the tenant's Asaas).

## 2. Decisions

### 2a. Decided by the owner (27/12/2026)
| # | Decision |
|---|---|
| O1 | The charge is created AFTER the appointment: the person opens it, writes what was done and the value. It is not born when the slot is booked. |
| O2 | A charge can exist without the agenda (from a deal, or by hand). |
| O3 | A payment can be partial or total and records its value and HOW it was paid (Pix, card etc.). Replaces the earlier "payment method is not controlled". Recording only: Atenda processes nothing. |
| O4 | Deals accepted: single payment, down payment plus installments, ~~monthly~~ (REPLACED by S11), percentage on success. |
| O5 | Recording a payment settles balance, installments and totals by itself. Receipt file is optional. |
| O6 | The owner sees what came in, what is coming, who owes and for how long. Payables are simple, to show what is left. |
| O7 | The AI does not state a balance, confirm a payment or settle anything. |

### 2b. Chosen for him, PROVISIONAL, to confirm on his return
Each is the option that is easiest to undo. None may be described as his decision.
| # | Question | Chosen | Consequence | Alternative |
|---|---|---|---|---|
| P1 | A past appointment nobody charged | List "Falta lançar" until someone picks Lançar valor, Faltou or Sem cobrança | One step per appointment, nothing is lost | Only from the agenda: an oversight stays invisible **(REPLACED: now the filter "A confirmar"; `docs/plano-financeiro-servico-unico.md`, section 3)** |
| P2 | WhatsApp payment reminder | Not in this version | Collecting stays manual | A later phase, under the active messaging rules of `CLAUDE.md` |
| P3 | Receipt the customer sends in the chat | Manual: the team attaches the file | Nothing is settled by mistake | Suggest the settlement for a person to confirm |
| P4 | What the attendant sees | Charges and payments of each contact and the lists; no company totals, no payables | The receptionist works, the revenue stays with the owner. Not a secret: someone who reads every charge can add them up | Show totals to everyone |
| P5 | Plans | All plans, nothing enforced (same as the agenda) | No sales lever yet | Restrict to Profissional and Avançado |
| P6 | Lawyer's contract or case | A deal inside the contact, with an optional free reference (case number) | No new registry to fill in | Own registry of cases |
| P7 | No-show | "Faltou" closes the appointment with no charge. Whoever charges a no-show uses "Lançar valor" | Nobody is charged by mistake | Automatic no-show fee |
| P8 | Paying more than the charge owes | Refused, saying how much is missing. Inside one charge the excess goes to the next installments | No customer credit exists | Keep credit for later |
| P9 | Undo payment, discount, renegotiate, cancel charge | Owner only | The attendant asks the owner to fix a mistake | Allow the attendant |
| P10 | Deleting a contact | What was received stays, without name, phone, description, reference or receipt; what was still owed is written off ~~and its monthly charge ends~~ (S11) | The month's totals do not change after a deletion and no debt is left with no one to collect from | Refuse to delete, or delete the values too |
| P11 | Methods in the list | Pix, dinheiro, cartão de crédito, cartão de débito, transferência, boleto, outro; required | He named Pix and card; the rest is completed | Another list, or optional **(REPLACED: four ready methods plus the company's own; `docs/plano-financeiro-servico-unico.md`, section 4)** |
| P12 | Date of a payment | Today or before, never future | A post-dated payment is an installment with that due date | Allow future dates |
| P13 | Service price | Only the owner edits it (in the "Serviços" dialog of Financeiro, section 0) | Charging with a new name saves it with the value typed | Attendant too **(REPLACED: the list is edited in Configurações of Financeiro and in the agenda settings; `docs/plano-financeiro-servico-unico.md`, section 2 and 4)** |
| P14 | Receipt file | JPG, PNG, WebP or PDF up to 10 MB, one per payment | Covers photo and bank PDF | More files or types |

Reference: Simples Dental help center (read 27/12/2026). A debt lives in the patient's record, comes
from an approved budget or by hand; "Receber" asks method and value; a partial payment leaves the
rest open; "Parcelar" sets number and due dates with an editable first installment; a payment is
canceled before its debt can be deleted. Taken: that flow. Changed: a partial payment keeps the SAME
installment open with its balance, instead of creating a second debt, so history reads in one line;
nothing is deleted, only canceled with a reason. No-show, permissions and expenses were not found there.

## 3. Two real days, with clicks

**The click counts stand; labels and fields follow section 0 ("Receber" is "Registrar pagamento", "Parcelado" is "Dividir", "Salvar e receber" is "Salvar e registrar pagamento", "Confirmar" is "Confirmar pagamento", there is no monthly charge).**

"Clicks" counts taps, not typing, starting from the menu. These are acceptance criteria. The method is
a row of one-tap buttons, never a select.

**Reception of a clinic**
1. 9h appointment ended. Financeiro (1), Falta lançar (2), Lançar valor (3). Description and price come
   filled from the service. She adjusts what was done, Salvar e receber (4). Value filled, Pix (5),
   Confirmar (6). **6 clicks**, 4 for each next appointment of the list. From the agenda: the slot,
   Lançar valor, Salvar e receber, Pix, Confirmar.
2. Treatment of R$ 1.200, R$ 300 down and 3 more ("1 de 4" to "4 de 4"): the same path plus "Dividir", types 300 and 4, checks the dates in the preview. **7 clicks.** The value to pay comes filled with the first part (300), never with the 1.200. Next month: Financeiro, Registrar pagamento on the row, method, Confirmar pagamento. **4.**
   3, checks the dates in the preview. **7 clicks.** The value to receive comes filled with the DOWN
   PAYMENT (300), never with the 1.200. Next month: Financeiro, Receber on the row, method, Confirmar. **4.**
3. No-show: **Faltou, 1 click** inside the list, with "Desfazer" in the row until she leaves the screen.
4. Reschedule: done in the agenda as today. The old slot is canceled and never enters "Falta lançar"; **(REPLACED: "Falta lançar" of these days is "A confirmar", with "Atendido" opening the charge; `docs/plano-financeiro-servico-unico.md`, section 3)**
   the new one enters after it ends.
5. Pays R$ 100 of R$ 300: she changes the value before confirming. The installment shows "Falta R$ 200".

**A lawyer without the agenda**
1. Contract: Contatos, the contact, Nova cobrança. Service "Ação trabalhista", value, "Dividir" if split, "Mais opções" for the reference (case number) and the success percentage, Salvar.
   case number, "Parcelado" and/or "Mensal" (4), "Percentual no êxito" (5) types 30, Salvar (6). The same
   charge accepts down payment, installments, monthly and success together. **6 clicks, 7 with both.**
2. Every due date: Financeiro, Registrar pagamento, method, Confirmar pagamento. **4 clicks.** A fixed fee is split like anything else (S11).
3. Case won: contact, the charge, Definir êxito, types the amount obtained, sees 30% computed, due date,
   Salvar. It becomes a normal installment. Until then it shows "Êxito: 30%, a definir" and is in no
   total. Lost: "Encerrar sem êxito".

## 4. Charging rules (one pure module, `lib/financeiro.ts`; SQL repeats only what is marked)

**Vocabulary on screen:** Cobrança, Serviço, Êxito, Registrar pagamento, Falta lançar, A receber, A pagar, parts as "1 de 4". Never "paciente", "consulta", "honorário", "processo" as fixed text. ("Entrada" only names the down payment field; no list row says it, S5.) **(REPLACED: "Falta lançar" is "A confirmar"; "Previsto" and "Já incluso" were added; `docs/plano-financeiro-servico-unico.md`, section 3)**
receber, A pagar. Never "paciente", "consulta", "honorário", "processo" as fixed text. Placeholders
use "O que foi feito ou combinado" and "Referência (opcional)".

- **Charge** (`cobranca`): what was done or agreed, for one contact. It holds installments.
- **Installment** (`parcela`): value, due date, kind `parte|exito` (S5, S11).
  `saldo = valor - desconto - renegociado - pago`, 0 when canceled. State is derived, never stored:
  `cancelada`, `renegociada` (saldo 0, renegociado > 0), `paga` (saldo 0 otherwise), `atrasada` (saldo > 0 and due date before today in São Paulo),
  `a_vencer`. Due today is not late.
- **À vista**: one part, due today by default.
- **Dividir**: optional down payment, BELOW the total (S2), and how many times IN TOTAL (up to 60), every part a simple one (S5). Remaining cents go to the
  FIRST installment: 100,00 in 3 = 33,34 + 33,33 + 33,33. Dates are monthly from the first due date,
  anchored to the original day and clamped (31/01, 28/02, 31/03). Every value and date is editable in
  the preview; the sum must equal the total, or saving is blocked with the difference shown.
- ~~**Monthly**: value, first due date, optional number of months (1 to 120). With no end, 12 months are~~ **(REPLACED, S11, no monthly charge: do not follow)**
  ~~created and a daily database job keeps 12 ahead. "Encerrar mensalidade" (from a date) cancels the~~
  ~~untouched `mensal` installments due after it (never `entrada`, `parcela` or `exito`), sets `mensal_ate` and turns `mensal_sem_fim` off, so the job never~~
  ~~brings them back. A new one is the month after the last `mensal` one, clamped to `mensal_dia`, `numero = max + 1` counting canceled rows. No price adjustment in this version: close and open another.~~
- **Success**: percentage above 0 up to 100, two decimals. "Definir êxito" takes the base amount, computes
  `round half up` in cents, creates an `exito` installment. Defining again cancels the previous
  one, only while it has no valid payment. "Encerrar sem êxito" is the same function with no base
  amount: the situation becomes `sem_exito`, and it can still be defined later.
- **Payment**: value above 0, date (today by default, never future), method
  `pix|dinheiro|cartao_credito|cartao_debito|transferencia|boleto|outro` (required, no default), **(REPLACED: ready `pix|cartao_credito|cartao_debito|dinheiro` or a custom one of the company; a single active one comes chosen; `docs/plano-financeiro-servico-unico.md`, section 4)**
  optional note. The dialog opens with the balance of the chosen installment (or the first open one by
  due date), never of the whole charge. The excess goes to the other open ones of the SAME charge by due
  date, ~~skipping `mensal` ones due after the current month~~ (S11) (a person who wants to pay ahead chooses
  that installment), and the dialog shows where each part goes before confirming. Above what those can take is refused (P8). One receipt of money can
  produce several rows, tied by `recebimento_id`.
- **Undo a payment** (estorno): reason required; ALL rows of the `recebimento_id` are marked, never
  deleted; the balance returns. Past months change, because the undone payment leaves its month.
  ~~Undoing on an installment past the end of a closed monthly charge reopens it, and the owner sees it as open.~~ (S11)
- **Discount**: on the WHOLE charge (S7), up to what is still open, taken from the last part backwards, reason required (optional at creation).
- **No zero**: every installment is above 0; a split that would create a zero installment is refused.
- **Renegotiate**: takes the whole open balance of the charge, new installments summing exactly it.
  Old ones get `renegociado = saldo`; what was paid stays. ~~Never touches an endless monthly charge~~ (S11)
  ~~(close it first).~~
- **Cancel a charge**: reason required; refused while it has a valid payment (undo it first).
- **Appointment**: only `confirmado`, with `fim <= now()`, can be charged or resolved. At most one
  live charge per appointment. Canceling the charge returns the appointment to "Falta lançar". **(REPLACED: the appointment returns to "A confirmar"; `docs/plano-financeiro-servico-unico.md`, section 3)**
  An appointment with a live charge can no longer be canceled or moved by the team route (409, "este horário
  já tem cobrança"): moving it would charge twice. The AI only touches future slots.
  `segurado` and `cancelado` never enter. Launching a charge clears "Faltou" or "Sem cobrança". **(REPLACED: the answers are "Faltou" and "Já incluso"; a courtesy is a charge worth zero; `docs/plano-financeiro-servico-unico.md`, section 3)**
- **Service without a price**: the value field comes empty and is required. "Sem cobrança" is the way **(REPLACED: "Não cobrei" says zero; a service with no price receives the first value typed; `docs/plano-financeiro-servico-unico.md`, section 2 and 3)**
  to say zero. The service price is only a suggestion: changing it changes no existing charge.
- **Notices number** (`lib/avisos.ts`) never receives a charge (route) nor enters the lists: the reads take
  `p_fora text[]` with its spellings, as the Contatos list does.
- **No backlog on launch day**: production had 0 appointments on 27/12/2026, so the list starts empty and
  needs no start date. Recheck before the release; if there are past ones, he chooses the start date.

## 5. Data

Money is `bigint` in integer cents, constraint between 0 and 100000000000. Due and payment dates are
civil `date`; "today" is `(now() at time zone 'America/Sao_Paulo')::date` in SQL and `diaIsoSP` in TS.

| Table | Columns beyond `id bigint identity`, `client_id uuid not null -> clients on delete cascade`, `created_at` |
|---|---|
| `financeiro_cobrancas` | `phone text` (null only when anonymized), `contato_nome` (snapshot), `descricao` (built from the item names, 1 to 200), `referencia`, `agendamento_id`, `valor_bruto`, `desconto`, `desconto_motivo`, `exito_percentual`, `exito_base`, `exito_situacao`, `chave`, `criado_por`, cancel and anonymization columns. No `mensal_*` (S11) |
| `financeiro_itens` | `cobranca_id`, `nome`, `valor`, `ordem` (section 0) |
| `financeiro_servicos` | `nome`, `preco` null, `ativo` (section 0) **(REPLACED: the table does not exist: `agenda_servicos`; `docs/plano-financeiro-servico-unico.md`, section 2)** |
| `financeiro_parcelas` | `cobranca_id`, `numero`, `tipo`, `vencimento`, `valor`, `desconto`, `renegociado`, `pago` (all default 0 but `valor`), `saldo` generated stored, `busca text`, `cancelada_em` |
| `financeiro_pagamentos` | `cobranca_id`, `parcela_id`, `recebimento_id uuid`, `valor`, `pago_em date`, `forma`, `vezes` (null, 2 to 24, credit card only), `observacao` (up to 200), `comprovante_path`, `registrado_por`, `estornado_em`, `estornado_por`, `motivo_estorno` **(REPLACED: `forma` is a ready one or `personalizada`, with `forma_id` and `forma_nome`; new tables `financeiro_config` and `financeiro_formas`; `docs/plano-financeiro-servico-unico.md`, section 4)** |
| `financeiro_horarios` | `agendamento_id` unique `-> agendamentos on delete cascade`, `situacao` (`faltou|sem_cobranca`), `por` **(REPLACED: `situacao` is `faltou` or `incluso`, the latter with `cobranca_id`; `docs/plano-financeiro-servico-unico.md`, section 3)** |
| `financeiro_despesas` | `descricao`, `valor`, `vencimento`, `pago_em`, `chave uuid`, `criado_por`, `cancelada_em` |
| `financeiro_eventos` | `entidade`, `entidade_id`, `acao`, `chave uuid`, `detalhe jsonb`, `por uuid`, `por_nome` (snapshot) |
| `agenda_servicos` | ~~new `preco bigint` null~~ (REMOVED, section 0: one price list) **(REPLACED: it gains `preco` and `na_agenda`, `duracao_min` becomes nullable; `docs/plano-financeiro-servico-unico.md`, section 2)** |

- **Isolation**: composite foreign keys, so a row never points at another company nor at another charge:
  installments `(client_id, cobranca_id)`, payments `(client_id, cobranca_id, parcela_id)`. `agendamentos`
  gains `unique (client_id, id)`; charges reference it with `on delete set null (agendamento_id)` (only that
  column, never `client_id`), `financeiro_horarios` with cascade. RLS on in all, policies with
  `(select auth.uid())`; no grant to `anon`.
- **Checks**: `valor > 0`; `desconto + renegociado + pago <= valor`; each one `>= 0`.
- **Read** (`authenticated`, select only): cobrancas, parcelas, pagamentos and horarios for any member
  of the tenant; despesas and eventos only where `user_clients.role = 'dono'`.
- **Write**: only `service_role`, through the functions below, called by the routes. No browser write.
- **Nothing vanishes**: no delete path except the company purge. Each function writes one
  `financeiro_eventos` row in the same transaction, with who, when and before/after values.
  `detalhe` holds only ids, cents, dates, kinds and method: never name, phone, description, reference, note,
  reason or file path, so the anonymization does not need to rewrite it.
- **Concurrency and repetition**: each function locks the charge (`select ... for update`), THEN looks for
  the key, THEN acts. Every write carries a uuid made by the browser when the dialog opens. If it was
  already used, the function returns the first result and changes nothing; the same key with another value
  is refused (409). Payments look for `recebimento_id` on the charge BEFORE choosing installments, because
  the unique index alone would let a retry spill onto the next one and count the money twice. Charges and
  expenses keep the key in `chave`, with `unique (client_id, chave)`: with no row to lock yet, two simultaneous
  clicks are stopped by the index, and the conflict returns the first result (409 if the values differ); discount, renegotiation, success and undo keep it in
  `financeiro_eventos.chave`, unique per company. One live charge per appointment is a partial unique index.
- **Paid invariant**: `parcela.pago` = sum of its non-reversed payments. Only the functions write it; a SQL test checks it.

Functions (all `p_client_id` first, `p_por uuid`, `set search_path = ''`, execute only for `service_role`):
`financeiro_criar_cobranca`, `financeiro_receber`, `financeiro_estornar`, `financeiro_descontar`,
`financeiro_renegociar`, `financeiro_cancelar_cobranca`, `financeiro_definir_exito`,
~~`financeiro_encerrar_mensal`,~~ `financeiro_resolver_horario` (and undo), `financeiro_salvar_despesa`,
`financeiro_pagar_despesa` (and undo), `financeiro_cancelar_despesa`, `financeiro_anexar_comprovante`. Second round: `financeiro_salvar_servico`, `financeiro_remover_servico`. Third round: `financeiro_corrigir_cobranca`.
A refusal is `raise exception` with a stable code that the route maps to 409 or 422 and a sentence.

Reads: all `security invoker`, `p_client_id` FIRST and filtered on top of RLS (a user can belong to two
companies, and RLS alone would mix them), `revoke execute from public, anon` and `grant execute to authenticated`, 10 per page with infinite scroll:
- `financeiro_parcelas_pagina(p_client_id, p_filtro, p_busca, p_fora, cursor, p_limite)`: `atrasadas` and `a_vencer`
  by `(vencimento, id)` ascending over a partial index (`saldo > 0 and cancelada_em is null`). There is no paid
  filter (T5): the money received is `financeiro_recebidos_pagina`. `contato_nome` and `referencia` are copied
  to the installment as `busca`, with a trigram index, so the search filters the same table before the
  limit and joins the charge only for the 10 rows. Every path that
  inserts an installment fills it (creation, renegotiation, success). The anonymization clears it.
- `financeiro_falta_lancar(p_client_id, p_fora, cursor, p_limite)`: `(inicio desc, id desc)` over `agendamentos`,
  anti-join with live charges and `financeiro_horarios`; `financeiro_falta_lancar_total` counts up to 100 ("99+").
- `financeiro_despesas_pagina(p_client_id, p_situacao, cursor, p_limite)`: RLS already limits it to the owner.
- `financeiro_resumo(p_client_id, p_mes date)`: raises unless the caller is `dono` of THAT company. Entrou (valid
  payments dated in the month), A receber no mês (balance due from today to the end of the month; for
  another month, the balance due in it), Atrasado (all open balance due before today, any month), Contas pagas, Contas a pagar of the current month also counts unpaid bills of earlier months (S10).
  Contas a pagar no mês, Sobra = Entrou - Contas pagas. One aggregate row, never rows to add up.
- `financeiro_contato_resumo(p_client_id, p_phone)`: open and late balance of one contact, any member.

**(REPLACED, S11, there is no job: do not follow)** ~~**Monthly job**: `financeiro_gerar_mensais()`, `pg_cron` daily at `20 6 * * *` UTC, pure SQL, only for~~
**(REPLACED, S11: do not follow)** ~~`mensal_sem_fim` charges not canceled. Idempotent by `unique (cobranca_id, numero)` and by the~~
**(REPLACED, S11: do not follow)** ~~last `mensal` due date. The schedule lives in its OWN migration file: the local test Postgres has no `pg_cron`.~~

**Retention**: financial rows have no expiry. All new tables enter `TABELAS_DO_CLIENTE`
(`lib/admin-purga.ts`, children first) and therefore the LGPD export and "Apagar de vez".

## 6. Contact deletion and anonymization (P10)

`apagar_contato` ABORTS when a table with `client_id` and a phone column is in neither of its lists.
So `financeiro_cobrancas` goes into `TABELAS_MANTIDAS_DO_CONTATO` **in the same deploy as its
migration**: applying the migration without the code breaks contact deletion in production.

New function `apagar_contato_e_financeiro` (same parameters): in ONE transaction nulls phone, name,
description (becomes "Contato apagado"), reference, payment notes, reasons and receipt paths of that
phone, clears `busca`, writes off every open balance (untouched installments canceled, partly paid ones get
the balance as discount, with an event), ~~ends endless monthly charges,~~ (S11) turns the item names into "Contato apagado", stamps `anonimizada_em`, then calls `apagar_contato`. It returns
the receipt paths and the route removes the files after the rows, as it does with media. The dialog
says the values stay without the person's name. Every write on an anonymized
charge is refused, undo and discount included.

## 7. Receipt file

- Private bucket `financeiro-comprovantes`, 10 MB, `image/jpeg`, `image/png`, `image/webp`,
  `application/pdf` enforced by the bucket. Path `{client_id}/{uuid}.{ext}`, checked by a closed pattern.
- Upload: the route returns a signed upload URL, the browser sends the file straight to Storage, then
  confirms; the route checks the path belongs to the tenant and the object exists before
  `financeiro_anexar_comprovante`. Never through the route body.
- Open: any member, by a route that signs for 60 seconds after finding the payment in the tenant.
- One file per payment. Replacing removes the old file and leaves an event.
- Company purge already lists every bucket by the `{client_id}/` prefix (`admin_arquivos_do_cliente`).
  The LGPD export carries the path, not the file, as it does with media today.

## 8. Screens

New area `features/financeiro/` in the migrated pattern (`dados-estado-desempenho.md`): page only with
the gate, `loading.tsx`, TanStack Query with a key factory, tabs, filter, month and search in the URL
(nuqs), one source interface with a database and a memory implementation. Base layer and tokens only.

- **Menu**: "Financeiro" (`Wallet`) in "Relacionamento", after Pipeline, for both roles. On mobile, in "Mais".
- **`/financeiro`**: month selector and "Nova cobrança". For the owner, a line of `Stat`: Entrou, A **(REPLACED: filters Em aberto, A confirmar, Atrasadas, Do período, Recebidos, Previstos; "Configurações" (owner) replaces "Serviços"; `docs/plano-financeiro-servico-unico.md`, section 3 and 4)**
  receber, Atrasado, Contas pagas, Sobra. Tabs: **A receber** (default; filter Atrasadas, A vencer,
  Pagas), **Falta lançar** (with a count; hidden when the agenda is off and nothing is pending), **A
  pagar** (owner). The attendant sees no Stat line.
- **Row of A receber**: see section 0 (service, "2 de 4", missing, "de R$ total", Registrar pagamento). Late uses the state color plus the words. Click opens the customer sheet.
  Late uses the state color plus the words. Click opens the charge.
- ~~Charge sheet with history~~ **(REPLACED: the customer sheet of section 0; the events are still recorded, no screen lists them)**
- **Contact card** (`FichaContato`, both surfaces): block "Financeiro" with open balance, last 10 **(REPLACED: one block "Linha do tempo" with appointments and charges; `docs/plano-financeiro-servico-unico.md`, section 5)**
  charges with "Ver mais" and Nova cobrança. Loaded with `dynamic()` so the conversation keeps its JS budget.
- **Agenda**: the detail of a past appointment gets, in the footer, Lançar valor, Faltou, Sem cobrança; **(REPLACED: Atendido, Faltou, Já incluso, Não cobrei; the agenda service settings have an optional value; `docs/plano-financeiro-servico-unico.md`, section 2 and 3)**
  resolved shows the result and a link to the charge. ~~Service settings get an optional price.~~ (REMOVED, section 0)
- **Mobile**: cards instead of table rows, dialogs as full-height sheets, 44px touch targets, numeric keypad for money.
- **Empty and error states** for each tab. Blocked company: reads, with no action (routes answer 402).
- **Realtime**: none in this version. The tables do not enter the publication and no screen subscribes;
  focus return refetches. Receive, Faltou, Sem cobrança and paying a bill are optimistic mutations
  (`lib/query/escrita.ts`); creating, renegotiating and defining success wait for the answer with the dialog open
  (`carregando`), because the server computes the rows.
- **Preview**: `/design/financeiro` with the memory source: `?papel=atendente`, `?vazio=1`, `?aba=`.

## 9. Permission (enforced on the server, never only hidden)

| Action | dono | atendente |
|---|---|---|
| See charges, installments, payments, receipts; Falta lançar | yes | yes **(REPLACED: Falta lançar is "A confirmar"; `docs/plano-financeiro-servico-unico.md`, section 3)** |
| Create a charge, receive, attach a receipt, Faltou, Sem cobrança, Definir êxito, Encerrar sem êxito | yes | yes **(REPLACED: "Sem cobrança" is gone; "Já incluso" is open to both roles; `docs/plano-financeiro-servico-unico.md`, section 3)** |
| Undo payment, discount, renegotiate, cancel charge | yes | 403 |
| Company totals, payables, events | yes | 403, and RLS returns nothing |
| Rename, price or remove a saved service | yes | 403 **(REPLACED: also creating one, turning it on in the agenda, and the payment methods; `docs/plano-financeiro-servico-unico.md`, section 2 and 4)** |

Every route: `sessaoDaRota` (`ativa: true` on writes, `revalidar: true` on the owner-only ones), Zod
schema, tenant from the session. **AI**: `features/nucleo` and `lib/agent-*` never read `financeiro_*`
(`financeiro_servicos` included); a test greps for it. **(REPLACED: there is no `financeiro_servicos`; the agent reads `agenda_servicos` names and durations only, never the price; `docs/plano-financeiro-servico-unico.md`, section 2)**

## 10. Phases

| Phase | Delivers alone | Risk in one sentence | Real proof | Tests |
|---|---|---|---|---|
| 1. Charge and payment | Contact card: new charge with every deal of O4, receive, undo, discount, renegotiate, cancel | The balance shown is not what was paid, or a company sees another's money | OBS, contact DDD 00: 1.200,00 as 300 + 3 x 300, receive 300 then 100: balance 800, first installment 200 | unit of `lib/financeiro.ts`; SQL for each function, two companies, double click, invariant |
| 2. From the agenda | Falta lançar, three answers, suggested price from the saved list | A rescheduled or canceled slot is charged, or the AI stops booking | OBS: book, reschedule, let it end: one row, launch, it leaves | SQL of the queue; agenda schemas; `agenda.design` |
| 3. Financeiro screen | Totals and lists | The attendant sees the revenue, or the month closes at the wrong day | OBS: payment on the last day at 23h São Paulo counts in that month | SQL of the summary by role; `financeiro.design` |
| 4. Receipt | File on the payment | A file from another company opens | OBS: attach a PDF, open, expired link | route schema and path pattern |
| 5. Payables | A pagar and Sobra | Sobra counts an unpaid bill | OBS: 500 in, bill of 200 unpaid then paid: 500, then 300 | SQL of the summary |
| 6. Contact deletion | Values stay, person goes | Deleting a contact breaks or leaves the name behind | DDD 00 contact with a paid charge deleted: total equal, name absent | extends `apagar-contato.sql.test.ts` |

Phase 6 ships together with phase 1 whatever the order of the code (section 6).
SQL proof runs on the local disposable Postgres (project `sql` of Vitest), never on production.
`scripts/sql-teste/preparar.mjs` applies the `*_nucleo_*` and `*_financeiro_*` files.
Until the migrations are applied, the new entries of `lib/database.types.ts` are written by hand in the
generator's order (as in 28/10 and 07/12) and regenerated at the release.

## 11. Door open for commission

Commission per professional will need who performed the work and a rule over what was RECEIVED.
Payments are already separate dated rows per installment, and undoing marks instead of deleting. A
later `profissional_id` on the charge and a table of shares fit without rewriting history. Nothing is built now.

## 12. Release, waiting for the owner

The contact deletion guard ties the migrations to the deploy, so they go together, in this order, outside
attendance hours and only with his word.

**The migrations are applied BEFORE the code is deployed, never after.** The new `lerAgendaDoTenant`
(`lib/agenda-leitura.ts`) filters `na_agenda`; without the column the read fails and the live agent loses its
agenda.

**Before applying**, list the active services with the same name in one company (SELECT only; the unique index
fails while any exists). The owner solves them by hand, before applying; no code merges them:

```sql
select client_id, public.sem_acento(nome) as nome, count(*), array_agg(id order by id) as ids
  from public.agenda_servicos where ativo group by 1, 2 having count(*) > 1;
```

**What changes in tables that are already in production** (all in the financeiro migrations, additive):
- `agenda_servicos`: columns `preco` (cents, null) and `na_agenda` (not null, default true); `duracao_min`
  becomes nullable, required while `na_agenda`; the name check goes to 120 characters (80 while `na_agenda`);
  unique index `agenda_servicos_nome` (active names, per company, without accents) and trigram index
  `agenda_servicos_busca`.
- `agendamentos`: unique constraint `agendamentos_do_dono` `(client_id, id)`, index
  `agendamentos_do_contato_todos` and the triggers `financeiro_horario_cobrado` and `financeiro_horario_remarcado`
  (a rescheduled appointment takes its "Já incluso" along).

Altering these tables and building the indexes and the constraint (not `concurrently`) locks them for a moment,
so the agent's bookings and reads wait. That is one more reason to apply outside attendance hours.

Order:
1. He reviews `/design/financeiro` and table 2b.
2. Apply ALL the migrations, in order, BEFORE the code: the financeiro ones (`20261230221854` to `20261230222430`),
   then `20261230222529_listas_em_paginas.sql` (numbered pages of Contatos and Clientes). Rename the files to the recorded versions if they differ, regenerate `lib/database.types.ts`.
3. Merge and deploy right after. Until then nobody can delete a contact: keep the interval to minutes.
4. Real proofs of section 10 on OBS with the DDD 00 contact.
What breaks in each half state:
- **Deploy before `20261230222529`**: the Contatos list and the owner's Clientes list fail (no `p_pular`, no
  total functions). Applied before the code it is safe: the deployed calls still match the new functions.
- **Deploy before migrating**: the live agent loses its agenda (above), and the team's cancel and reschedule of an appointment answer 503 (the route asks
  a table that does not exist yet).
- **Between migration and deploy**: contact deletion and "Apagar de vez" abort (the code in production does
  not know the new tables).
- **Reverting only the deploy** leaves contact deletion broken for the same reason.
- **Nobody edits the agenda settings between migration and deploy**: on a repeated name the route in
  production fails after saving part of the list.
- **After real use, reverting only the code is unsafe**: the old `lerAgendaDoTenant` does not filter
  `na_agenda`, so services typed in charges (with no duration) would reach the agent.

So the way back from a problem is a **hotfix forward**. The drop statements in the migration headers
destroy recorded money: they serve only while nothing has been recorded.

## Build notes (third round backend, 29/12/2026)

Technical choices, none of them a business rule.

- **One queue per contact**: `financeiro_travar_contato` (advisory transaction lock on company and phone) is
  taken BEFORE any row lock by `financeiro_criar_cobranca`, `financeiro_corrigir_cobranca` and
  `apagar_contato_e_financeiro`. No other function takes it, so the order cannot invert. Proved with two
  connections in both orders (`testes/ponta-a-ponta.sql.test.ts`).
- **Current contact name**: the copied `contato_nome` and `busca` are refreshed by a trigger on
  `dados_cliente` (insert, `display_name`, `nomewpp`), the naming rule of `lib/inbox.ts` repeated as
  `financeiro_nome_do_contato`. Chosen over joining `dados_cliente` at read time because the search stays on
  the trigram index of the installments and the keyset read stays on one table. An empty new name keeps the
  last one; a renamed contact costs one update of that contact's rows.
- **Part label**: `financeiro_recebidos_pagina` and `financeiro_pagamentos_do_contato` also answer `ordens`,
  `ordem_total` and `com_exito` (`financeiro_partes_do_recebimento`, one call per row of the page inside the
  read); the screen writes "1 e 2 de 4" (`rotuloDasPartes`), and nothing for a single part.
- **An empty value is not zero**: every named service needs a typed value; a courtesy is a typed 0,00 or a
  full discount.
- **Recebidos** (`financeiro_recebidos_pagina`) reads one month over `(client_id, pago_em desc, id desc)`; its
  search filters inside that month. Its sum equals `resumo.entrou` except for the notices number (S12).
- **Corrigir** is cancel plus create in one function with the browser's key; the old charge keeps
  `substituida_por`. A success value already defined goes back to "a definir" on the new charge.
- **Receipt**: the storage path is derived from company, payment, key, type and size, so a retry after a lost
  answer finds the same object and changes nothing. No upsert. Replacing is refused to the attendant by the
  route and again by `financeiro_anexar_comprovante` (`p_pode_trocar`). A file that could not be removed is
  logged with company and payment ids only.
- **Appointment**: the trigger `financeiro_horario_cobrado` refuses a change of status, start or end while a
  live charge exists (`horario_ja_lancado`, 409 in the team's route).
- `quitada_em` and the paid filter are gone. `financeiro_resumo` also returns `em_aberto` (T6).
- **Tests**: `testes/ponta-a-ponta.sql.test.ts` runs the real browser source, the real routes and the real SQL
  with RLS (only session, Supabase clients and Storage are fake), and compares the memory source of the
  preview with it, method by method. A rule changed in SQL changes in `api/memoria.ts` too.

## Build notes (screens, 29/12/2026)

- **Part numbers**: live parts (something paid or still owed) read 1..N by due date, then id; a part
  replaced by a new split or written off by a discount carries none and sits after them ("Dividida de
  novo", "Abatida"). One rule in `lib/financeiro.ts`, the list, payments and "Recebidos" reads and the memory
  source (`testes/ordem.sql.test.ts`).
- **Retained key**: after a send with no answer the screens are reread at once, the reopened dialog says so,
  and the key expires after 10 minutes or when the day turns.
- **Lock order**: contact row before charge row (`financeiro_corrigir_cobranca`), the order a rename takes.
- **Success only**: with a percentage the fixed value may stay empty (zero); the card says "Êxito de 30%, a
  definir", never "Cortesia".
- **Phones (owner)**: Entrou, Atrasado and Em aberto in one row, the other three behind "Ver mais".

## Build notes (backend, 27/12/2026)

Technical choices made while building, none of them a business rule.

- **Migrations** `20261230221854` to `20261230222430`: base, write functions, reads, agenda, payables and summary, receipts bucket, contact deletion (the schedule file was deleted, S11). Apply them all together and in order:
  and summary, receipts bucket, contact deletion, schedule. Apply them all together and in order:
  `financeiro_criar_cobranca` reads `financeiro_horarios`, created by the agenda file.
- **Retries**: every write (not only the ones listed in section 5) records the key in
  `financeiro_eventos.chave` with the request (ids, cents, dates) and the result; the same key with
  another action, record or value is `chave_reusada`. Free text is compared against the row for
  charges and bills; a changed note or reason with the same key is treated as the same request.
- **Extra functions** beyond section 5: `financeiro_cobrancas_do_contato` and `financeiro_pagamentos_do_contato` (customer sheet, 10 per page),
  `financeiro_contato_resumo`, `financeiro_falta_lancar_total`, `financeiro_dia_sp`, `financeiro_servicos_busca`, `financeiro_servicos_pagina`.
- **Author name**: the write functions also take `p_por_nome` (the member name from the e-mail).
- ~~**Monthly** "12 ahead" = 12 monthly installments due from today on.~~ **(REPLACED, S11: do not follow)**
- **Success**: a previous success installment that has a payment or was renegotiated is never
  replaced (`exito_com_pagamento`).
- **Receipt** is per payment ROW; a receipt of money split into two installments has two rows. A path
  already used by another payment is refused.
- **Receive** without `parcelaId` picks the first open part by due date.

- **Contact deletion**: an installment with no payment and open balance is canceled, even if it had a
  discount.
- **Notices number**: left out of the lists and of Falta lancar; the month totals count every payment.
- **Agenda route**: if the charge check itself fails, the team cancel or move answers 503.
- **Errors**: codes and sentences in `features/financeiro/erros.ts`; routes under
  `app/api/financeiro/**`; the browser source in `features/financeiro/api/`. The memory source and the
  screens are not part of this.

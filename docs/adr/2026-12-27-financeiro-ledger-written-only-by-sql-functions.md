# Financeiro: a ledger written only by SQL functions

Date: 2026-12-27. Status: accepted, built, NOT released (migrations not applied).

Superseded in part: the service list is now `agenda_servicos`, not `financeiro_servicos`
(`2026-12-29-one-service-table-for-agenda-and-charges.md`), and the list of methods changed (sixth round spec).

## Context
The tenant needs to know who paid, what is missing, who owes and for how long, and what came in this
month (`docs/plano-financeiro.md`). Money recorded twice (double click, retry), a balance that does
not match the payments, or one company seeing another's money would end the trust in the module.

## Who decided what
Decided by the owner (27/12/2026), spec table 2a: the charge is created after the appointment, can
exist without the agenda, payments can be partial and record how they were paid, deals are single,
down payment plus installments, monthly and percentage on success, a payment settles everything by
itself, payables are simple, and the AI states no balance and settles nothing.

PROVISIONAL, chosen for him and to be confirmed, spec table 2b (P1 to P14): the "Falta lancar" list,
no reminder, manual receipt, the attendant sees no company totals nor payables, every plan, a deal as
free reference, no automatic no-show fee, excess refused and spilled inside one charge, undo and
discount owner only, what happens to money when a contact is deleted, the list of methods, no future
payment date, only the owner edits service prices, and the receipt file limits.

## Second round (28/12/2026, decided by the owner after using the preview)
Spec section 0 (S1 to S12). A lançamento holds services (`financeiro_itens`) and one discount on the whole;
splitting creates simple parts "n de N"; the endless monthly charge and its daily job are gone; a card in
installments is one payment with `vezes`; the only price list is `financeiro_servicos`
(`agenda_servicos.preco` removed). The migrations had never been applied, so they were edited in place.
Statements below about monthly charges or the agenda price are history.

## Third round (29/12/2026, chosen by the builder, PROVISIONAL, spec section 0b)
Three reviews found gaps, and the screens had only ever run on the memory source. Added: one advisory lock per
company and phone (a deletion and a creation could cross and leave a name behind), `financeiro_corrigir_cobranca`,
the month of payments ("Recebidos") in place of the paid filter, the current contact name kept by a trigger, a
database refusal to move or cancel a charged appointment, and end to end plus parity tests over the real SQL.
The "n de N" count hid a part that got its balance back after an undo; it now hides only a part fully replaced.

## Decision
- Money in integer cents. Charges hold installments; payments are separate rows tied by
  `recebimento_id`. `saldo` is a generated column; state is derived.
- Writes only through `financeiro_*` functions (`service_role`). Each locks the charge, looks for the
  browser's uuid, acts and writes one event. With no row to lock (new charge or bill), a unique
  `(client_id, chave)` index stops the second click and the conflict returns the first result.
- Reads are `security invoker` with `p_client_id` first, keyset pages of 10, so a person in two
  companies never sees them mixed. Totals are refused inside the function to anyone but the owner.
- Nothing is deleted: cancel, undo and write off mark. A deleted contact leaves the money anonymized
  in the same transaction as the deletion.
- The pure rules are `lib/financeiro.ts`; refusal codes map to sentences in one file.

## Consequences
- A correction is a new event, so history is complete and past months change only by an explicit undo.
- A problem after release is fixed forward: dropping the tables destroys recorded money, and reverting only the
  deploy leaves contact deletion broken (spec section 12).
- The migrations and the deploy go together: `financeiro_cobrancas` has a phone column, and
  `apagar_contato` aborts for a table it does not know (spec section 12).
- Commission later has what it needs: dated payment rows per installment (spec section 11).

## Evidence
`features/financeiro/testes/*.sql.test.ts` over a local Postgres: every write function, two companies,
two simultaneous connections with the same key for create and receive, the paid invariant, the Sao
Paulo month boundary, the queue and the contact deletion.

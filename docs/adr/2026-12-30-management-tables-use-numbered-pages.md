# Management tables use numbered pages

Date: 2026-12-30. Status: accepted, built on branch `claude/financeiro`, NOT released (migrations not applied).

## Context
The Financeiro list was cards with infinite scroll. The owner asked for a table with numbered pages, the same
family as Campanhas, and then the same for Contatos and for his Clientes list
(`docs/plano-financeiro-tabelas.md`, sections 1, 2 and 9).

## Decision
- A management table (Financeiro, Serviços, Contatos, Clientes, Campanhas) shows 10 rows per page with
  `<Paginacao>`, the page in the URL and the page read on the server. Financeiro, Serviços, Contatos and
  Clientes share `components/tabela.tsx` and `lib/use-pagina.ts` (`usePagina`: previous rows stay while
  loading; a page past the end goes to the last one). Campanhas keeps its own table.
- Totals are exact counts in SQL with the same WHERE as the page (`financeiro_total` and the list totals,
  `clientes_total`, `admin_empresas_total`). Change both together.
- The live `clientes_pagina` and `admin_empresas_pagina` are dropped and recreated with `p_pular` LAST and
  with a default, so the deployed calls by name (cursor included) still match and there is never a second
  overload, which PostgREST would refuse (`20261230120000_listas_em_paginas.sql`).
- Realtime of Contatos (`features/contatos/api/ponte.ts`): an event reads and moves only that contact's row.
  Only on page 1 with no search and no filter may a row take its place at the top; elsewhere it is patched
  where it is. The totals are read again for a new or deleted contact.
- Below 1024px Contatos shows the list OR the contact.
- Keyset stays for feeds: timeline, services and payments of the customer sheet, history, pickers. Conversas,
  Pedidos, Pipeline and Execuções are queues or history and did not change.

## Consequences
- Offset reads the skipped rows too, so a deep page costs more than page 1.
- The migration goes BEFORE the code: the new screens call `p_pular` and the total functions.
- A rule changed in a page's WHERE and not in its total makes the foot lie.

## Evidence
Local test database, 3,000 contacts and about 2,000 companies, old to new:

| Read | Old | New |
|---|---|---|
| Contatos page 1 | 10.9 ms | 11.3 ms |
| Contatos "incompleto" | 12.5 ms | 11.7 ms |
| Contatos search | 51 ms | 49 ms |
| Contatos page 100 | 20 ms | 57 ms |
| Clientes page 1 | 5.1 ms | 4.7 ms |

New only: Clientes page 100 14 ms, Clientes total 0.6 ms, Contatos totals 4 to 5 ms (43 ms with search).
Tests: `features/contatos/testes/listas-em-paginas.sql.test.ts`, `features/contatos/cache.test.ts`,
`features/financeiro/testes/paginas.sql.test.ts`.

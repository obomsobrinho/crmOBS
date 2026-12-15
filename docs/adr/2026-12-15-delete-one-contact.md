# Delete one contact (D27), with its memory

Status: Accepted (owner decision D27; spec 9, 16; phase 3 plan TD16, TD24); built 15/12/2026 in `nucleo/fase-3`, not applied in production
Area: data, privacy

## Context

Nothing deletes ONE contact today (the browser cannot delete `dados_cliente`; only the whole-company purge exists). Memory and summaries add rows that a contact deletion must also remove, and a hand-kept table list forgets the next table someone adds.

## Decision

- ONE SQL function (`apagar_contato`) in its own migration, reviewed alone because it deletes. It receives the table list from ONE pure module (`lib/apagar-contato.ts`, `TABELAS_DO_CONTATO` in delete order, like `lib/admin-purga.ts`) and the kept list (`agent_turns`, accounting rows without content, spec 16).
- The function ABORTS before deleting anything when a public table with `client_id` and a `phone` or `telefone` column is in neither list (TD24) — the same guard that keeps the company purge honest. `nucleo_passos` (no phone column) goes by its executions.
- Deleting one memory blanks text and embedding in `nucleo_apagar_memoria` (TD16); the row stays as the empty record that it existed (business row 7 recommendation). The central panel then shows that the AI read a memory, not what it said.
- The door is owner only, enforced in the routes (`DELETE /api/contacts/[id]/memorias`, `POST /api/contacts/[id]/apagar`), with a typed confirmation (phone or name) for the whole contact. Another company's contact is a 404. Media files of the deleted messages are removed after the rows, by their stored paths; a failed removal is reported as pending, never silent.
- No audit row is written for a tenant contact deletion: there is no tenant audit table that fits, and none is invented.

## Consequences

- Irreversible and wide: own migration, abort guard, typed confirmation, two-company test (same phone in both companies).
- A customer asking to be forgotten still goes to a person first (prompt rule, business row 3 recommendation); the owner then deletes here.

## Privacy text draft (owner approves before any `real`; NOT published)

Draft paragraph for the privacy policy, for the owner's approval only. The policy file (`features/legal/politica-de-privacidade.ts`) is not edited until he approves this text (spec 16: before turning on).

> Quando o núcleo novo está ligado, a IA mantém, para cada conversa, um resumo automático, uma lista do que ficou pendente e lembranças do que você disse (como uma preferência de horário), para não perguntar de novo o que você já respondeu. Essas lembranças ficam na conta da empresa enquanto ela existir. Dados de saúde só são guardados se a empresa ligar essa opção; desligada, nenhum detalhe de saúde fica no resumo, nas pendências ou nas lembranças, e as lembranças de saúde já guardadas são apagadas. Você pode pedir à empresa para ver ou apagar o que foi guardado sobre você e para apagar seu contato: o dono da conta apaga as lembranças e o contato inteiro, com as mensagens, o resumo e as pendências, e isso não tem volta. Preço ou regra nunca são guardados como lembrança: valem as informações atuais da empresa.

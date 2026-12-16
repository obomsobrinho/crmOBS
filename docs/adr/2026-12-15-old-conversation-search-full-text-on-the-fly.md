# Old conversation search is full text computed on the fly

Status: Accepted (spec 8.5; phase 3 plan TD11, TD12, TD14); built 15/12/2026 in `nucleo/fase-3`, not applied in production
Area: agent-ai, data

## Context

`buscar_conversa_antiga(texto)` searches old messages of the same contact. `chat_messages` is the biggest production table: a new indexed text column would need a concurrent index build that can lock writes, and the tenant's own purge and export code would have to learn it.

## Decision

- Postgres full text computed on the fly (`portuguese` configuration plus `unaccent`) over the rows of THAT `client_id` and phone, through the existing `(client_id, phone, created_at)` index. First an AND query (`plainto_tsquery` terms), then an OR fallback. No new column or index on `chat_messages` (TD11).
- Only messages OLDER than the turn's history window are searched, at most 5 excerpts of 240 characters, rank then recency, query at least 3 characters. Accented words are found without the accent.
- The tool is offered only when the contact has messages older than the window or a summary (TD12), so a new contact pays nothing for its definition. Timeout 5 s, counted in the loop limits like any tool.
- The result is never a guardrail source (TD14): an old price inside an excerpt is blocked when repeated, and passes only when the base says it today or it is in `nucleo_saida.valores`. Nothing found returns the fixed "ask the customer, never invent" text.

## Consequences

- One contact has hundreds of rows, not millions: the on-the-fly scan through the phone index is cheaper than maintaining a text index over the whole table.
- The model may cite what the customer said, with the date (business row 5 recommendation); an old price, discount or promise is never repeated on its own.

# Knowledge split by subject, and a small base read whole
- Date: 2026-12-23
- Status: Accepted; the new reading is OFF for every company (13 of `docs/plano-core-agente-v6.md`, R4 of `docs/plano-nucleo-restante.md`)
- Area: agent-ai, data

## Context
- Documents were cut every 1,000 characters. In the OBS base the question often ended one chunk and its answer began the
  next one, and each chunk mixed four or five subjects.
- A document over 400 chunks was cut without a word to the company. Processing again deleted the old chunks first: a failure
  in the insert left the document empty.
- The search used meaning only, and with the embedding down the core had no knowledge at all.

## Decision
- **Ingestion, every company, new uploads only:** `dividirPorAssunto` (`lib/trechos.ts`) cuts by heading, paragraph, line
  and sentence, and each chunk starts with its document and subject. Over 400 chunks, short neighbours are joined; still over,
  the document is refused with a message. `trocar_trechos_do_documento` replaces the chunks in one transaction, and a document
  that already worked keeps its old chunks and stays `ready` when a new processing fails.
- **Reading, core only, `clients.nucleo_conhecimento_novo`:** up to 24,000 characters (6,000 tokens at 4 each) every document
  this agent may use goes whole in the fixed prefix, with no embedding and without the search tool. Bigger: meaning and word
  together, joined by reciprocal rank fusion (k = 60, 20 candidates of each, best 5). A rare word of the base weighs more. With
  the embedding down, words only.
- The search separates the company's chunks before ordering. The vector index covers the whole table, so with many companies it
  would bring fewer chunks than asked. The old functions still have that limit.
- Two documents that disagree (D8): the prompt says to answer the rest, not that point, and to call a person naming both.
- The context sentence comes from the headings, not from a model call per document (13.1 had it as a proposal).
- No minimum grade: 13.2 says it comes from measurement, and 32 questions over a base this small do not give one.

## Evidence
32 approved OBS questions with an expected document (`perguntas-propostas.xlsx`), 2026-12-23, embeddings only, production read-only:

| Reading | Full answer among the 5 | Full answer in the 1st | Mean reciprocal rank | Characters sent |
|---|---|---|---|---|
| Today (old chunks, meaning) | 32 of 32 | 24 of 32 | 0.866 | 4,317 |
| New search on the old chunks | 32 of 32 | 24 of 32 | 0.865 | 4,408 |
| New chunks, meaning only | 31 of 32 | 31 of 32 | 0.969 | 1,582 |
| New chunks, word only | 31 of 32 | 28 of 32 | 0.911 | 1,589 |
| New chunks, both | 32 of 32 | 31 of 32 | 0.975 | 1,620 |
| Whole base (what OBS would get) | 32 of 32 | not applicable | not applicable | 8,228 |

- The gain comes from the chunks. Joining word and meaning recovers the one question each misses alone.
- Today's 5 chunks are almost half of the OBS base (5 of 11), so 32 of 32 was easy. A big base was not measured: no company has one.
- What the model answers with the new reading was NOT measured: it is paid.
- The ranks of "new chunks" were computed outside the database, with the same formula, because the OBS documents were not
  processed again. The SQL function itself ran in production over the old chunks (second row).

## Consequences
- OBS reads as before. To turn on, after the paid regression: `update clients set nucleo_conhecimento_novo = true` on its row, valid on
  the next message. Back: `false`.
- Documents uploaded before today keep the old chunks until they are processed again. The whole reading joins them without the
  repeated piece.
- `chunkText` (`lib/rag.ts`) stays only for the paid benches, so new runs compare with old ones.

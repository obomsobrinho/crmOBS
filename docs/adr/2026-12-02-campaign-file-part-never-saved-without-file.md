# A campaign file part is never saved as "uploaded" without a file; the editor redesign

Date: 2026-12-02. Status: Accepted (branch). Area: admin (Campanhas).

## Context

The owner tested the sequence editor of the final Atenda package locally on 02/12/2026 and got `campanhas: 500 (falha ao salvar o rascunho)` on every draft save. The server log had the cause:

```
new row for relation "prospeccao_partes" violates check constraint "prospeccao_partes_forma"
Failing row contains (..., documento, null, arquivo, null, ...)
```

The P16 editor (commit `d0f96b9`) had a select "Um por lead (coluna da lista)" / "O mesmo para todos (enviar arquivo)". Choosing "o mesmo para todos" wrote `origem = 'arquivo'` with `arquivo_path = null` at once, before any upload. The constraint (`20261127042419_prospeccao_partes_e_campos.sql`) only accepts `arquivo` with a path or `link` with a link. Every autosave of the draft failed until the part was removed. The sem-login test passed because the fake source never runs the constraint.

In the same session the owner listed the editor and assistant adjustments below, with a design reference (cards with number, type, drag handle, collapse and delete; a phone with WhatsApp as the preview).

## Decision

- "Where the file comes from" is read from the part itself (`deOndeVem`, `EditorDeSequencia.tsx`), never from a screen state: `lead` = `link = '{coluna}'`, `todos` = `origem = 'arquivo'` WITH a path, `fixo` = an old fixed link (read only), `vazio` = not chosen. An empty part shows both ways side by side ("Enviar arquivo, o mesmo para todos" and the column select); the "x" goes back to `vazio` (`origem = 'link'`, `link = ''`).
- The server also refuses to write the bad shape: `paraBanco` (`features/campanhas/server/campanhas.ts`) saves `arquivo` without a path as `link = ''` (the "not chosen yet" state the constraint accepts).
- Editor: fields enter through an "Inserir campo" menu per field (a list with ten columns made a row of ten buttons); the cards reorder by dragging the handle (and the arrow keys on it), never up/down arrows; smaller delete icon; the add button is only "+", and at 6 messages it stays, disabled, with the reason (`MAXIMO_DE_PARTES`, the cron tick, is unchanged); the long explanation became one line; the preview is a phone with WhatsApp (`CelularDaPrevia.tsx`, the "você" bubble skin of the conversation); the Mensagem step is wider (`max-w-6xl`) to fit both.
- Assistant: no step repeats the stepper name as a heading; Contatos has no accordion (list, filters and "Quem entra" stay open together, since a filter changes the count); Confirmar is a read-only summary (no row leads to another step; to change, Voltar or the stepper), with every variant's first text and its message types.

- Second round, same day (owner's review of the first): the variants are underlined tabs on the left over the whole sequence (no "Nova variante" pill on the right, no explanation line); no colored bar on the cards; the field menu of a text sits in the card header; the "+" is a small round button; every step has the same width (`max-w-6xl`), so the stepper never changes size; Campanha shows its four fields in two cards, without accordion; Contatos keeps "Quem entra" in a side card with the big count; Confirmar leads with the name, who sends and who answers, four numbers (leads, start, end, per day), then the list and every variant's message types, with the phone of the chosen variant on the side.

## Consequences

- A media part can be incomplete in a draft without breaking the save; `problemasDaSequencia` still blocks starting the campaign without the file.
- The editor test (`e2e/campanhas.design.spec.ts`) proves the menu, the "x" back to empty, the drag (dispatched `dragstart`/`dragover`/`drop` with one `DataTransfer`) and the keyboard reorder, collapse, and the disabled "+" at the ceiling; the Confirmar test proves no button in the summary.
- The constraint itself only runs against the real database: the owner's local test (or a logged spec) is the proof of the save, the fake source is not.

## Evidence

- Server log of 02/12/2026: two `23514` errors on `prospeccao_partes_forma` (a `documento` and a `video` part, both `arquivo` with no path).

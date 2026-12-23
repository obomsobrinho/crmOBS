# The attendance test comes from one sheet

- Date: 2026-12-22
- Status: Accepted (owner decisions of 2026-12-22)
- Area: agent-ai, testing

## Context
The bench had grown to 90 files of labels, questions and replays, most of them about OBS campaigns. The product is
attendance: booking, simple doubts and price, for companies like a clinic and a law office.

## Decision
- One sheet, `features/nucleo/testes/bancada/dados-reais/teste-atendimento.xlsx` (outside git): 83 situations, 166
  phrases, two invented companies, one agenda. The code reads it (`features/nucleo/testes/atendimento/planilha.ts`) and
  copies nothing: a cell outside the agreed format, or a requirement the grader does not know, stops the run before
  any cost.
- The companies are built like a customer's: guided prompt from the segment preset, facts only in the knowledge
  document. There is no medical clinic preset, so the clinic uses the dental one with its own description.
- Code decides (`corretor.ts`): agenda at the end, held slot, presence, request to the team, notices, what must be said,
  and numbers, links and instructions that must not. Nothing else is guessed by a regex.
- The judge reads "O que conta como certo" and "Não pode dizer" (`juiz.ts`). Advice only: it let 1 error in 4 through on
  2026-12-21. The owner reads everything that failed or was pointed at, plus 30 of the rest.
- Main situations run phrase "a" 5 times and must pass all 5; phrase "b" and the others once; both companies. 700
  conversations.
- Results go to a separate file, one line per conversation as it ends: a run that stopped continues without paying twice,
  and a model outage is "no result", never pass or fail.

## Consequences
- Business questions of one company stay in its prompt and knowledge, never in this sheet.
- The regression (`casos-pagos/casos.ts`) stays in the code and is not replaced.
- Every paid run needs the owner's cap (`--teto` has no default).

## How to run
`node scripts/teste-atendimento.mjs --seco` (free), `--teto 5` (paid), `--julgar <file> --juiz <model> --teto 3` (paid).

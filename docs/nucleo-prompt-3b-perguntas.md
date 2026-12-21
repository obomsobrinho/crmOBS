# Prompt: phase 3B, task A, approved questions into a question set

For the owner: paste below the line into a new chat, model Sonnet, medium effort, in `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `main`.

---

You run ONE task of phase 3B of the agent core: turn the owner's approved question sheet into a data file. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

You orchestrate with the `orquestrar-opencode` skill: OpenCode writes the code in the worktree `C:\Users\franck\Desktop\Desk\projetos\crm-exec-3b` (branch `exec/3b-perguntas`, created from HEAD; use this name instead of the skill's `crm-exec`). You write the brief, review the diff and run the real conversion. No step costs money.

## Read first
1. `features/nucleo/testes/bancada/rotulos/rotulos.ts`: the pattern to copy (pure conversion, `{ ok: true, ... } | { ok: false, erros }`).
2. `features/nucleo/testes/bancada/rotulos/planilha.ts`: `converter` and `principal` (sheet I/O and commands).
3. `features/nucleo/testes/bancada/rotulos/rotulos.test.ts`: the test style.
4. `scripts/rotulos-do-nucleo.mjs`: the launcher.

## Context, already decided
- No code reads knowledge questions today. The bench (`bancada/principal.ts`) runs only the cases of `CASOS`, and the plan leaves retrieval metrics to phase 4. So this task produces the data file and its converter. It does NOT build a runner, a grader or a new bench flag.
- The format follows the labels file: JSON lines in `dados-reais/`.
- The source is `features/nucleo/testes/bancada/dados-reais/perguntas-propostas.xlsx`, tab `perguntas`, header in row 1, columns A to F: question, expected answer, expected document, style, approved, revision note. Column F is not converted.

## What to build

### Pure module `features/nucleo/testes/bancada/rotulos/perguntas.ts` (no I/O)
```ts
export type PerguntaDeConhecimento = {
  id: string;                          // "obs-l02": the Excel row number, two digits
  empresa: "obs";
  pergunta: string;
  respostaEsperada: string;
  documento: string | null;            // null = the answer is in no document
  estilo: "formal" | "zap" | "fora";   // "fora" = not in the documents
};
```
A function receives the rows (each with its Excel row number) and returns the questions plus the number of refused rows, or the list of errors. Rules:
- Approved: `sim` converts; `não` or `nao` is skipped and counted as refused. Trim and ignore case. Empty or any other value is an error.
- A fully empty row is ignored.
- Style: `formal`, `zap`, or `nao` (stored as `fora`). Any other value is an error.
- A document cell starting with `(nenhum` becomes `null`. Style `nao` requires that; `formal` and `zap` require a real document name. A mismatch is an error.
- Remove the trailing marker `(não está nos documentos)` from the expected answer: `documento: null` already says it. Keep every other character of the question, typos and missing accents included.
- An empty question, answer or document is an error, and so are two approved questions with the same text.
- Refused rows are not validated beyond the approved column.
- Any error means nothing is converted. Each message is in Portuguese and names the Excel row.

### Command in `planilha.ts`
`converter-perguntas --planilha <file.xlsx>`:
- reads the tab `perguntas` (missing tab is an error) and never writes to the sheet;
- writes `<sheet name>.jsonl` in `PASTA`, one question per line;
- prints the totals: converted, refused, per document, outside the documents, per style. Totals only, never question text;
- touches no database.

Add the command to the header comments of `planilha.ts` and `scripts/rotulos-do-nucleo.mjs`, and to the final usage error of `principal`. The existing commands keep their behavior.

### Tests `features/nucleo/testes/bancada/rotulos/perguntas.test.ts`
Invented rows only (an invented bakery, for example). One test per rule above, plus one proving that a single bad row converts nothing.

## Files that may change
- `features/nucleo/testes/bancada/rotulos/perguntas.ts` (new)
- `features/nucleo/testes/bancada/rotulos/perguntas.test.ts` (new)
- `features/nucleo/testes/bancada/rotulos/planilha.ts`
- `scripts/rotulos-do-nucleo.mjs` (header comment only)

## Verify, first in the worktree and again in the main checkout after applying the patch
```
npx vitest run --project unit features/nucleo/testes/bancada/rotulos
npx tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js --max-warnings 0 features/nucleo/testes/bancada/rotulos scripts/rotulos-do-nucleo.mjs
```
The main checkout holds uncommitted work of another session. If `tsc` fails there in a file outside the list above, report it and do not fix it.

## Real conversion (you, never the executor, in the main checkout)
```
node scripts/rotulos-do-nucleo.mjs converter-perguntas --planilha features/nucleo/testes/bancada/dados-reais/perguntas-propostas.xlsx
```
Expected totals, counted by hand on the sheet of 2026-12-20:

| What | Count |
|---|---|
| Converted | 36 |
| Refused | 1 (Excel row 9) |
| `atenda-perguntas.md` | 21 |
| `sob-medida-perguntas.md` | 11 |
| Outside the documents | 4 |
| Style formal / zap / fora | 17 / 15 / 4 |

A different number means stop and report. Never edit the sheet or loosen a rule to make it match.

## Done when
- The three verify commands pass, with the exception stated above.
- The totals match the table, and `git status --short` does not list the `.jsonl` (the folder is gitignored).
- The patch is applied in the main checkout, uncommitted, and the worktree is removed.

## Forbidden
- Commit, push, deploy, migration, n8n, `clients.nucleo_modo`, any paid call, any new dependency.
- Touching any other file, above all the ones already modified in `git status` (another session owns them), `docs/nucleo-progresso.md` included.
- Real questions, answers or customer data in the brief, in tests, in git or in chat. The executor never sees `dados-reais/`.
- Temporary files in the repo root: use the session scratchpad.

## Report, in Portuguese, at most 12 lines, for the owner to paste back to the orchestrator
Files changed, real output of the three verify commands (test counts), the totals printed by the conversion, which model wrote the code and in how many attempts, and anything left undone.

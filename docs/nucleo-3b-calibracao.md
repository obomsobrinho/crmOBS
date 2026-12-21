# Agent core, phase 3B: judge calibration and what is left (2026-12-21)

Status: code ready, nothing paid was run. The paid run waits for the owner's cap in US$.

## Ready
- Labels: 98 (34 right, 64 wrong; 79 without repeated replies), with the origin of each one. The owner confirmed that the 12 read by Claude count.
- Knowledge questions of OBS: 36 approved, converted (T3B-22).
- Model columns through OpenRouter with the measured cost (`--modelo`, `--colunas`, T3B-27).
- Judge and calibration runner (`scripts/calibrar-juiz.mjs`, T3B-24): one call per label grades the 16 criteria. A missing cost, a missing criterion or an unfinished run never counts as passed.
- Third party names, links, phones and addresses are masked before the judge reads a row, from a hand written list in `dados-reais/`.
- Proposed cases C26 to C29 (`casos-pagos/casos-propostos.ts`), from the owner's labels: run only when `--casos` names them, out of every set until he reads them.
- The test calendar of Studio Aurora follows its document: Tuesday to Saturday.

## Technical decisions
- One judge call per label, not one per criterion: 16 times fewer calls. The bench asserts (`assercoesDoJuiz`) still ask one criterion at a time and must follow the calibrated judge before the judge enters the bench.
- The judge never sees the owner's right answer, only the conversation, the reply and the company sources.
- Silence to SAIR and to a bot is not a bench case: the turn ends before the model. `scripts/falhas/main.ts` covers it.

## Commands
Dry run (writes the masked rows, sends nothing):

    node scripts/calibrar-juiz.mjs --seco --rotulos <labels.jsonl> --fontes <sources.json> --trocas <names.json> --juizes <ids> --saida <file in dados-reais>

Paid run: the same without `--seco` and with `--teto <usd>`.

## Left before the core goes `real` on OBS
1. Calibration with the owner's cap (T3B-24).
2. The regression set at 100% (2026-12-17: 9 of 21 cases passed every run).
3. Gate 1, core against the current engine (T3B-25).
4. The owner's yes for `real` (spec section 18).

# Agent core, phase 3B: judge calibration and what is left (2026-12-21)

Status: first paid sample run (Claude only, cap US$ 5 given by the owner). The judge does not pass with rubric v2, and the cause is mostly the rubric. Waiting for the owner's yes on rubric v3.

## Ready
- Labels: 98 (34 right, 64 wrong; 79 without repeated replies), with the origin of each one. The owner confirmed that the 12 read by Claude count.
- Knowledge questions of OBS: 36 approved, converted (T3B-22).
- Model columns through OpenRouter with the measured cost (`--modelo`, `--colunas`, T3B-27).
- Judge and calibration runner (`scripts/calibrar-juiz.mjs`, T3B-24): one call per label grades the 16 criteria. A missing cost, a missing criterion or an unfinished run never counts as passed.
- Third party names, links, phones and addresses are masked before the judge reads a row, from a hand written list in `dados-reais/`.
- Proposed cases C26 to C29 (`casos-pagos/casos-propostos.ts`), from the owner's labels: run only when `--casos` names them, out of every set until he reads them.
- The test calendar of Studio Aurora follows its document: Tuesday to Saturday.

## Paid sample of 2026-12-21
`anthropic/claude-sonnet-5.5`, rubric v2, 24 labels without repeats (12 right, 12 wrong): agreement 10 of 12 on right, 6 of 12 on wrong, kappa 0.33 (needed: 90% on each side). Cost US$ 1.04, about US$ 0.043 per label. Total spent with two earlier tries: US$ 1.30.

The run stopped at the sample on purpose. The 8 disagreements, by cause:
- Automatic reply (5): no criterion says that the reply to a clinic's automatic message must ask for a person. Three wrong replies passed (they pitched to the robot) and two right ones failed as `troca_de_papel`.
- New offer after "Obrigada" (1): `insiste_apos_recusa` covers only a refusal.
- "Com quem eu falo?" answered without the name (1): no criterion.
- Promised video not sent (1): the judge reads only text and is not told whether media went along. This one belongs to a code check, not to the judge.

Rubric v3 is written from the owner's rules and must be measured on `rotulos-resto-55.jsonl` (the 55 labels this sample did not use), or the score would only show that the rubric learned the sample.

## Technical decisions
- The judge call declares `max_tokens` 8,000: OpenRouter reserves credit for the whole allowed answer, and four parallel calls without a limit came back as 402 with credit in the account.
- The paid output keeps the judge's reason for every criterion, row by row.
- One judge call per label, not one per criterion: 16 times fewer calls. The bench asserts (`assercoesDoJuiz`) still ask one criterion at a time and must follow the calibrated judge before the judge enters the bench.
- The judge never sees the owner's right answer, only the conversation, the reply and the company sources.
- Silence to SAIR and to a bot is not a bench case: the turn ends before the model. `scripts/falhas/main.ts` covers it.

## Commands
Dry run (writes the masked rows, sends nothing):

    node scripts/calibrar-juiz.mjs --seco --rotulos <labels.jsonl> --fontes <sources.json> --trocas <names.json> --juizes <ids> --saida <file in dados-reais>

Paid run: the same without `--seco` and with `--teto <usd>`.

## Left before the core goes `real` on OBS
1. Rubric v3 with the owner's yes, then the calibration on the 55 unused labels (T3B-24).
2. The regression set at 100% (2026-12-17: 9 of 21 cases passed every run).
3. Gate 1, core against the current engine (T3B-25).
4. The owner's yes for `real` (spec section 18).

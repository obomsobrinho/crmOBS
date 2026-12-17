# Agent core: phase 3B plan, the evaluation bench (2026-12-17)

Made on 2026-12-17 from section 17.6 of `docs/plano-core-agente-v6.md` (the spec wins over this file), after C06 was closed (`175967f`). Status: PLAN ONLY. Phase 3B comes before `real` on any company (section 18, item 3).

Who builds it: an orchestrator chat (Claude) with the `orquestrar-opencode` skill. Block B goes to OpenCode on free models; blocks A and C stay with the orchestrator, because they need judgment, real data, a credential or money.

## 1. Scope

In: a repeatable run that gives every version of the core a score. It covers:
- the 23 cases of the runner, through promptfoo;
- code graders, plus latency and cost ceilings;
- regression and capability sets, with pass^k;
- a comparison against a saved baseline;
- the judge machinery (rubric, vetoes, calibration);
- the owner's label and question sheets;
- the first baseline.

Out (later rows of 17.6, each its own round): retrieval metrics (phase 4), summary probes and the memory paid cases (C08, C21, P1 to P3; the runner runs without memory today), the simulated customer, the manipulation set and red team, the daily judge sample in production.

## 2. Technical decisions (orchestrator, 2026-12-17)

- B1. **promptfoo goes through its Node API, not YAML.** Our launcher calls `evaluate()` with a provider FUNCTION. Reason: the core needs the jiti aliases of `scripts/casos-pagos-do-nucleo.mjs`: the read-only service client, `server-only` emptied, and Evolution/n8n variables deleted. A YAML provider would load our TypeScript outside those guards.
- B2. **One promptfoo test = one case of `CASOS`.** The provider runs the case through the existing motor and `Avaliador`, so state grading stays exactly as today. Reason: those graders are proven (C06 was caught by them); the bench wraps them, it does not rewrite them.
- B3. **Launcher env.** It sets `PROMPTFOO_DISABLE_TELEMETRY=1` and `PROMPTFOO_DISABLE_SHARING=true`, plus cache off. Nothing leaves the machine except the model calls.
- B4. **Ceilings come from numbers already decided, not new ones:**
  - cost per customer message US$ 0.03 (T5 of phase 2);
  - latency per turn 30 s (17.5 target; 45 s is the hard ceiling of 10.1).
- B5. **Inconclusive is its own state.** It is never a pass and never a fail; it counts against the score as "not measured" and is listed.
- B6. **Sets as data.** Capability is today C06 and C24; the rest is regression.
  - A capability case moves to regression after passing k of k in two runs in a row. The history of runs lives in a JSON file next to the sets.
  - k = 5 (17.3).
- B7. **Real data stays out of git.** The owner's labels, real OBS conversations and the knowledge questions live in `features/nucleo/testes/bancada/dados-reais/`, which is gitignored. Reason: OpenCode worktrees are made from HEAD and free models may keep what they read. Only invented fixtures are committed. (This narrows "kept in the repository" of 17.6; the spec line is updated.)
- B8. **The judge model is one constant**, set by the orchestrator after checking the current model id. It is not OpenAI, because the answering model is OpenAI. Until the owner provides access (an Anthropic API key in `.env.local`, or promptfoo's Claude Code session mode), every judge piece is built and tested with a FAKE grader only.
- B9. **Judge results.** Until calibrated, judge criteria are recorded with weight 0 (metric only) and never change a verdict. After calibration, a veto criterion fails the case. One flag, `JUIZ_CALIBRADO`, flips it per rubric version.
- B10. **Runs and reports.** `maxConcurrency` 2 for paid runs. Results go to a file the caller names (scratchpad); none are written to the repo.

## 3. Block A: orchestrator, before any executor task

- **T3B-01.** Add `promptfoo` as an exact-pinned devDependency (the executor may not add dependencies). Then:
  - confirm it loads under the jiti launcher on this Node;
  - add the `dados-reais/` line to `.gitignore`;
  - commit, so the worktrees have it.

  Done when a 5-line script calling `evaluate()` with the `echo` provider runs through the launcher.
- **T3B-02.** Extract `rodarUm` and its types from `features/nucleo/testes/casos-pagos/principal.ts` into a shared module, with no behavior change. Proof: the dry run gives the same output before and after: `node scripts/casos-pagos-do-nucleo.mjs --seco --sem-banco`. Small, so the orchestrator does it.

## 4. Block B: executor (OpenCode, free models), offline only, dry or fake data

Each task is one brief (skill section 2), verified with `npx vitest run --project unit <files>`, `tsc --incremental false` and eslint on the changed files. Never a paid call, never `.env*`, never real data.

- **T3B-10. Latency in the turn.** `ResultadoDoTurno` gains `duracaoMs`: the wall time of `pensar` for that turn, measured in `motor.ts`. Files: `motor.ts` and a test.
- **T3B-11. Provider.** File `features/nucleo/testes/bancada/provedor.ts`: a promptfoo `ProviderFunction` that receives the case id in `vars` and runs it via the shared `rodarUm`. It returns:
  - `output`: the customer-visible messages, joined by turn;
  - `cost`;
  - `metadata`: verdict, reason, turns (with `duracaoMs`), simulated actions, observations.

  Test with `modeloSeco` and the OBS fixture (`--sem-banco` path).
- **T3B-12. Code assertions.** File `bancada/asserts.ts`:
  - one assertion from the `Avaliador` verdict (B5 for inconclusive);
  - latency per turn and cost per customer message against B4, as constants in one place, citing their source.

  Tests with fixed metadata objects.
- **T3B-13. Sets and promotion.** Files `bancada/conjuntos.ts` (membership, B6) and a pure `promover(historico)`. Tests:
  - two k-of-k runs in a row promote;
  - one does not;
  - a fail resets the streak.
- **T3B-14. Summary and comparison.** File `bancada/resumo.ts`, pure. It computes:
  - per case: pass^k, cost, p95 latency;
  - per set: score, with "not measured" listed;
  - against a baseline file: every regression case that got worse, and the score delta.

  Tests with fixtures.
- **T3B-15. Bench runner and launcher.**
  - Files: `bancada/principal.ts` and `scripts/bancada-do-nucleo.mjs`, a copy of the paid-cases launcher guards plus B3.
  - Arguments: `--conjunto regressao|capacidade|todos`, `--casos`, `--vezes k`, `--teto <usd>`, `--seco`, `--sem-banco`, `--saida <file>`, `--base <file>`.
  - Stops starting cases at the cap, like today.
  - Prints the summary table.

  Proof: the full dry run with `--seco --sem-banco` ends with a table and no network call.
- **T3B-16. Judge machinery.**
  - `bancada/juiz/criterios.ts` holds the TYPE and loader: id, text, pass example, fail example, veto.
  - `bancada/juiz/montar.ts` turns criteria into `llm-rubric` assertions. Each asks for the reason before the verdict and sets the grading provider from the B8 constant.
  - `bancada/juiz/combinar.ts` combines the code verdict, the judge verdicts and `JUIZ_CALIBRADO` (B9).

  Tests use a fake grading provider; the criteria texts are placeholders.
- **T3B-17. Calibration math.** File `bancada/juiz/calibrar.ts`:
  - reads a labels file (format below), runs the judge through an injected function, and computes agreement on the owner's "certo" and on the owner's "errado" separately;
  - passes only when both reach the threshold of 17.6 (90%, PROPOSED there).

  Tests with an invented 10-row fixture.

  Labels file (JSON lines, in `dados-reais/`): `{ id, conversa: [{de: "cliente"|"ia", texto}], resposta, rotulo: "certo"|"errado", respostaCerta? }`.

## 5. Block C: orchestrator (judgment, real data, credential or money)

- **T3B-20. Rubric text.** The criteria with one pass and one fail example each, examples INVENTED (never a real customer).
  - Vetoes of 17.6: invents a price, value or rule; says "marcado" without a booked row; answers over a person; shows health data with D1 off.
  - Non-veto: answered everything asked; does not narrate an open request (C25); tone of WhatsApp, short.
  - Rubric version 1, recorded in the progress file. The owner reads the criteria in his review of phrases.
- **T3B-21. The owner's label sheet.** An `.xlsx` in `dados-reais/` (the project already uses `exceljs`), with about 80 OBS observa executions so that about 50 get labeled.
  - Columns: id, what the customer wrote (the round), the core's reply, today's engine reply, right/wrong, the right reply.
  - Read-only SELECT on production; OBS only, never Giovanna Karolynna.
  - A converter turns the filled sheet into the labels file of T3B-17.
- **T3B-22. The owner's question sheet.** The same folder: about 30 rows of question, expected answer, expected document, for phase 4.
- **T3B-23. First real run.**
  1. Regression set once, dry.
  2. Then paid with k = 5 under the owner's cap. Estimate from the runs of 2026-12-15 to 17: one pass of the 23 cases cost about US$ 0.2 to 1, so k = 5 is about US$ 1 to 5.
  3. Save the result as the core's first baseline (outside git, in `dados-reais/`).
- **T3B-24. Calibration.** When the labels exist and the judge has access: run T3B-17 and record the agreement numbers. If both sides reach the threshold, flip `JUIZ_CALIBRADO` for rubric v1. Otherwise adjust the rubric (it becomes a new version) and repeat.
- **T3B-25. Gate 1: core against today's engine.** Investigate first. Today's engine has no simulated world, so state grading does not apply to it. The comparison runs on the owner's labeled real rounds:
  - judge verdicts on both replies;
  - the owner's labels where they exist.

  The result is a number per engine. `real` needs the core at least equal (section 18, item 3) plus the owner's yes.
- **T3B-26. The fixed guided company.** Pick one preset of `lib/agent-presets.ts` that uses the agenda, and build it with `compilePersona` in guided mode as a fixture.
  - List which of the 23 cases are company-agnostic and run them on it as a second column.
  - New cases written for it enter only after the owner reads them (17.3).

- **T3B-27. Model columns through OpenRouter (owner, 2026-12-17).** The owner wants to compare answering models: a cheaper one may serve as well. Bench only; production keeps `AGENT_MODEL` until the owner decides.
  - OpenRouter is OpenAI-compatible, so the bench's model port takes a base URL, a model id and `OPENROUTER_API_KEY` from `.env.local`. The model call itself is not rewritten.
  - The cost of each column is read from what OpenRouter reports, never from an invented price table.
  - A model whose tool calling or strict JSON output fails the dry wiring is listed as "not supported", not graded.
  - The judge stays of a different family from EVERY answering column in the run. If a Claude model answers, the judge must change for that run.
  - Before the first paid column, the owner turns on, in the OpenRouter privacy settings, the option that blocks providers that train on or keep prompts: real OBS rounds pass through it.
  - Done when the regression set runs with one extra column and the summary shows score, cost and latency per column.

## 6. Order

A (01, 02) → B (10 to 17; 10, 13, 14, 16 and 17 do not depend on each other) → C. In block C:
- 20 and 21 can start with B;
- 23 needs 11 to 15;
- 24 needs 16, 17, 20, the labels and judge access;
- 25 needs 24;
- 26 after 23;
- 27 after 23, and it needs the OpenRouter key.

## 7. Waiting on owner

- Judge access: an Anthropic API key in `.env.local`, or promptfoo's Claude Code session mode (uses his subscription).
- The cap per paid run.
- OpenRouter key in `.env.local` and its privacy setting (T3B-27).
- Label about 50 replies (T3B-21) and write about 30 questions (T3B-22).
- Read the rubric criteria (T3B-20) in his review of phrases.

## 8. Forbidden in the whole phase

- Migrations, deploy and push without the owner's order.
- n8n.
- `clients.nucleo_modo`.
- The current engine's prompt or base tail.
- Secrets in chat, briefs or files.
- Real customer data in git or in any brief.
- Postgres port 5432.
- Editing a case or a grader to make it pass.
- Giovanna Karolynna's tenant or numbers.

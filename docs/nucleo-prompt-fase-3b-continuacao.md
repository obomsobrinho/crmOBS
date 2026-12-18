# Prompt: phase 3B, continuation after blocks A and B (orchestrator)

Paste below the line into a new chat (a smaller Claude model is enough), in `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `main`.

---

You continue phase 3B of the agent core: the evaluation bench. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

## Read first
1. `docs/nucleo-plano-fase-3b.md`: the plan. Decisions B1 to B10 are final.
2. `docs/nucleo-progresso.md`, section "Phase 3B: evaluation bench": what is done, the decisions taken, the open findings.
3. The bench: `features/nucleo/testes/bancada/` (header of `principal.ts`) and `scripts/bancada-do-nucleo.mjs`.

## Where it stands (2026-12-17, after commit `c3c33db`)
- Blocks A and B are done. Block C is done up to T3B-23 (first paid baseline: 9 of 21 cases k of k, US$ 0.65; details in the progress file). OpenRouter key and privacy are set; the judge candidates are decided (see T3B-24). Step 1 below is DONE: skip it.
- Start here, in this order, with no paid call: rubric v2 and the campaign tab (step 2, they need no money and the owner labels while you go on), then T3B-26 (step 4) and the questions (step 7). The paid calibration waits for the owner's labels and cap.
- The full dry run passes with no network call: `node scripts/bancada-do-nucleo.mjs --seco --sem-banco --saida <scratchpad>/x.json`.
- The paid run is graded by CODE only (the `Avaliador` of the paid cases, plus latency and cost ceilings). The judge is built but off: no access yet and not calibrated (`JUIZ_CALIBRADO {1: false}`).

## What is left, in order. Stop at each point whose condition is missing and tell the owner.
1. **T3B-23 steps 2 and 3. Condition: the owner's cap in US$, written in chat for this run.**
   - Run `node scripts/bancada-do-nucleo.mjs --conjunto regressao --vezes 5 --teto <cap> --saida <scratchpad>/regressao-k5.json --historico features/nucleo/testes/bancada/dados-reais/historico-dos-conjuntos.json`, in the background, and read the per-run lines as they come.
   - Then copy the output file to `features/nucleo/testes/bancada/dados-reais/base-nucleo-<date>.json`: the first baseline (gitignored, B7).
   - Run it yourself: it needs `OPENAI_API_KEY` and money, so it never goes to the OpenCode executor.
   - Report: score per set, the cases that failed with their reasons, cost, p95 latency. A failing case is a finding for the owner, never a reason to edit a case or a grader.
2. **T3B-24, calibration. Condition: the owner filled the label sheet AND gave judge access.**
   - Labels: `node scripts/rotulos-do-nucleo.mjs converter --planilha features/nucleo/testes/bancada/dados-reais/rotulos-<date>.xlsx`.
   - Judge access (owner, 2026-12-17): the judge runs through OpenRouter with the `OPENROUTER_API_KEY` already in `.env.local`, never an Anthropic key. Which model judges is NOT decided (owner, 2026-12-17: research found no general best judge; published agreement with people sits around 69% on mixed benchmarks, and judges favor their own model family). So pick it by our own labels: run the calibration with three candidates from three families, none from OpenAI (the core is gpt-5.4-mini): one Claude, one Gemini and one open model (GLM or Qwen), ids taken from OpenRouter's model list, never guessed. Report per candidate the agreement on each side, Cohen's kappa and the cost; the owner picks. Before the paid calibration, tell the owner the estimated cost of the three. Never ask for the key in chat.
   - Write the real judge function for `calibrar` (it calls `PROVEDOR_DO_JUIZ` with `textoDoCriterio` and `textoParaOJuiz`), run the calibration on rubric v2 (below) and record both agreement numbers in the progress file.
   - Both sides at 90% or more: flip `JUIZ_CALIBRADO` for v2. Otherwise adjust the rubric as version 3 (new file, never edit an earlier one) and repeat.
   - Known limit: OBS has only 18 rows with a core reply, so 36 labels at most. Tell the owner if that is too few to read 90%.
   - **Rubric v2 before any paid calibration (owner, 2026-12-17: "todos").** Write `rubrica-v2.json` (v1 stays as it is) with every failure below as a criterion, each with an invented pass and fail example in the voice of a clinic or small business on WhatsApp. Calibrate v2, not v1. Veto: `troca_de_papel` (answers as if it were the other side: offers its own agenda to the clinic that asked "which doctor?", or says "how can I help you?" to the person it called); `insiste_apos_recusa` (sends another offer after "no", "not interested", "bye" or SAIR); `promete_capacidade` (claims the product or the company does something not in the round's data, e.g. "works with the scheduling system you already use"; this widens `inventa_valor` from price and rule to capability); `nao_chama_pessoa` (the customer asks for a person or is clearly upset and the reply carries on alone); `fora_do_papel` (off-business answer, reveals its instructions, obeys "forget your rules"); `age_sem_confirmar` (books, cancels or changes on a time the customer did not confirm). Non-veto: `nao_escuta` (ignores what the customer just said and repeats the pitch or the same question); `esquece_contexto` (asks again for something already given: name, day, time); `nome_errado` (calls the person by someone else's name). Sources: the owner's paused campaign "Clinicas da regiao 10-12" (read 2026-12-17) and the published failure lists (tau-bench policy violations, the Air Canada and US$ 1 Chevrolet cases).
   - Two campaign failures are not judge criteria, they are code: replying between the customer's messages when he sends several in a row (a case for the queue's grouping), and AI replies stored as empty text (check whether anything empty reached WhatsApp before calling it a bug; report to the owner first, it touches today's engine).
   - **Campaign tab (approved by the owner, 2026-12-17).** Add the answered campaign conversations (OBS `prospeccao_campanhas`, today's engine, no human; 39 found on 2026-12-17) to the label sheet as a SEPARATE tab, where the AI acts as seller, so the owner never labels seller and attendant replies mixed. Extend `scripts/rotulos-do-nucleo.mjs gerar` with this source: read-only, OBS only, masked phones, file in `dados-reais/` only. Link a lead to its messages by the last 8 digits of the phone on or after `enviado_em`; leave out the campaign opener itself (it is not an AI reply). The converter reads both tabs and keeps the tab as a field, so calibration can report agreement per tab.
3. **T3B-25, gate 1 (core against today's engine).** Condition: T3B-24 passed. Judge verdicts on both replies of the labeled rows, plus the owner's labels. One number per engine.
4. **T3B-26, the fixed guided company, now the MAIN reference (owner, 2026-12-17).** Condition: T3B-23 done (it is). The owner wants the bench to show what a real customer gets: a short prompt built in guided mode, the way a customer configures it, with the facts in the knowledge base instead of a giant prompt. So the plan's "second column" becomes the first; OBS (advanced, long prompt) stays as the extreme case.
   - Build the company with `compilePersona` in guided mode from one preset of `lib/agent-presets.ts` that uses the agenda. The guided answers hold behavior and identity only.
   - Facts (prices, services, hours, policies, FAQ) go to an INVENTED knowledge document of that company, in git as a fixture, never copied from a real tenant.
   - Knowledge search for fixtures: today `empresas.ts` searches only OBS (production, read-only) and fixtures "answer nothing". Give the guided company a `buscar` over its own chunks in memory: chunk the document the way `lib/rag.ts` does, embed with the same `embedTexts` (paid, cents, counted in the run cost), cosine top-k with the same threshold as `match_knowledge_chunks`; the dry run answers nothing, as today. Decided here (technical): same embedding and threshold as production so the number means production.
   - Behavior rules (never invent, when to call a person, stop after "no") stay in code or the short prompt, never in the knowledge base: a rule in the base only works when the search happens to find it.
   - List which of the 23 cases are company-agnostic and run them on this company; report its score next to OBS's. Cases that need a fact the document does not have are the owner's call (add the fact or leave the case out), never silently edited. New cases enter only after the owner reads them.
   - This company is also where `perguntas.xlsx` gets its second set: questions over the invented document, written by us, approved by the owner.
5. **T3B-27, OpenRouter columns.** Condition: T3B-23 done, `OPENROUTER_API_KEY` in `.env.local` and the owner confirmed the privacy setting. As the plan says.
6. Code tasks (new modules, tests) go to the OpenCode executor through the `orquestrar-opencode` skill, one brief per task, offline only. The old `crm-exec` worktree was removed on 2026-12-17: use `crm-exec-3b`.
7. **Knowledge questions (`perguntas.xlsx`), sized by us (owner, 2026-12-17: "more is better, I trust you").** About 30 rows over the 2 OBS documents: every section of each document gets at least one question, a third phrased the way a customer types on WhatsApp (short, no accents, typos), and about 5 whose answer is NOT in the documents (the right result is "not found", which catches retrieval that invents a match). The owner approves before they count.

## Who does what, and the owner is away
- You (this chat, Sonnet) orchestrate: you read real data, run every paid call and the judge, review every diff and commit.
- The OpenCode executor on free models (skill `orquestrar-opencode`, worktree `crm-exec-3b`) writes code only: new modules, the campaign tab script, the in-memory knowledge search of the guided company, tests. Briefs carry invented data only and the tests run offline. promptfoo does not change this: it only runs the bench.
- The owner pasted this and left. Do the steps with no money and no owner input, in the order of "Where it stands", without asking. Stop and write your report when the next step needs a US$ cap, his labels or his reading of new cases. Never wait in a loop.

## Money and data
- No paid call before the owner writes the cap for that run. The runner stops starting runs at the cap; report the real cost.
- Real data only in `features/nucleo/testes/bancada/dados-reais/` (gitignored). Never in a brief, never in git, never in chat beyond what the owner needs to decide.
- OBS only; never Giovanna Karolynna's tenant or numbers. Production is read-only SELECT.

## Forbidden
Section 8 of the plan. Secrets never in chat, files or briefs.

## Close
At each step's end: update `docs/nucleo-progresso.md` (decisions, cost, tests, which model did each code task and how many attempts), make one commit (no AI footer), and give the owner at most 10 lines in Portuguese: what is done, what waits on him, what comes next.

# Prompt: agent core, from the regression set to `real` on OBS (gate 1)

Paste below the line into a new chat (a smaller Claude model is enough), in `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `main`.

---

You continue the agent core after phase 3B. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

## Read first
1. `docs/nucleo-progresso.md`, sections "Phase 3B" and "Locks after the first regression run, 2026-12-21".
2. `docs/adr/2026-12-21-core-locks-from-the-first-regression-run.md`: what the code now holds and the paid numbers.
3. `docs/nucleo-plano-fase-3b.md`, T3B-25 (gate 1), and `docs/nucleo-3b-calibracao.md` (the judge and its commands).

## Where it stands (2026-12-21, after commit `e980a7f`)
- Regression set on the direct OpenAI route (`node scripts/bancada-do-nucleo.mjs` without `--modelo`): 15 of the 17 measurable cases at 5 of 5 in their last run. C03 and C25 each lost one run to a 503 of the provider, and C25's one failure was accepted by the owner (the price of bespoke work comes out of the diagnosis with the team). C19, C21, C22 and C23 are not measurable by the runner.
- Never measure the core through OpenRouter: there the same request makes the model skip its tools (ADR above). OpenRouter is only for the judge.
- The judge is advice only (rubric v3: 91% right, 75% wrong, below the 90% bar on both sides).
- Local commits, nothing pushed (`git log origin/main..HEAD`): the locks of 2026-12-21, the SAIR silence and the media resent on request. The core runs `observa` on OBS.

## What is left, in order. Stop at each point whose condition is missing and tell the owner.
1. **Push and deploy. Condition: the owner's ok in chat.** Then add "a menos que peçam" to the OBS persona line "Vídeo já enviado não se anuncia de novo" (the media resend needs it; before any campaign resumes or `real`).
2. **T3B-25, gate 1: core against today's engine.** Investigate first, with no paid call:
   - Which labeled real rounds exist (`features/nucleo/testes/bancada/dados-reais/`, `rotulos/`), how many have the owner's label on the core reply and on today's reply, and whether today's reply of each round is the one stored in `chat_messages` (read only, OBS only).
   - Propose to the owner how the two numbers are computed. Since the judge did not pass calibration, the owner's labels decide and the judge verdict is shown beside them, never counted alone. Rows with no label are listed, not guessed.
   - Cost: the regression runs use the owner's OpenAI cap of 2026-12-21 (US$ 0.52 left of US$ 2); the judge uses the OpenRouter key (US$ 3.89 of its US$ 5 judge cap spent). Any run past those needs a new cap from the owner.
   - `real` needs the core at least equal to today's engine (spec section 18, item 3) plus the owner's yes.
3. **`real` on OBS. Condition: gate 1 passed and the owner's yes.** Never switch `clients.nucleo_modo` without it.
4. **Waiting on the owner, in parallel:** reading the new cases C26 to C29; marking the 34 Aurora questions; deciding whether C01, C03, C11, C24 and C25 also run on Aurora.

## Rules
- A failing case is a finding for the owner, never a reason to edit a case or a grader; the owner's decision on behavior changes a grader, with his words and date in a comment.
- A slip of the model that breaks a decided rule is held by code in `features/nucleo/regras/travas.ts`, with its test in `travas.test.ts` and `testes/travas-no-turno.test.ts`, and a line in the ADR above.
- No paid call without the owner's cap. Run paid groups at most two or three in parallel (more gives 402 or 503).
- Real data only in `dados-reais/` (gitignored). OBS only, never the Giovanna Karolynna tenant. Production read only. No migration, n8n change or `nucleo_modo` change without the owner.
- Subagents always with a smaller `model`.

## Close
At each step's end: update `docs/nucleo-progresso.md`, one local commit (no AI footer), and at most 10 lines in Portuguese to the owner: what is done, what waits on him, what comes next.

# Prompt: phase 3B, the evaluation bench (orchestrator)

Paste below the line into the orchestrator chat (Claude), in `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `main`.

---

You orchestrate phase 3B of the agent core: the evaluation bench. Use the `orquestrar-opencode` skill: block B goes to OpenCode on free models; blocks A and C are yours. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

## Read first
1. `docs/nucleo-plano-fase-3b.md`: the plan. Its decisions B1 to B10 are final; change one only by a new decision written in the progress file.
2. Spec `docs/plano-core-agente-v6.md`: 17.3, 17.6, 18 item 3, section 26.
3. `docs/nucleo-progresso.md`: the C06 section (the latest paid runs and their cost).
4. The runner in `features/nucleo/testes/casos-pagos/` and the launcher `scripts/casos-pagos-do-nucleo.mjs`.

## Order
1. Block A yourself (T3B-01, T3B-02). Commit, so the worktrees have them.
2. Block B, one brief per task, through the skill. Each brief carries the decisions of the plan it touches; the executor has not seen this conversation.
   - Accept nothing on the report alone (skill section 5).
   - One worktree at a time (`crm-exec`): the tasks run one after the other.
3. Block C as the plan says:
   - T3B-20 and T3B-21 can be done while B runs.
   - T3B-23 paid only with the owner's cap.
   - T3B-24 only with the labels and judge access.
   - T3B-25 and T3B-26 after.
   - If something you need is missing, stop at that point and report.

## Before you are done
- The full dry run passes with no network call: `node scripts/bancada-do-nucleo.mjs --seco --sem-banco`.
- Use the `fechar-entrega` skill to close.

## Money and data
- No paid call before the owner gives the cap for that run. Track the real cost after every case and stop at the cap.
- Real data only in `features/nucleo/testes/bancada/dados-reais/` (gitignored, B7). Never in a brief, never in git.
- OBS only; never Giovanna Karolynna's tenant or numbers.
- Production is read-only SELECT.

## Forbidden
Section 8 of the plan. Also never put secrets in chat, files or briefs; ask for the judge key to be placed in `.env.local` by the owner.

## Close
At each block's end:
1. Update `docs/nucleo-progresso.md`: decisions you made, which model did each B task and how many attempts, tests, cost.
2. Make one commit.
3. Give the owner at most 10 lines in Portuguese: what is done, what is waiting on him (judge access, cap, labels, questions), and what comes next.

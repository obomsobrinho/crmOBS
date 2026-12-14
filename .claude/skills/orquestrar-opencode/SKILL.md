---
name: orquestrar-opencode
description: Claude Code writes the spec and reviews, OpenCode on free models writes the code and runs the offline tests, in a separate worktree. Use when the owner asks to run, delegate or orchestrate a task through OpenCode.
---

# Orchestrate OpenCode

Only the orchestrator (Claude Code) follows this. **If you are running inside OpenCode, ignore this skill.**

Roles: the orchestrator writes the brief, starts OpenCode, verifies and reviews. The executor (OpenCode,
agent `executor`, `.opencode/agents/executor.md`) writes code and runs offline tests. Do not use this for a
change of a few lines: brief plus review costs more than doing it.

## 1. Workspace

A git worktree outside the repo. Use the absolute path in every command (the shell's current folder does not
persist):

```bash
W=/c/Users/franck/Desktop/Desk/projetos/crm-exec
git worktree list
git worktree add "$W" -b exec/<task> HEAD
cd "$W" && npm ci
```

- Never copy any `.env*` file into it.
- It starts from the last commit. Uncommitted work in the main checkout is NOT there: if the task needs it,
  stop and tell the owner.
- If `crm-exec` already exists, another task owns it: do not reuse or reset it.
- `.opencode/agents/executor.md` must exist in the worktree (it must be committed). Without it, do not run.
  Never copy it in by hand: it would end up in the patch.
- **Baseline:** run the brief's verify commands in the clean worktree before the first run. If they already
  fail, fix the brief or the environment first: that is not the executor's failure.

## 2. The brief

One file per task, written to the session scratchpad. All fields, no blanks:

```markdown
# Task: <one line>
## Context
<what exists, which files to read first, decisions already taken that apply>
## Files you may change
<explicit list; anything else is off limits>
## Done when
<observable behaviour, one bullet each>
## Verify
npx vitest run --project unit <test files>
npx tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js --max-warnings 0 <changed files>
## Do not
Commit, push, apply migrations, touch n8n or deploy. Do not edit, skip or delete a test to make it pass.
Do not add dependencies or refactor beyond the task. Never invent a value: stop and say so.
## Report
Files changed, the real output of the verify commands, what is left undone. Ten lines at most.
```

`--project unit` is required: without it the SQL tests are skipped silently and the run looks green. The
executor can only run the commands above (plus read-only `git`); do not ask it for others.

One task = one behaviour, small enough to review in one reading. Put in the brief every earlier owner
decision the task touches: the executor has not seen the conversation.

## 3. Run

In the background, with all output in the scratchpad:

```bash
OC="$LOCALAPPDATA/Programs/ai.opencode.desktop/resources/opencode-cli.exe"
cd "$W" && timeout 1800 "$OC" run --standalone --archived --auto --agent executor -m <model> --format json \
  --title "exec <task>" -f <brief.md> "Follow the attached brief." </dev/null > <out.jsonl> 2> <err.txt>
```

- Resuming a session takes the SAME full command plus `--session <sessionID>`. Without `--agent executor`
  the run falls back to an agent with a free shell.
- `</dev/null` is required. `--standalone` keeps the run away from the owner's desktop session.
- Read only what you need from the JSON: the last `"type":"text"` event (the report), any `"type":"error"`
  event, and `sessionID`.

## 4. Model queue

1. `opencode/muse-ember-1.1-free`
2. `opencode/deepseek-v4.1-flash-free`
3. `freellm/auto`
4. `opencode/mimo-v2.6-flash-free`, `opencode/hy4-flash-free` (only if `freellm/auto` is down or out of quota)

Free model names change: check `"$OC" models` when one is unavailable, and ask the owner before adding a
new one to this list.

Two different kinds of failure:

- **Model error** (does not count): non-zero exit, `"type":"error"` event, quota, 429, 503, timeout, empty
  answer. Go to the next model in the queue with the same brief, keeping the worktree.
- **Task failure** (counts): verify does not pass, a file outside the list changed, a test was weakened, or
  the report claims something the diff does not show.

**Quota runs out: switch and continue, without asking** (owner, 14/12/2026). Keep the worktree (the code
done so far is not at fault) and run the next model on the same session: the full command of section 3 with
`--session <sessionID>`, the new `-m` and the message "Continue the attached brief from where it stopped.".
If the session cannot be resumed, start a new one in the same worktree and say in the brief that it is
partly done.

**Quota ledger**, `~/.config/opencode/orchestrator-quota.md`, outside the repo so it survives sessions:

- When a model hits its free limit, write one line: model, when it ran out, when it resets **as OpenCode
  reported it**. If the error gives no reset time, write `unknown` and never estimate one.
- Before EVERY run, read it and take the highest model in the queue whose reset time has passed (or that has
  no line): go back to the better models as soon as they return. Delete lines that have passed.
- A model marked `unknown` is tried once on the next task; if it still has no quota, keep the line.
- The owner may also report a reset seen in the desktop app: record it.

**After a task failure the next model starts from a clean worktree**:

```bash
git -C "$W" reset --hard && git -C "$W" clean -fdx -e node_modules
```

On task failure:

1. First failure: same model, same session, with the failing output.
2. Second failure: take the next model, fresh session, same brief plus one line about where it got stuck.
3. That model also fails twice: before taking over, re-read the brief. If both stopped at the same point,
   the brief is the suspect: fix it, tell the owner and ask whether to try the executor again or take over.
   Otherwise do the task yourself and tell the owner.

At most four counted attempts per brief. If every model in the queue errors, tell the owner before doing the
task yourself, because it then spends the Claude quota.

## 5. Accept

Never accept on the report alone.

1. `git -C "$W" status --short`: only listed files changed. `git worktree list`: the same entries as before.
2. Read the diff, tests included (removed assertions, `.skip`, `.only`, loosened values).
3. Run the verify commands yourself.
4. What needs credentials or money is yours, never the executor's: SQL tests (`*.sql.test.ts`), tests with
   login, paid batteries (only as `fechar-entrega` allows).
5. Bring it over only if the main checkout is free of other work on those files (run in the main checkout):

```bash
git -C "$W" add -N .
git -C "$W" diff --binary HEAD > <scratchpad>/task.patch
git apply --check <scratchpad>/task.patch && git apply <scratchpad>/task.patch
```

Then close with `fechar-entrega`. Commit only when the owner asks.

## 6. Clean up

After the patch is applied, or the task is given up:

```bash
git worktree remove --force "$W" && git branch -D exec/<task>
```

## Security limits

The permissions of the `executor` agent do not cover `opencode_worktree_remove` (OpenCode 2.5.1 runs it
without asking), so it could remove another worktree of this repo. They reduce accidents, they are not a sandbox: tests run code the model
wrote, and that code can read any file of this user, the main checkout's `.env*` included. So the worktree
has no secrets, the diff is read before running anything new, and no task that needs a real credential goes
to the executor. Free models may keep what they receive: never put secrets or real contact data in a brief.

# OpenCode in this repo

This project is set up for Claude Code; `opencode.jsonc` loads the same instructions. Three differences, because OpenCode has no equivalent of these Claude Code pieces:

1. **All rules are loaded at once.** Every file in `.claude/rules/` is in your context, but each one applies only to the files it names at its top (for example `ui.md` to screens and components). `engineering.md` applies everywhere.
2. **No lint hook.** In Claude Code a hook lints every edited file. Here you do it yourself: after editing any `.ts`, `.tsx` or `.mjs` file under `app/`, `components/` or `lib/`, run `node node_modules/eslint/bin/eslint.js --no-warn-ignored --max-warnings 0 <file>` and fix every warning before moving on. A file you touch must come out clean (rules: `.claude/rules/engineering.md`, "Machine checks").
3. **Claude Code tools do not exist here.** Ignore mentions of subagents, `mcp__*` tools, Context7 and the Claude desktop app. The skills in `.claude/skills/` (`fechar-entrega`, `exportar-n8n`, `consultas-uso`) do load and apply.

Types: `npx tsc --noEmit --incremental false` (incremental hides errors in this repo).

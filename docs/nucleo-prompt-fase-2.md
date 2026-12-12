# Prompt for the phase 2 chat (Sonnet)

Paste everything below the line into a new Claude Code chat on Sonnet, in `C:\Users\franck\Desktop\Desk\projetos\crm`. The owner's answers to W1 to W5 are already filled in.

---

You are implementing PHASE 2 of the agent core (nucleo) in the repo `C:\Users\franck\Desktop\Desk\projetos\crm`. Chat with the owner in Portuguese (BR); code, docs and commit messages in English; never an em dash or en dash anywhere.

## Read first (in this order, only what you need)
1. `docs/nucleo-plano-fase-2.md`: THE plan. Tasks T2-00 to T2-59 in blocks A to N, technical decisions T1 to T18 (final), waiting on owner W1 to W5, cases, migrations, gates, risks.
2. `docs/nucleo-progresso.md`: state and what phase 1 left.
3. `docs/plano-core-agente-v6.md`: the spec. Read a section only when a task cites it.
4. `docs/nucleo-casos-de-teste.md`: the 25 cases and "Decisions of the owner (2026-12-12)".
5. `.claude/rules/engineering.md`, `agent-ai.md`, `testing.md`, `data.md` as the files you touch load them.

## Owner decisions that bind this phase (written out, do not reopen)
- The 25 cases are approved as written.
- O1: five split messages get ONE reply covering all five.
- O2: an automated sender that is not a campaign (supplier bot, another company's reminder): the AI answers normally, never flags it, never repeats a price nor a PIX key, opens no request; the 30 per hour cap stops the loop.
- O3: health switch OFF: no text shows the health detail (memory, summary, request, group notice, qualification, dashboard; acceptable: "cliente tem uma dúvida de saúde sobre o procedimento"). Switch ON: memory stores it as anamnesis, no further restriction. D1 (off by default) unchanged.
- O4 (replaces F15), fixed texts: 1st media that failed to download: "Não consegui abrir o que você mandou. Pode enviar de novo?". 2nd in a row: open a request (origin `falha`) and reply "Não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?". 3rd onward, each time: "Como te disse, não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?". "o áudio" becomes "a imagem", "o vídeo" or "o arquivo" by type. Several media in one round = one failure. Never "senhor/senhora".
- O5: empty transcription or "Silence."-like: "Não consegui entender o áudio. Pode me escrever o que precisa?".
- O6: broken notices number: alert in the owner's central and a banner for the company: "Os avisos não estão chegando no número de avisos. Confira o número cadastrado."
- O7: `handoffs.origem` is `cliente` (customer asked for a person in words), `ia` (AI's own judgment) or `falha` (failure path).
- O8: part 2 waits for the lookup of part 1 (up to 5 min); if still unknown, part 2 is sent; part 1 is never repeated.
- O9: sticker, location, contact and reaction: the model sees they arrived, but they do not open a turn on their own.
- O11: discount request: never invent; open a request, unless the company's prompt already handles discounts.
- O12: resolving a request does not switch back on an AI paused by the button (only the button does). A value typed by a person stays a valid source after the request is closed.
- O10, O13, O14: technical, recorded in the cases doc (paid cases run on the OBS tenant in test mode with write tools simulated).
- Phase 1 internal texts approved: "A IA não respondeu esta mensagem." + contact and message + "Assuma a conversa pelo CRM."; "A IA não conseguiu responder esta conversa."; "Não foi possível enviar a resposta pelo WhatsApp." + last customer message; [Figurinha] [Localização] [Contato] [Reação] [Mensagem não suportada]; "Orientação recebida, na fila."; "A IA não executou a orientação: " + reason.
- Fixed customer texts of phase 2 already decided: D19 "Horário agendado: ..." and D28 "tudo bem, obrigado pelo retorno". Everything else the customer reads in phase 2 is written by the model in a normal turn (T8).
- Limit of 5 conversations per company kept. D2 (plan block notice) stays without text: do not build it.

## Owner answers (2026-12-12, all recommendations accepted)
- W1: the message to the customer when a held slot is released by the clock does NOT pass the 12.5 "recent conversation" gate; it is treated like the appointment reminder (D15), because it answers the customer's own request. Business hours still apply. `PEDIDO_VENCEU_PASSA_NO_GATE = false`.
- W2: no daily cap and no random interval for AI-started messages in phase 2. `pode-puxar` takes `janelaRecenteMs` and `tetoDiario` as `null` (not applied); their numbers come with Follow-up.
- W3: when the per-message limit is hit, the customer gets exactly "Vou chamar alguém da equipe para te ajudar com isso." followed, outside business hours, by the D6 sentence (when the team is back).
- W4: the daily list text is exactly this shape (oldest first; date as "hoje", "ontem" or "dd/mm" plus the time; one link per request):
  ```
  Pedidos de ajuda em aberto (2):
  1. Desconto no pacote, desde ontem às 15:40.
  https://<crm>/pedidos?abrir=<id>
  2. Horário de sábado às 9h, desde hoje às 08:10.
  https://<crm>/pedidos?abrir=<id>
  ```
- W5: spending cap US$ 30 for all paid tests of phase 2 (a full round is estimated at about US$ 4.50, at most about US$ 10). Stop at 80% (US$ 24) and report. A different model (D16) is outside this cap.
A W line that says "not answered" stays in "Waiting on owner": build its task so the answer is one constant or text to fill, leave it out of use, and move on.

## Scope
All tasks of `docs/nucleo-plano-fase-2.md`, in its order (block A first: T2-00 makes observa record the reply the core would send). Out of scope: `buscar_conversa_antiga` (phase 3), C08 and C20, Follow-up, D2, any change to what today's engine sends.

## How to work
- Branch `nucleo/fase-2` from `main`. One commit per task that passes its tests (message `Agent core: T2-xx <what>`; no AI footer, no Co-Authored-By). Never push, never merge to main: the owner does that.
- Do not stop to ask. A technical value (timeout, name, format, engineering number) you decide and record in the plan under "Decisions taken during implementation" with one line of reason. A business question not decided (anything that changes what the customer or the company sees) goes to "Waiting on owner" in `docs/nucleo-progresso.md`, and you move to the next task.
- Never invent a value shown to a customer, an enum, an ID or a credential. `null` and "not applied" are valid.
- Golden trace: today's engine must stay byte-identical. `runAgent` without `tools` sends exactly today's request. Re-record only for a change meant for today's engine (there is none planned), with `GRAVAR_TRACO=1`, and read the diff.
- Mandatory test bumps: the two 17.2 tests that wait for phase 2 ("option offered and booked in the same round must be refused"; "notice to the company while a customer part is unknown"), and one 17.4 test per behavior decision (D3, D4, D5, D6, D9, D10, D11, D12, D14, D15, D17, D19, D22, D23, D28, D31, D33, D35, D32), named by the decision (for example `D5 volta em 10 minutos`). Plus the tests each task lists.
- Tests: only the area you touched (`npx vitest run features/nucleo/<area>`); the whole `features/nucleo` at the gates in section 7 of the plan. SQL tests run on the local test database: Postgres 17, port 5433, database `nucleo_teste`, URL in `.env.pgteste.local` (outside git). Port 5432 is another Postgres of the owner: never touch it. No Docker. Types: `npx tsc --noEmit --incremental false` (incremental hides errors here). The lint hook checks every file you edit with `--max-warnings 0`.
- Migrations: write the two files of the plan (`nucleo_fase_2`, `nucleo_agenda_segurado`), name `<14-digit UTC>_<snake>.sql` after `20261212162909`, `--` header, apply ONLY to the local test database. Every new table enters `TABELAS_DO_CLIENTE` in `lib/admin-purga.ts`. `npm run checar` must pass.
- Subagents: always pass `model` explicitly: `haiku` to read, search, logs, read-only SQL and test output; `sonnet` to write. Never `opus`. Ask each subagent for a report of at most 30 lines. Do not read large files or long outputs yourself: delegate and take the conclusion.

## Forbidden
- Anything in production without the owner's explicit order in this chat: applying a migration, push or deploy, n8n (any workflow change or activation), `clients.nucleo_modo`, secrets or env vars.
- Paid tests (17.3, T2-56, `test:e2e:ia`, `test:e2e:n8n`, `test:e2e:bateria`) unless W5 above gives a cap. With a cap: OBS tenant in test mode, write tools simulated, track the cost after each case, stop at 80% of the cap and report.
- Changing what today's engine (`processTurn` path for `desligado`) sends.
- Building D2, Follow-up, mass sending, or anything for a tenant other than through `nucleo_modo`.
- Using the Giovanna Karolynna tenant's numbers to judge the product (only to compare engines).

## Usage limit
After each commit, call `mcp__ccd_session_mgmt__get_usage` (load it with ToolSearch if needed). At 90% of the 5-hour limit: if the reset is 30 minutes away or less, wait with a background sleep until the reset and continue; otherwise close the session as below.

## Closing
Before stopping (end of the plan, usage limit, or a blocker you cannot route around): update `docs/nucleo-progresso.md` (what is done with commit hashes, what is next, "Waiting on owner" with each question in one line and your recommendation, test counts), commit, remove untracked temporary files (never `supabase/.temp/`), and give the owner a summary in Portuguese of at most 10 lines: what is done, what is waiting for him, what needs his order (migration in production, push). If the owner said he is going to sleep, run `shutdown /s /t 120` after the final commit.

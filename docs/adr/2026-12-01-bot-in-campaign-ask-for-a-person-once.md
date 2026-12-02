# A bot in a campaign conversation: the AI asks for a person once, then silence

Status: Accepted (owner, 01/12/2026; branch `claude/agente-solido`, not merged yet). Supersedes the "silence always" of `docs/adr/2026-11-24-campaign-origin-embed-and-first-reply-window.md` for bots, and the first version of this file (fixed phrase silenced, 01/12/2026 night).
Area: agent-ai

## Context

On 12/11/2026 Tony answered five bots of the Lajinha campaign with "Não consegui entender direito, pode repetir?". On 24/11/2026 the lock made every detected bot SILENT. The night of 01/12/2026 silenced the fixed phrase in campaigns. Reading the result, the owner: the AI clearly understood the TEXT, so "não entendi" makes it look dumb; a written bot message must be recognized as a bot, and the right move is to work around it and ask for a person; if the bot keeps answering, stop; if a person comes, the prospecting goes on. "Simples, direto e inteligente."

## Decision

- Campaign conversations only (owner). Two detectors: the code lock (`decisaoDoTurno`, before the model, unchanged) and the model itself: in campaign turns the prompt carries `### RESPOSTA AUTOMÁTICA` (`blocoDoRobo`, `lib/resposta-automatica.ts`) and the output schema gains `resposta_automatica` (absent in every other turn).
- First bot reply after the send: ONE short message written by the AI asking for a person of the team, never "não entendi", no re-introduction, no sales question (`agent_turns.robo = 'pediu_pessoa'`). Bot again: silence from then on (`robo = 'silencio'`; with the lock it costs no model call). A person afterwards: normal attendance, and the "Lead da campanha respondeu" notice fires (the ask does not count as our reply).
- The notice is scheduled only after the model, never for a bot.
- The fixed phrase that still escapes in a campaign is silenced, except when the batch has audio (audio is always a person; owner).
- Who decided the ask before: `agent_turns` read by phone since the send (`jaPediuPessoaDesde`); a failed read asks again (one extra message beats silencing a person).

## Consequences

- Cost: the block (about 150 words) and one boolean only in campaign turns, about US$ 0.00015 per campaign reply on `gpt-5.4-mini`; it saves the paid loops with bots.
- The campaign cron never counts a bot as "respondeu": besides the code lock, a received message whose agent turn set `agent_turns.robo` is marked `roboPelaIa` (`marcarRoboPelaIa`, `features/campanhas/regras.ts`: the first real turn of the same phone up to 5 minutes after it).
- The model tends to reuse the example sentence of the block almost verbatim.

## Evidence

Re-run of the 19 real Lajinha cases (01/12/2026, `scripts/ensaio-do-prompt.mjs`, real model, dryRun), real timings and moved 10 minutes later (past the lock window): the 17 bots got exactly one "Oi! Acho que caiu na resposta automática. Consegue me passar para alguém da equipe? É sobre o atendimento de vocês no WhatsApp." (or a close variation) and silence on the bot's next messages; the two people (Belizário by audio, Lolô) were attended. Scenarios in `e2e/falhas-do-turno.design.spec.ts` (first time asks, again silence, a person after the ask is attended and notified, audio keeps the phrase).

## Three reply states per lead (owner, 01/12/2026, same day)

The owner needs to tell apart "no reply" (the number may be dead), "only a bot" (the number works, nobody read it) and "a person replied". `prospeccao_campanha_leads.status` gains `robo` (migration `20261201142134`, applied 11h21): set by the cron when only automatic replies arrived (`roboEm` in `respostasDosEnvios`), it only goes up to `respondeu` when a person writes, never down; `respondeu_em` holds the first reply (the bot's while `robo`). "Quem não respondeu" includes `robo` (owner: for him there was no reply). Label "Robô", dashed badge (neither good nor bad). The past sends were recomputed by `scripts/recalcular-robos.mjs` (owner: "isso é métrica para nós"): 20 changes, 11 `respondeu` to `robo` and 9 `enviado` to `robo`; "Lajinha segunda campanha complementar" now reads 16 bots, 3 replied and 24 without reply. One of the 3 is probably the Sanglard bot: its turns predate the agent verdict, and the code lock never caught it.

## A bot answering in the middle of the sequence (owner, 02/12/2026)

Context: a reply while the campaign sequence is still going out made the turn wait up to 40 s (`ESPERA_DA_SEQUENCIA_MS`) before the model, and the `/api/agent` route has 60 s, so a slow model cut the turn. With bots it always happened (they answer the first part in seconds).

Decision:
- While `origemDaCampanha` says `enviando` (the cron reserved the lead and the text is not written yet), `processTurn` reads the history once more and runs `decisaoDoTurno` BEFORE the wait. The first-reply rule already applies to the batch (within 120 s of the send, nothing of ours before, no audio, the look of automation). `silenciar` ends the turn without waiting and without the model: `agent_turns.robo = 'silencio'`, `silenced = 'resposta_automatica'` (existing values, no migration), with the campaign's agent (`escolherAgente` runs first) and after the subscription and agent switch gates. The extra read happens only when `enviando`; a failure there fails the turn like the history read does.
- A batch that looks like a person keeps the wait, lowered to 25 s, so wait plus model fit in the 60 s.
- After the whole sequence is out nothing changes: the silent turn is not `pediu_pessoa`, so the bot's next message gets the one "ask for a person" turn.

Accepted risk (owner): a short bot without the look of automation ("Olá, como podemos ajudar?") still waits and goes to the model; a person who writes a long text in the first 120 s gets no reply to that batch, and the next message is attended.

Evidence: `e2e/falhas-do-turno.design.spec.ts` (fake DB, Evolution and model): `enviando` plus a menu bot is silent in a few ms with zero model calls and `robo = silencio`; `enviando` plus a person waits for the sequence to end (about 4 s in the fake) and is attended with one model call.

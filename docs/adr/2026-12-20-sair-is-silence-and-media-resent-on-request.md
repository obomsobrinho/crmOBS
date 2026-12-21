# SAIR gets silence, and a media already sent goes again when the person asks

- Date: 2026-12-20
- Status: Accepted (owner)
- Area: agent-ai, campaigns
- Changes "once per conversation" of `docs/adr/2026-11-04-agent-sends-registered-media.md`

## Context
While labelling the campaign replies the owner settled three behaviors:
- Who answers SAIR to a campaign should get no reply at all. The prompt asked for one confirming sentence.
- After a clear no, the agent should only thank and close. The prompt offered sites, systems and the Instagram.
- A person who asks for the video again should get it. Each media went once per conversation by code, so the
  AI said "te mandei de novo" and nothing was sent (two real replies, checked in `chat_messages`).

## Decision
- **SAIR is code, not prompt.** `normalizeOutput` in `lib/agent.ts` turns an empty reply into "Deixa eu confirmar isso
  com o time", so the model cannot be silent. `respondeuSair` (`features/campanhas/regras.ts`): one line of the batch
  is only the word SAIR. In a campaign conversation `processTurn` ends the turn before RAG and model, with
  `silenced = pediu_sair` and `diagnostics.pediuSair`. The core goes through the same path.
  - The other stop phrases ("pare", "não faz sentido") and SAIR inside a sentence still go to the AI, which confirms
    in one sentence: the owner decided only SAIR.
  - The campaign cron is unchanged: `ehPedidoParaParar` still takes the lead off the list.
  - No model means no "Lead da campanha respondeu" notice for a SAIR.
- **Resend on request.** `pedeDeNovo` (`lib/midias.ts`) is the code gate: the message names the type (vídeo, foto,
  PDF) or says it did not arrive or asks again. Only then the sent media is back in the list, with one extra prompt
  line, and the model decides if it was really a request. Any other turn keeps once per conversation, and the prompt
  is byte for byte the old one.
- **SEM INTERESSE of the OBS default persona**: a clear no is one short thank you, with no offer, link or question.
  "Vou pensar, mais pra frente" keeps the old two messages (not part of the decision). SQL update of
  `clients.persona` plus `agent_publications` 120; the previous text is publication 119. "Natasha Chales" untouched.

## Consequences
- The persona line "Vídeo já enviado não se anuncia de novo" should gain "a menos que peçam" once this code is live;
  before that it would announce a video that does not go.
- The regression baseline of 2026-12-17 was measured with the previous persona.

## Evidence
- `scripts/falhas/`: SAIR in a campaign gives zero messages and zero model calls; outside a campaign the AI answers;
  a sent video asked for again goes again. Golden trace re-recorded: only insertions (three scenarios and the `midia`
  field).
- Not run with the real model (paid, no cap given).

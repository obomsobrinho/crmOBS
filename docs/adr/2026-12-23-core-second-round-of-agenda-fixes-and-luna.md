# The core's own rules caused most of its errors; the yes is read from the question we asked; gpt-6-luna measured

Status: Accepted. The owner picked `gpt-6-luna` on 2026-12-23.

## Context
On 2026-12-23 the old engine and the core answered the same 40 situations (phrases nobody had used), 3 times each, both on `gpt-5.4-mini`: 76 against 101 of 120. Of the core's 19 wrong conversations, 15 came from our own code rules (situations 8, 12, 25, 71, 72), not from the model: a cancel asked without the word "cancelar", "no mesmo horário", a yes that did not say which of the offered times.

The owner asked for the fixes and then for `gpt-6-luna` against the current model on the core.

## Decision
- **The question we asked is the evidence for the yes.** A cancel or a move runs when our last line asked about THAT appointment, with day and hour, and the answer is not a refusal (`jaPerguntouSeCancela`, `jaPerguntouSeTroca`, `comecouComSim`, `features/nucleo/regras/travas.ts`). Knowing every verb a person may use is not needed. "Cancelar ou trocar?" answered with a plain yes is asked again, and a "não" never runs anything.
- **"No mesmo horário"** takes the hour from the batch, else from the last hour named, else from the appointment she has; two candidates mean the model asks.
- **Several times offered and none picked**: the model may not book (`naoDisseQual`).
- **Waiting for the person's yes is a question to the person**, never a request to the team (`esperaSim`).
- The weekday and the date are compared with the hour written between them ("dia 26 às 14h, que é quinta né"), "quarta mensagem" is a count and not a Wednesday, and "mais uma na sexta, mantendo a de quinta" books Friday.
- A complaint about the attendance itself always reaches the team (`reclamouDoAtendimento` and one prompt line of the core).
- **The last of the 6 model calls has no tools**, so a turn that looped ends with an answer instead of "a IA não conseguiu responder".

## Evidence
All on the core, code grader; "judge" is Claude Sonnet 5.5, which only advises.

| Run | gpt-5.4-mini | gpt-6-luna |
|---|---|---|
| The 7 situations that had failed, same phrases, 3 times | 21 of 21 | 21 of 21 |
| Set 1: 40 new phrases, 3 times, before the second batch of fixes | 107 of 120 (code and judge: 100) | 113 of 120 (code and judge: 105) |
| Set 2: 40 other new phrases, written after all the fixes | 40 of 40 (once) | 91 of 92 (the third time stopped halfway) |
| Cost per conversation | US$ 0.0038 | US$ 0.0004 |
| One model call, median and p95 | 1.6 s, 2.2 s | 1.6 s, 2.8 s |

- Set 1, the one serious error: "quero dia 26 às 14h, que é quinta né" was booked by `gpt-5.4-mini` on a day nobody confirmed, 3 of 3. Luna corrected the date. The code settles it now.
- Set 2 has no judge. Claude read it: one more Luna error the grader misses (69, once: it promised to check whether another person is a client).
- The judge is wrong on 72: it says the team was not told of the late move, but the note goes in the round summary, which the judge does not see.
- Free tests: 747 of the core and 157 with the database passed, 3 skipped.
- Total spent on the comparisons of the day: about US$ 4.84 of the US$ 5 cap.
- **The OpenAI balance ran out during set 2** (429 `credit_balance_exhausted`).

## Not proven
- Real WhatsApp messages on this code, and long conversations on Luna (every measured one has 1 to 3 turns).
- Luna in the other uses of the model (conversation summary, test screen).

## What the choice needed
- Chat Completions only accepts tools on it with `reasoning_effort: "none"` (`esforcoDoModelo`, `lib/agent.ts`).
- Its price is in `PRECOS_POR_MODELO` (`lib/custo-ia.ts`) with source and date: US$ 0.10 input, 0.01 cached, 0.50 output per million (https://developers.openai.com/api/docs/pricing). An unknown model has a null cost.
- The monthly cap is in tokens, so it does not change by itself.

## Files
Outside git, in `features/nucleo/testes/bancada/dados-reais/`: `motor-antigo-contra-novo-2026-12-23.xlsx`, `motor-novo-atual-contra-luna-2026-12-23.xlsx`.

## Addendum, same day: a move asked with no move word
- Production conversation (DDD 00) on the new engine: "lembrei que segunda tenho q buscar peça. pode ser terça no mesmo
  horario?" was not read as a move, our question said "terça às 14h, no lugar da reunião de segunda?", and the
  "isso, pode trocar" was asked again. The move only happened one message later.
- `trocaPedida` now also reads: her own day cited, another day asked, "no mesmo horário". She still confirms first.
- `jaPerguntouSeTroca` accepts "no lugar de" and "em vez de" in our question. The rule is unchanged: the new day and hour
  are in it and no third time is.
- Repeating the conversation showed a worse one: after "Pronto, a reunião ficou para terça", "que dia ficou mesmo?" was
  answered with "a troca não foi possível". The model asked to move to the slot she already had and the tool said it was
  taken, by herself. `marcar` and `remarcar` now answer that she is already booked there and that it stands.
- "Que dia ficou?" from someone with an appointment is read by code (`perguntouQuandoFicou`), and "ficou para terça" in our
  line closes the change asked before, so a later yes moves nothing.

## Addendum, same night: "hoje" as nowadays, and a booking nobody asked for
- "queria um sistema pra minha oficina, hoje é tudo no caderno" was read as a request for a slot today, so the code told
  the model to say today is full and offer the next day. `semCostume` (`horario-pedido.ts`) drops the word when its
  clause asks for no slot; an hour or a period keeps it a day.
- In one rehearsal of five the model then booked Thursday 13h with no hour ever said. The guard `ninguemDisse` had read
  "uma conversa" as one o'clock. `horaSolta` (`falado.ts`) counts a bare number or word as an hour only when no noun
  follows it, and a day with no hour named by anyone now refuses any booking in that round (`naoMarcar`).
- After the fix: 0 early offers and 0 ghost bookings in 3 rehearsals of 7 conversations.

## Addendum, same night: the company's own way of answering a price question
- The core rule sent every unregistered price to the team, even when the company's text says how to answer ("the value
  comes in the proposal", "the plans are on the page"). The OBS opened a useless request in about half of the rehearsals.
- The rule in `regras-do-prompt.ts` now says: when the company wrote how to answer it, that is the whole answer; only with
  nothing written does the team get it. Rehearsed: a made up clinic with no price still called the team 6 of 6.
- OBS prompt changed with the owner's order: introduces itself in the first reply, asks before inviting, never lists hours in
  the invitation, sends no media in a custom project conversation. Residual: once in a while the reply is right and a
  request is opened next to it.

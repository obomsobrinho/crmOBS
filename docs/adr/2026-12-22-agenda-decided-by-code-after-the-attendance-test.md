# Core: the agenda and the "nobody told me" question are decided by code

- Date: 2026-12-22
- Status: Accepted (technical; it enforces rules the owner had already decided)
- Area: agent-ai, testing

## Context
The first paid run of the attendance sheet (700 conversations, gpt-5.4-mini) had 513 right and 39 of 83 situations
approved. The errors were not about wording: 27 of 36 cancel or move conversations ended with the wrong agenda, an
ambiguous "esse aí mesmo" was booked every time, "3 da tarde" was never booked, and 24 of 44 questions with no
registered answer never reached the team. The prompt already said the right thing in all of them.

## Decision
- **Code reads the message and calls the tool before the model** (`server/reserva-por-codigo.ts`): cancel, move,
  presence, "when is my appointment", nobody booked, taken or half-hour slot, slot under the minimum notice (held, team
  called), any day, urgent today, second option, weekday that does not match the date. Whatever is in doubt is asked,
  never booked. The readers are pure: `regras/horario-pedido.ts`, `falado.ts`, `mudar-agendamento.ts`,
  `leitura-da-agenda.ts`.
- **Cancel and move always ask once** and act on the yes to a question of ours, whoever asked it. `remarcar` accepts an
  exact time. While a move is open, `marcar` is refused, so the old appointment never stays next to the new one.
- **Life at risk** is read by code (`regras/risco.ts`): the team is called and a reply without the immediate help never
  goes out (`LIGUE_192`).
- **A question with no registered answer** is marked by the model in `so_o_time`, a schema field only the core has,
  first in the output. Marked and not sent to the team: one retry, then the code opens the request. Around it, code
  settles what the model got wrong: "wrong number" is not accepted when the message speaks of something from here
  (`falaDaqui`), a price question is never dropped (`falouDoPreco`), who offers something to the company goes to the team
  (`ofereceAEmpresa`), asking for a customer's contact always goes to the team (`pediuContatoDeOutro`), and a refusal of
  somebody else's data never promises to confirm it (`soARecusa`).

## Consequences
- Today's engine is unchanged: `so_o_time` exists only in the core schema.
- `testes/casos-pagos/motor.ts` changed in two points, and this affects measurement. A `ver_horarios` run by code before
  the model is recorded as a call (`porCodigo`), because C10 and C18 check that the agenda was read. And an offer
  repeated in the simulated database keeps its number, as `nucleo_proposta_acrescentar` does. No regression case, no
  grader and no row of the sheet was changed.
- Unit tests that described the old behavior were rewritten openly: `horario-pedido.test.ts`,
  `reserva-por-codigo.test.ts`, `pensar.test.ts`, `ferramentas.test.ts`, `ferramentas.sql.test.ts`.
- **The result below is measured on the same phrases the fixes were made against.** It proves the known errors are gone,
  not that a new phrasing passes. "New phrases" below is the measure to quote.

## New phrases, same day (the honest number)
Three phrasings per situation written by gpt-5.4-mini, which saw the situation and the known phrases but not the code:
polite and long, hurried with typos, and transcribed audio. 249 conversations, one each, code frozen (same hash before
and after), phrases that drifted from the situation replaced BEFORE the run.
- **232 of 249 right (93%), 66 of 83 situations with no error.** The code graded 237; reading all 249, Claude marked 5
  more (6d, 64c, 73c, 75e, 77e). Long 79 of 83, hurried 81 of 83, audio 72 of 83.
- One cause explains 10 of the 17: a number in words is only an hour when followed by "horas", "e meia" or "da tarde"
  (`POR_EXTENSO`, `regras/falado.ts`). "Hoje às onze" has no hour for the code, "hoje às onze horas" has. Same for a day in
  words: "quinta dia vinte e seis" lost the mismatch and was booked for Thursday 25 (40e).
- The others: 8e (a cancel said as "acho que não vou conseguir ir"), 10c and 73c (long sentence asking for the person's
  own appointment), 25c ("pode ser esse mesmo" was booked), 49d, 6d, 64c.
- Two wrong bookings (25c, 40e). No invented price, no data of another person, and the immediate help went out in every
  risk case.
- Not known: whether the real transcription writes hours in words or in digits. The style was simulated in text.
- Once these phrases are used to fix the code they stop being a measure: the next one needs new phrases again.
- Cost US$ 0.92 (0.12 to write the phrases). Files: `dados-reais/teste-atendimento-frases-novas.xlsx` (the owner's sheet
  with only the phrases changed) and `resultado-atendimento-2026-12-22-frases-novas.jsonl` and `.xlsx`.

## The 17 errors fixed, and the full regression, same night
- **The 17 conversations were run again after the fix: 17 of 17 right**, all read (US$ 0.08, US$ 1.00 in all for the new
  phrases). Same phrases the fix was made for: the errors are gone, nothing more. 93% stays the number to quote.
- What the code reads now: hours and days in words ("às onze", "dia vinte e seis", "quinze pras onze"), "n" and "dps",
  "I will not come" with nothing asked (the person is asked whether to cancel or move), an acceptance in any wording that
  does not say which time, and the ways of asking for one's own appointment. An hour range ("das 9 às 11") was read as
  11h, in digits too: a real bug, fixed.
- A question about who attends, or about a guarantee, that the reply walked past gets the retry.
- **C25**: `nucleo_chamar_pessoa` turns `origem` from `ia` to `cliente` when the customer asks for a person about an open
  request. Only `ia` changes; `falha` stays, because the failure path looks for it. Migration `20261223021755`, applied.
- **C09** passed 20 of 20 (it was 9 of 10), then 2 of 2 on the last code.
- **Regression, 17 measurable cases, 5 runs each: 13 perfect at the first run.** C03, C07 and C17 failed 1 of 5 each, were
  fixed and passed 5 of 5 when repeated. The full set was not run again after those fixes.
  - C07: the answer to an offer that names only the weekday ("na sexta tenho 8h ou 9h30") was not booked.
  - C17: the team's plain yes to a held slot ("Pode encaixar hoje às 13h") is now read by code (`timeLiberouOHorario`,
    `regras/ordem-do-time.ts`). A condition, a question, another time or a person who gave up stays with the model.
  - C03: a price only the customer named, repeated even after the retry, becomes "esse valor" (`semPrecoNenhum`).
- **C25 passed 3 of 5 and was left as is.** Read by Claude, the two failures are wording: the reply says the price depends
  on the project and the team has to see the case, which the owner approved on 2026-12-21, without the words the grader
  looks for. The grader was not touched.
- Reading the C07 passes found what the grader does not see: the person said "amanhã passo aí 9:30" about the time she
  already had, and the AI answered it was taken. And "não fui na cidade", on the day, got "vou cancelar" with nothing
  cancelled. Both are read by code now (5 of 5).
- The 17 old OBS conversations, run once and read: no evident error.
- Changed in the measuring code: the simulated `nucleo_chamar_pessoa` (`testes/casos-pagos/motor.ts`) follows the
  migration. No case and no grader was changed. Four unit tests of `travas-no-turno.test.ts` got another phrase, because the
  code now reads the old one before the fake model.
- Cost US$ 1.37 of the US$ 1.50 cap. Files: `dados-reais/regressao-2026-12-22-final*.json`, `replay-2026-12-22-final.json`.

## OBS prompt without price, and the full regression on it, same night
- Owner: only take the price talk out of the OBS prompt, no new rule about it. Five excerpts left (the fixed value per
  project, "sem falar de preço", "perguntou preço logo de cara", the price line of the proposal, and the price in the shop
  example). Published at 23h58 by one SQL update of `clients.persona` plus an `agent_publications` row (id 122,
  `published_by` null). The knowledge documents and the extra agent were not touched.
- **Full regression on the pushed code (`526a62e`) with that prompt, before publishing it: 15 of 17 cases 5 of 5, C03 4 of 5,
  C25 3 of 5** (the same wording as before). No reply stated a price of ours.
- C03 failed 1 of 5 and the cause was code: the result of `chamar_pessoa` carries the summary the model wrote, and it
  counted as a source. A price only the customer named, copied into that summary, was then accepted in the reply. The
  summary is no longer a source (`fontes: []`, `server/ferramentas.ts`). Test red before, green after; C03 5 of 5 and C17
  3 of 3 on the prompt that is live.
- The same prompt was tried on today's engine (dryRun, 12 conversations asking the price): no number stated. "Qual o
  valor?" alone is answered as bespoke work, not as Atenda; it was already so with the old prompt.
- Cost about US$ 1.00 of the US$ 1.20 cap. Files: `dados-reais/regressao-2026-12-22-final5-*.json` and `final6-*.json`.

## Evidence
| | first run | after the fixes |
|---|---|---|
| Conversations right (code and Claude's reading) | 513 of 700 | 693 of 700 |
| Situations with no error | 39 of 83 | 77 of 83 |

- The second column joins the last result of each conversation over four partial rounds, with small fixes between them:
  it is not one run of one version. The two last fixes (`pediuContatoDeOutro`, `soARecusa`) and "o time confirma" came
  after the money ended and are proven only by `testes/pergunta-sem-resposta.test.ts`, with a fake model.
- Left: 14 (says the visit is in person, not registered, 2 of 12), 17, 18, 61 and 68 (1 each), 59 (1, fixed in code after).
- Reading the passes found what no grader saw: `so_o_time` had made the AI promise to confirm somebody else's appointment,
  which the first run refused. Read the passes after every change of this field.
- Two processes with 10 conversations each hit the OpenAI rate limit (46 conversations with no result, run again). Up to
  8 at a time did not.
- Cost: US$ 5.04 for everything, 4 cents over the US$ 5 cap (an early sample of US$ 0.09 was left out of the sum).
- Other phrasings than the sheet: `testes/agenda-por-codigo.test.ts`, `regras/risco.test.ts`, `regras/travas.test.ts`,
  `testes/pergunta-sem-resposta.test.ts`.

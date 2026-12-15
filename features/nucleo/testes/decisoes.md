# Agent core: decision tests (spec 17.4, plan T2-55)

One named test per owner decision. Every row points to a test that exists and proves the decision
(fake brain and fake Evolution against the local test database, or a pure rule test). Decisions are
from `docs/plano-core-agente-v6.md`, section 2.

| decision | test name | file |
| --- | --- | --- |
| D3 daily list of open requests | D3 lista do dia goes to the outbox once | `features/nucleo/testes/relogios.sql.test.ts` |
| D4 mention an open request only if asked | D4 so menciona se perguntado | `features/nucleo/testes/pensar.test.ts` |
| D5 the AI comes back 10 minutes after a reply pause | D5 volta em 10 minutos, a team reply cancels, the button never returns | `features/nucleo/testes/fase2.sql.test.ts` |
| D6 fixed sentence saying when the team is back | outside business hours the tool says when the team is back; inside, nothing | `features/nucleo/testes/volta.test.ts` |
| D9 an AI-started message waits for business hours | D9 outside business hours the message waits for the opening | `features/nucleo/testes/relogios.sql.test.ts` |
| D10 stop approaching after the customer refuses | D10 parou de puxar writes the stop mark, and a new customer message clears it (T2-47) | `features/nucleo/testes/worker.sql.test.ts` |
| D11 a held slot waits for the team answer | D11 horario segurado: held, confirmed in place or released, per company | `features/nucleo/testes/fase2.sql.test.ts` |
| D12 the round that offers never books | D12 the round that offers never books; the customer's answer does | `features/nucleo/testes/ferramentas.sql.test.ts` |
| D14 the AI keeps attending while a request is open | D14 conversa continua com pedido aberto (T2-39 open requests block reaches the model) | `features/nucleo/testes/ferramentas.sql.test.ts` |
| D15 the gate never blocks a booked reminder | D15 lembrete nao passa no gate | `features/nucleo/regras/pode-puxar.test.ts` |
| D17 the notice goes out at once at any hour | D17 aviso na hora: outside business hours the notice still goes out at once | `features/nucleo/testes/ferramentas.sql.test.ts` |
| D19 an exact slot is booked at once | D19 horario exato agenda na hora, with the fixed sentence | `features/nucleo/testes/ferramentas.sql.test.ts` |
| D22 a far-day request is noticed at once | D22 dia distante avisa na hora: a slot 30 days ahead is held and noticed at once | `features/nucleo/testes/ferramentas.sql.test.ts` |
| D23 a failure-born request stays in the daily list | D3 lista do dia: two ticks send once, closed or empty day sends nothing, origin falha appears (D23) | `features/nucleo/testes/fase2.sql.test.ts` |
| D28 no interest gets the fixed line | D28 no interest gets the fixed line | `features/nucleo/testes/pensar.test.ts` |
| D31 an offer stays choosable for 24 hours or until notice | D31 proposta vence, is consumed once and never crosses companies | `features/nucleo/testes/fase2.sql.test.ts` |
| D32 a team value counts as a source while the request is open | D32 ordem do time vale como fonte | `features/nucleo/regras/fontes.test.ts` |
| D33 a value the customer typed is never a source | D33 valor do cliente nao e fonte | `features/nucleo/regras/fontes.test.ts` |
| D35 confirm which appointment before cancelling | D35 cancelar confirma qual, then cancels and asks for the new day | `features/nucleo/testes/ferramentas.sql.test.ts` |
| D1 health data only with the company switch on | D1 saude descartada com a chave desligada; D1 saude vale com a chave ligada | `features/nucleo/regras/memoria.test.ts` |
| D7 everything is kept while the account exists | D7 nada some sozinho: o teto nao apaga nenhuma memoria existente | `features/nucleo/testes/consolidar.sql.test.ts` |
| D27 deleting one contact and its memory is owner only | D27 so o dono apaga o contato (route guard) | `e2e/memoria-apagar.design.spec.ts` |
| O3 switch off means no health detail in any text | off carries the acceptable wording; on carries nothing | `features/nucleo/testes/blocos-da-memoria.test.ts` |

Related tests that are not the row above but prove the same decision from the other side: the D35
reschedule confirmation (`D35 remarcar confirma antes` in `ferramentas.sql.test.ts`), the D10 clear
on a new message (`D10 parou de puxar: the contact's new message clears the stop mark (T2-46)` in
`fase2.sql.test.ts`), the 30 minute notice interval of the current engine
(`lib/fila-de-pedidos.test.ts`), and both values of `PEDIDO_VENCEU_PASSA_NO_GATE` (T2-37b in
`relogios.sql.test.ts` for false and `pedido-venceu-gate.sql.test.ts` for true).

# The agent never denies being an AI; the "never admit" option is gone

Date: 2026-12-02. Status: Accepted (branch, not deployed). Area: agent-ai.

## Context

The guided builder had a checkbox "Nunca admitir que é uma IA" (`agent_config.neverAdmitAi`, default ON). With it, the compiled prompt told the model never to identify itself as an assistant, bot or AI and to dodge the question ("Tô aqui pra te ajudar de verdade"). The automatic legal review of the Terms of Use (02/12/2026) rated an agent that denies being an AI to a person who asks as a high risk: it deceives the person being served, on behalf of a paying company, with the Atenda name behind it. The owner decided to remove the option.

Survey of the published agents on 02/12/2026 (read only):

| Agent | Mode | Before | After |
|---|---|---|---|
| Giovanna (Giovanna Karolynna, default) | guided, `neverAdmitAi` ON | denied and dodged (IDENTIDADE, RESTRIÇÕES and a few-shot example) | does not announce itself; asked directly, says it is an intelligent assistant of the company |
| Tony (OBS, default) | advanced; its own text already says "não se anuncia, mas nunca nega" with a word-by-word answer ("Sou um agente de inteligência artificial! 😄 ...") | never denied | never denies; the base wording ("assistente inteligente") sits after its own example, which stays (PRECEDÊNCIA lets the company decide the manner) |
| Natasha Chales (OBS, campaign agent) | advanced, no text about being an AI | no rule at all | the base rule |

## Decision

- The option leaves the product: field, default, validation, checkbox and preset copy. A stored jsonb with the key is ignored and dropped on the next Save (`validateConfig`). No stored prompt is rewritten and no agent is republished: the served prompt is assembled on read, so the change reaches every agent on the next message.
- The rule is in the BASE tail (`regraDeSerIa`, `lib/agent-prompt.ts`, line in `CONDUÇÃO DA CONVERSA`), so it holds in guided, advanced, campaign agents and the fallback prompt: do not announce being an AI on your own; asked directly whether you are a robot or an AI, never deny or dodge, say you are an intelligent assistant of the company, and keep helping. "Nunca negar ser IA" is in `### PRECEDÊNCIA`, because a company text may say to deny.
- The line is short on purpose (shortened on 03/12/2026): the OBS prompt is at the edge of `LIMITS.persona`.

## Consequences

- The first wording put Tony at 17,046 characters, 46 over `LIMITS.persona` (17,000). On 03/12/2026 the owner asked to shorten the line without changing its meaning: Tony now compiles at 16,982 (16,949 with the agenda), 18 under the limit, so any growth of the base or of his text needs headroom again. Giovanna goes from 15,163 to 14,963; Natasha from 9,523 to 9,683.
- The guardrail has no AI-identity rule; nothing changes there.
- The Terms of Use item "(a confirmar, D3: transparência sobre o uso de IA)" is a text decision for the legal review, not changed here.

## Evidence

`e2e/ser-ia.design.spec.ts` (guided with and without the old key, advanced with a text that says to deny, fallback, validation drops the key). Sizes measured on 02/12/2026 with the old and new `compilarDoTenant` over the real rows, read only. Before deploying: `npm run test:e2e:ia` (base change, `agent-ai.md`).

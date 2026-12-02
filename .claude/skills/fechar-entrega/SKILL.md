---
name: fechar-entrega
description: Rodar a verificação completa antes de commitar uma entrega fechada neste CRM (tipos, lint, build e as suítes e2e certas). Use sempre que for fechar um passo, commitar código ou o usuário disser que uma entrega acabou.
---

# Fechar entrega

**O GitHub já roda as checagens baratas a cada push e pull request** (`.github/workflows/checagens.yml`,
decisão do dono de 01/12/2026): `npm run typecheck`, `npx eslint .`, `npm run test:unit`,
`npm run checar`, `npm run build` e a `sem-login`, com variáveis falsas e sem tocar banco, Evolution,
n8n nem modelo pago. Rodar à mão antes do commit continua valendo (pega o erro antes do push); o que
SÓ roda à mão é `test:orcamento` e as suítes com login, descritas abaixo. Não commite com o workflow
vermelho no branch.

Rode nesta ordem e **pare no primeiro que falhar**. Não commite com qualquer um vermelho.

```bash
npm run typecheck
```
```bash
npx eslint .
```
```bash
npm run test:unit
```
```bash
npm run build
```
```bash
npm run test:orcamento
```

`test:unit` é o Vitest (regra pura, auxiliares de cache, esquemas). `test:orcamento` é o orçamento
de desempenho no build de produção (B1 moldura no clique, B2 volta sem espera nas áreas migradas,
B8 JS por rota; docs/plano-dados-e-estado.md, seção 3): roda DEPOIS do build, sobe o próprio
`next start` na 3005 e usa a sessão do dono. Uma rota que passar do teto ou corrige, ou registra a
exceção do dono num ADR.

## As suítes e2e

**Por entrega, só o que a entrega mexeu** (decisão do dono, 01/12/2026,
docs/adr/2026-12-01-tests-per-delivery-touched-area.md): a sem-login inteira (dados falsos, sem banco)
e, com login, SÓ os arquivos da área mexida. A suíte com login inteira não é rotina: ela lê e grava no
banco de produção (em 13/11 levou o Supabase a p90 de 9,8 s) e, quando precisar, roda fora do horário
de atendimento. O teste que fecha uma entrega de campanha ou de agente é o do dono, de verdade:
criar a campanha, mandar ao WhatsApp, ver as respostas.

```bash
npm run test:e2e -- --project=sem-login
```
```bash
npx playwright test --project=logado <arquivos da área mexida>
```
Um teste serial (`logado-serial`) da área roda sozinho com `--no-deps` e a sessão de `e2e/.auth/dono.json`.

Se um dev server já estiver no ar na 3000, `E2E_PORT=3000 npx playwright test --project=logado`
reusa ele em vez de subir outro.

**`npm run test:e2e:ia` NÃO entra aqui.** São 12 chamadas pagas ao cérebro real por execução.
Rode em TRÊS casos, e avise o custo antes:

1. O **texto da base** mudou: `buildBaseTail` ou `buildPersona` em `lib/agent-prompt.ts`. É o caso
   principal, porque esse texto vale para todos os tenants e, desde 17/09/2026, chega a todos na
   mensagem seguinte (a persona é montada na leitura).
2. A **regra do guardrail** mudou (`lib/guardrail.ts`).
3. O **modelo** mudou (`OPENAI_AGENT_MODEL`) ou a montagem do prompt em `lib/agent.ts`.

Mais uma vez, fora de mudança de código: **antes de um release e a cada troca de modelo**, como linha de base.

⚠️ **Mexer em `lib/agent-turn.ts` NÃO é motivo por si só**, e a versão anterior desta skill dizia
que era. A bateria manda a configuração FIXA no corpo da requisição, então ela nunca passa pelo
código que monta a persona a partir do tenant: rodar por causa disso paga 12 chamadas para provar
outra coisa.

## Antes do commit

- `git status` limpo de untracked: temporário e relatório de debug vão para o scratchpad da sessão,
  nunca na raiz do repo.
- Escrita de teste **só no tenant OBS** (decisão de 17/09/2026). O tenant com 7 contatos atende
  gente de verdade e nunca recebe escrita de teste. Credenciais em `.env.e2e.local`: `E2E_EMAIL`,
  `E2E_PASSWORD`, `E2E_ATTENDANT_EMAIL`, `E2E_ATTENDANT_PASSWORD`.
- Mensagem no padrão do repositório (`git log -8` mostra o tom: o porquê, o que mudou, como foi
  provado). **Nunca travessão** (`—` ou `–`) na mensagem.
- Se a entrega fechou um item do "Plano da demo", marque na tabela de `docs/proximos-passos.md` e
  atualize as seções 3 e 4 de `docs/handoff.md`.

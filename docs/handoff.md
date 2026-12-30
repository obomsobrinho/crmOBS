# Handoff: por onde começar

Escrito em **07/09/2026**, quando o dono trocou de plano do Claude e perdeu o histórico das
conversas. Serve para um agente (ou uma pessoa) que chega sem nenhum contexto.

Este arquivo é **mapa e estado**, não conteúdo. Ele não repete o que já está escrito em outro lugar;
diz onde está cada coisa e o que estava acontecendo no dia em que foi escrito.

---

## 1. O que ler, nesta ordem

| Quando | Leia |
|---|---|
| **Sempre, antes de tocar em código** | `CLAUDE.md` na raiz. Carrega sozinho no Claude Code. É o guia do projeto: schema, isolamento por tenant, convenções, armadilhas, e o porquê de cada decisão de arquitetura. |
| Antes de decidir **o que construir** | `docs/proximos-passos.md`. **Fonte de verdade de roadmap.** |
| Antes de mexer em **leitura de dado, estado, cache, URL, realtime na tela ou desempenho** | `docs/plano-dados-e-estado.md`. **Roteiro único de dados, estado e desempenho** (decisões fechadas pelo dono em 11/11/2026; revisão externa feita em 11/11/2026; passo 0 entregue em 13/11/2026, próximo é o passo 1). O orçamento de desempenho (seção 3) é critério de aceite de toda entrega. |
| Planos executados e relatórios avulsos | `docs/arquivo/` (o `README.md` de lá diz o que foi arquivado e por quê). |
| Perguntas de **mercado, concorrente, preço, risco de banimento** | `docs/estrategia-2026-07.md`. É base de pesquisa; as conclusões prescritivas antigas estão superadas, e o banner no topo diz o que vale. |
| Antes de mexer em **cor, tipografia, espaçamento, componente base** | `docs/design-system/` (8 arquivos). O código tem os valores; esses arquivos têm o porquê. |
| Para **ler o uso de cada empresa e o que os usuários escreveram** | `docs/instrumentacao-uso.md`. Cinco consultas SQL. Não existe tela, e isso é decisão. |
| Para **escrever no Next 16** | `node_modules/next/dist/docs/`. Esta versão tem mudanças que quebram o que você aprendeu; `AGENTS.md` avisa. |

A antiga `Desktop/DesingSystem/` (obsoleta) foi para a Lixeira em 26/09/2026. O design system vale pelo `docs/design-system/`.

## 2. O que é o produto, em cinco linhas

CRM de WhatsApp com um agente de IA que atende, qualifica e passa para o humano quando precisa,
para pequenos negócios locais. **Horizontal de propósito**: advogado, pediatra, barbeiro,
engenheiro, clínica, comércio. Multi-tenant sobre Supabase com RLS. A Evolution API conecta o
WhatsApp por QR, o n8n é só o cano, e o cérebro é o núcleo (`features/nucleo`) neste repositório.

É um produto **pago**: toda empresa nova tem **teste de 7 dias** e depois escolhe um plano
(Essencial, Profissional ou Avançado; preços e limites em `PLANS`, `lib/billing.ts`). **Vitalício**
(acesso total, nunca cobrado) vale para as contas internas do dono e casos especiais. A cobrança passa
pelo **Asaas** (`lib/asaas.ts`; qualquer `ASAAS_ENV` diferente de `producao` é sandbox), e teste
vencido bloqueia a conta (modo somente leitura), salvo Vitalício. Desde 15/10/2026 não existe chave
global de acesso livre.

## 3. Estado em 27/09/2026

### 30/12/2026: contact card in tabs, who owes in Contatos, Serviços beside its list

- Prototype "Direção A" approved and built (`docs/plano-financeiro-tabelas.md`, section 15). Out for now: the WhatsApp preview of a service.
- A rejected visual of another session is kept on the local branch `claude/financeiro-visual-reprovado`.

### 30/12/2026: tables, Serviços page and numbered pages (branch `claude/financeiro`)

- Spec `docs/plano-financeiro-tabelas.md` (wins over the earlier Financeiro specs): Financeiro as a table, `/servicos`, a charge holds its appointments, "Financeiro" block on the contact card, Contatos and Clientes with numbered pages. ADRs `2026-12-30-*`.
- **Nothing pushed, deployed or applied.** All steps done and independently reviewed (READY), plus the visual of six other lists. Next: the owner looks at the previews; the final message is in section 13 of the spec.
- Publishing takes the migrations BEFORE the code, `20261230120000_listas_em_paginas.sql` included (`docs/plano-financeiro.md`, section 12), and carries the new visual of the whole app, which is the owner's decision.

### 27/12/2026 a 29/12/2026: Financeiro numa branch, nada no ar

- **Sexta rodada construída em 29/12/2026** (`docs/plano-financeiro-servico-unico.md`, decisões da construção no topo): serviço único da agenda à cobrança (`agenda_servicos` com `preco` e `na_agenda`), Previsto e A confirmar, Já incluso, formas de pagamento configuráveis, Configurações do Financeiro, valor nas configurações da agenda e "Linha do tempo" na ficha do contato. Só commits locais na branch.
- **Próximo passo: o dono experimentar os previews** `/design/financeiro`, `/design/agenda` e `/design/contatos`.
- **Armadilhas:** as migrations vão ANTES do código (sem `na_agenda` o agente no ar perde a agenda); antes de aplicar, listar os serviços ativos com nome repetido (`docs/plano-financeiro.md`, seção 12); as migrations alteram `agenda_servicos` e `agendamentos`, que estão em produção (trava por um instante); nunca pôr `preco` em `lerAgendaDoTenant`; a linha do tempo da ficha depende do banco do Financeiro.
- **Não provado:** login real, envio de comprovante e as migrations sobre o schema de produção.
- Branch `claude/financeiro`: banco (migrations `20261227120000` a `20261227120600`, **não aplicadas**), rotas e telas. Sem merge e sem deploy. Spec e pontos provisórios: `docs/plano-financeiro.md`. As telas só foram provadas com dados em memória.
- 28/12/2026, segunda rodada (seção 0 da spec, decidida pelo dono): serviços com itens, desconto no total, cobranças simples "1 de 4", "Registrar pagamento", cartão em vezes num pagamento só, ficha do cliente, máscara de dinheiro; mensalidade e preço nos serviços da agenda saíram.

### 23/12/2026: O VISUAL NOVO EM TODAS AS TELAS (duas subidas)

- **Primeira subida** (no ar às 22h05, `0f79bf4`): menu, entrada, Conversas, botão das grandes decisões e painel. Os números do painel foram comparados com os do ar antes da troca.
- **Segunda subida**: as outras telas de cliente, Campanhas e a central. Nenhum número, texto ou disposição mudou. ADR `2026-12-23-visual-standard-closed-by-lint`.
- **Provado na conta da OBS** com o contato DDD 00: nota, assumir e devolver a conversa; marcar, mover e cancelar um horário; arrastar um cartão do Pipeline; criar e apagar um rascunho de campanha. **Não provado:** salvar a tela Agente. O prompt da OBS tem seções fixas escritas à mão e a tela avisa que salvar as remove, então salvar mudaria o prompt.
- O padrão agora é travado por lint (`atenda/aparencia`, erro): caixa alta, tamanho, canto e cor soltos não passam no CI.
- Limites conhecidos, sem conserto de propósito: "Ninguém atendendo" sem número em lista longa; toda mensagem do time aparece como "Você"; "Trocar de plano" com fatura aberta não usa o botão premium.
- O peso de Campanhas (teto 490 kB) e do Agente (360 kB) está quase no limite: antes de somar biblioteca ali, leia `2026-12-23-browser-bundle-diet-for-the-js-ceiling`.

### 23/12/2026: UM MOTOR SÓ, MODELO `gpt-6-luna`

- Toda empresa atende pelo núcleo (OBS, Giovanna e as novas); o motor antigo e a rota `/api/agent` saíram do código. A tela de teste usa o mesmo motor, sem gravar nada. ADR `2026-12-23-one-engine-for-everyone`.
- O texto de privacidade sobre a memória do atendimento está publicado (`TERMOS_VERSAO` 2026-12-23).
- **Provado em produção na noite de 23/12/2026** (n8n real, OBS, telefones DDD 00, depois da recarga da OpenAI): a bateria `test:e2e:n8n` (3 passaram na primeira rodada; os 7 que caíram eram defeito do teste e passaram depois de corrigidos), uma conversa de 20 mensagens, duas de marcar, trocar e cancelar, e o vídeo pedido de novo (saiu todas as vezes). Corrigido no caminho: resposta cortada com pedido aberto, resposta vazia do modelo, "sim" da troca perguntado de novo e "que dia ficou?" dizendo que a troca não foi feita. **Falta provar:** a chegada num celular de verdade (DDD 00 nunca chega ao WhatsApp) e o `npm run test:e2e:ia`.
- Corrigida no mesmo dia: a exportação LGPD da central quebrava no meio desde 14/12/2026 (addendum em `2026-10-15-two-step-company-deletion`).
- No n8n sobraram sem uso o ramo "Atendente" e o fluxo "CRM Envio IA"; na Vercel, a variável `N8N_IA_SEND_WEBHOOK_URL`.
- Do dono: fornecedor de IA reserva (OpenRouter), tetos de gasto. A Giovanna precisa reconectar o WhatsApp dela.

### 23/12/2026: O QUE FALTAVA DO NÚCLEO (`docs/plano-nucleo-restante.md`)

- Em produção: horário conferido é obrigatório para ativar pela primeira vez; chaves do n8n por empresa; quando a OpenAI cai, uma nova tentativa na hora e depois a fila insiste por 30 minutos (antes desistia em menos de 3); três alertas ao dono (fila parada, falhas, envios sem resposta).
- Base de conhecimento: documento novo é dividido por assunto e trocado de uma vez só. A leitura nova existe e está **desligada em todas as empresas** (`clients.nucleo_conhecimento_novo`): na busca ela acerta mais, mas falta a regressão paga para saber o que a IA responde com ela.

### 23/12/2026: A OBS RESPONDE PELO NÚCLEO (`nucleo_modo = real`)

- Ligado às 00h48 só na OBS, com o sim do dono. Voltar: `update clients set nucleo_modo = 'observa'` na linha da OBS; vale na mensagem seguinte, sem deploy.
- Provado pelo n8n de produção com telefones DDD 00: lead de campanha, robô, SAIR, áudio. Falta ver num telefone de verdade e o aviso "Lead da campanha respondeu". ADR `2026-12-23-obs-on-the-core-in-real-mode`.
- Prompt da OBS (publicação 123): perguntou valor sem dizer de quê, a IA pergunta se é o Atenda ou um projeto sob medida; nunca diz preço.
- Limpeza pedida pelo dono: registros de teste apagados e 11 empresas paradas apagadas de vez pela rotina da central (sem contato, mensagem nem assinatura; registro em `admin_acoes`). Ficam só OBS e Giovanna Karolynna. O WhatsApp da Giovanna está desconectado (última mensagem em 12/12/2026).

### 22/12/2026: TESTE DE ATENDIMENTO CORRIGIDO E REPETIDO (em produção desde 22/12/2026, `526a62e`)

- O teste lê uma planilha só (`dados-reais/teste-atendimento.xlsx`, fora do git) e roda clínica e escritório no núcleo: `node scripts/teste-atendimento.mjs --seco` é de graça; a rodada paga de 22/12/2026 (US$ 1,69) aprovou 39 das 83 situações; depois das correções, 77 de 83 (693 de 700 conversas), nas mesmas frases usadas para corrigir. Com 249 frases novas, que não serviram para corrigir nada: 232 certas (93%), 66 de 83 situações; os 17 erros foram corrigidos e repetidos (17 de 17). Regressão completa: 13 dos 17 casos perfeitos de primeira, 3 corrigidos e repetidos (5 de 5), C25 em 3 de 5 só por redação. A migração `20261223021755` (pedido aberto pela IA vira do cliente) já está em produção. O prompt da OBS ficou sem falas de preço (22/12, 23h58) e a regressão inteira rodou com ele: 15 de 17 casos perfeitos, C03 corrigido depois, C25 só por redação. Nada disso atende cliente: o núcleo só observa.
- Cinco mudanças no núcleo (preço cadastrado, pessoa em risco, cancelar em cima da hora, aviso de cancelamento, modelo de advocacia) e dois agendamentos errados corrigidos. ADRs de 22/12/2026; pendências no fim de `docs/nucleo-progresso.md`.

### 21/12/2026: THE TWO 04/12 BRANCHES MERGED AND SENT TO MAIN ON 22/12/2026

- `claude/seguranca-lgpd-4e41b1` (`docs/relatorio-seguranca-lgpd-2026-12-04.md`) and `claude/busy-mcnulty-59489a` (entry below) merged over main. No migration and no new environment variable.
- `TERMOS_VERSAO` is `2026-12-22`, the planned publication day: change it if the deploy happens on another day.
- Still the owner's after publishing: paste the two e-mail templates in the Supabase dashboard (`docs/emails-supabase.md`).

### 11/12/2026: SPEC DO NÚCLEO DO AGENTE (RASCUNHO) E CASO DAS 13H CORRIGIDO, NADA NO AR

- Núcleo novo do agente: fluxograma aprovado (artefato privado "Fluxo do atendimento") e spec em rascunho, `docs/plano-core-agente.md` (fora do git até o dono aprovar), revisada com a segunda avaliação. Esperando o dono responder a seção 20. Nenhum código do núcleo.
- Caso das 13h (H1 da spec): na retomada, o horário que o time autorizou dentro da antecedência mínima era trocado por "vou confirmar com a equipe" e nada era marcado. Agora marca (`liberadoPeloTime`, ADR `2026-12-11-retomada-books-under-minimum-notice`). Prova: o modelo de verdade em dryRun na OBS, mesma retomada, sem a correção `escalar`, com ela `marcar`. Subiu em 11/12/2026. Falta: a bateria `test:e2e:n8n` (paga, só quando o dono pedir) e o teste real do dono no WhatsApp.
- Próximos ajustes do motor atual anotados na spec (seção 19): H2 travas do n8n por empresa, H3 texto do Tony, H4 conferir promessa sem pedido.

### 07/12/2026: CONTAGEM DE VISITAS SEM COOKIE (VERCEL WEB ANALYTICS), BRANCH `claude/contagem-sem-cookie`, NADA NO AR

- Risco: com anúncio pago não víamos quantos chegam ao cadastro, porque GA4 e Pixel só rodam depois do aceite. Decisão: addendum em `docs/adr/2026-12-07-funnel-measurement-consent-and-first-touch-origin.md`.
- O que mudou: `components/ContagemSemCookie.tsx` (`<Analytics beforeSend={contagemSemCookie} />`, no layout raiz), regra pura `contagemSemCookie` em `lib/medicao.ts` (só caminho, só as telas de `telaComMedicao`, o resto `null`), um parágrafo na seção 5 da política (`TERMOS_VERSAO` igual).
- **Antes de publicar**: ligar o Web Analytics no projeto da Vercel (aba Analytics), senão o script dá 404 (sem efeito no app). A seção 4 da política (linha dos serviços de medição "só recebem dados se você aceitar") ainda não menciona o contador: decisão do dono.
- Não provado: o envio real pelo script da Vercel (só existe no deploy); a regra tem teste unitário.

### 07/12/2026: MEDIÇÃO DO FUNIL NO APP (GA4, PIXEL, ORIGEM DO CADASTRO), BRANCH `claude/medicao-funil-app`, NADA NO AR

- Spec: vault `assets/atenda/medicao-funil-2026-12-07/spec.md` (parte do app). Decisão em `docs/adr/2026-12-07-funnel-measurement-consent-and-first-touch-origin.md`, regra em `onboarding.md`.
- O que mudou: aviso de cookies e carregamento de GA4 e Pixel depois do aceite (cookie `obs-consent` compartilhado com o site), só nas telas de `telaComMedicao`; eventos `sign_up`/`CompleteRegistration`, `montagem_passo`, `whatsapp_conectado`/`WhatsAppConectado`; origem do primeiro toque gravada uma vez na empresa no cadastro (colunas novas em `clients`) e mostrada só leitura na "Visão geral" da central; seção 5 da política reescrita por categoria, linha da origem na seção 2, parágrafo na seção 4, `TERMOS_VERSAO` = `2026-12-07`.
- **Antes de publicar**: aplicar a migração `20261208002928_clients_origem_do_cadastro.sql` (a central e a exportação LGPD leem as colunas), pôr as duas variáveis `NEXT_PUBLIC_*` na Vercel, conferir a data de `TERMOS_VERSAO` (deve ser o dia em que os textos vão ao ar), regenerar `lib/database.types.ts` pelo MCP (as colunas foram escritas à mão, na ordem do gerador). Marcar as chaves no GA4 e desligar o "advanced matching" automático no Events Manager são passos do dono.
- Não provado: gravação no banco (não existe projeto de teste e a migração não foi aplicada em produção), `montagem_passo` e `whatsapp_conectado` no navegador (exigem uma conta nova com sessão); a regra e a fila têm teste unitário.

### 07/12/2026: NÚMERO DE AVISOS COM MÁSCARA, VALIDAÇÃO E JID CONFIRMADO PELA EVOLUTION

- Causa do turno 6238 (Giovanna): destino salvo com 13 dígitos, conta com 12. Agora o campo (`AvisosCampo`) e a rota `PUT notify-target` só aceitam celular completo com DDD real (`lib/telefone-br.ts`), a rota pergunta à Evolution qual JID existe (com ou sem o 9) e grava o devolvido; sem WhatsApp no número, 422; sem resposta da Evolution, não grava (503/409). Mesma máscara e regra no telefone de contato novo da Agenda. ADR `2026-12-07-notices-number-mask-validation-and-resolved-jid`.
- Campos de telefone SEM máscara/validação completa que ficaram como estão (decisão do dono): pareamento por código em `ConnectWhatsApp` (desligado, máscara própria), campos de texto livre de Perfil/Empresa (não auditados um a um).

### 06/12/2026: AVISO DE PEDIDO DE AJUDA COM TENTATIVAS, PENDENTE E ATUALIZAÇÃO; CONTATOS NA CENTRAL

- Incidente de 05/12 (Giovanna Karolynna, pedido 917): a Evolution recusou o aviso e a atualização do pedido não avisava. Agora: 3 tentativas (3 s e 6 s), motivo gravado em `agent_turns.falhas` sem telefone, `handoffs.avisado_em` (pendente até sair), aviso de atualização no máximo a cada 30 min por pedido. ADR `2026-12-06-help-request-notice-retry-pending-and-update`.
- Migração `20261207012651`, APLICADA em produção em 06/12/2026 às ~22h26 (SP) antes do deploy (coluna aditiva, backfill, função `admin_cliente_contatos`). O backfill deixa pendentes os pedidos ABERTOS cujo turno de abertura falhou o aviso: 917, 918 e 919, todos da Giovanna (918 e 919 de 06/12: a Evolution dela recusa de novo, olhar o motivo gravado nas falhas novas).
- Central, Visão geral: "Contatos (conversas com mensagem)" e "Contatos ativos (mensagem em 30 dias)", sem o DDD 00 e sem o número de avisos.
### 04/12/2026: AJUSTES DO DONO NO CADASTRO, SENHA, E-MAIL, CARÊNCIA E TESTES DE HORÁRIO, BRANCH `claude/busy-mcnulty-59489a`, NADA NO AR

- **Entrada com a cara do login**: `/login`, `/cadastro` e `/definir-senha` (componente `DefinirSenha`, prévia em `/design/definir-senha`) usam `TelaDeEntrada` (coluna `max-w-sm` mais painel de marca) e `CampoSenha` (olho para ver a senha). O aceite dos Termos no cadastro não mudou. `/recuperar-senha` ficou como estava (pergunta aberta ao dono).
- **Largura do fluxo**: token `--container-fluxo` (768px, `max-w-fluxo`) na montagem inteira, conteúdo e rodapé. Regra em `ui.md`, ADR `2026-12-04-entry-screens-login-layout-and-flow-width.md`.
- **E-mails com a marca**: `supabase/templates/convite.html` (Invite user: cadastro e convite de equipe) e `redefinir-senha.html`. **O dono cola no painel do Supabase**; onde e como em `docs/emails-supabase.md`. Nada foi mudado no Supabase daqui.
- **Carência de 7 dias** (`PAST_DUE_GRACE_DAYS`, era 5) e **faixa 3 dias antes do vencimento** (`avisoDoVencimento`, só para o dono de conta `ativo`, lida de `billing_events` por `lib/vencimento-servidor.ts`, sem chamar o Asaas; prévia em `/design/vencimento`). ADR `2026-12-04-grace-7-days-and-pre-due-warning.md`. Os Termos dizem 7 dias (a Privacidade não fala de carência); teste em `features/legal/documento.test.ts` amarra o texto à constante.
- **No merge que publica:** pôr em `TERMOS_VERSAO` (`features/legal/versao.ts`) o dia do deploy (posto `2026-12-22` no merge de 21/12).
- **Testes pagos de horário** proíbem a LEITURA errada, não a palavra: `e2e/leitura-de-horario.ts` (provado sem custo em `leitura-de-horario.design.spec.ts`), usado em `horarios.ia.spec.ts` e `agenda.ia.spec.ts`. Não rodados (pagos): `npx playwright test --project=ia e2e/horarios.ia.spec.ts e2e/agenda.ia.spec.ts`, ou `npm run test:e2e:ia` inteiro antes do deploy.

### 03/12/2026 (noite): COBRANÇA E TERMOS EM PRODUÇÃO, `ASAAS_ENV=producao`

- Merges na main: `be1d652` (`claude/cobranca-correcoes`) e `340c3b6` (`claude/termos-privacidade`, conflito só no índice de ADRs, linhas das duas mantidas). `TERMOS_VERSAO` = 2026-12-03, o dia do deploy. md5 novo do Tony no ADR `2026-12-02-persona-limit-17000.md`.
- Antes do push: typecheck, lint (0 erros), 158 unitários, checagens e build verdes; `test:e2e:n8n` 13 de 13; `test:e2e:ia` 37 de 38. A falha é `horarios.ia.spec.ts:111` ("depois às seis" à noite): a IA recusou 18h por estar fora do horário de atendimento da OBS e ofereceu "amanhã de manhã ou à tarde"; o teste proíbe "manhã". Comportamento de horário, sem relação com a linha de identidade que mudou; não corrigido.
- Vercel `crm-obs`: `ASAAS_ENV` = `producao`, só em Production (saiu do Preview, que não tem chave do Asaas). Cobrança real ligada com este deploy, por liberação do dono ("mete marcha", 03/12/2026).
- Conferir no 1º cadastro real o `raw_app_meta_data` (aceite com IP) e acompanhar a 1ª cobrança real em `billing_events`.

### 03/12/2026: TERMOS DE USO E POLÍTICA DE PRIVACIDADE NO BRANCH `claude/termos-privacidade`, NADA NO AR

- Páginas públicas `/termos` e `/privacidade`, aceite obrigatório no cadastro (`termos_versao`, `termos_aceitos_em`, `termos_ip` no `app_metadata`, gravado só pelo servidor em `/api/signup` com `registroDoAceite`; falhou, o usuário é apagado como na falha do tenant; decisão do dono, 03/12/2026), links no rodapé das telas de entrada. Valores dos campos "a confirmar" aprovados pelo dono em 03/12/2026.
- **No merge que publica:** pôr em `TERMOS_VERSAO` (`features/legal/versao.ts`) o dia do deploy. É ao mesmo tempo a versão aceita e a "Última atualização" das duas páginas (`comDataDaVersao`).
- Nada "a confirmar" nas páginas. A transferência para o fornecedor de IA (EUA, o único fora do Brasil; a VPS da Hostinger é no Brasil) se apoia no contrato de tratamento de dados que a OpenAI publica (incorporado ao contrato de serviço dela) e no art. 33, IX.
- Sem reaceite, por decisão do dono (03/12/2026, "direto, como o mercado"): a cláusula 13 dos Termos cobre contas antigas (mudança publicada na página com a nova data, as relevantes avisadas, uso continuado é aceite). Atendente convidado: nada.
- Prompt base mudou ("desta empresa" no lugar de "da empresa (pelo nome)"; IDENTIDADE sem "pessoa real do time"). `conferir-tony` ok (16.940 de 17.000). **Antes do deploy:** `npm run test:e2e:ia` (pago; cobre `e2e/armadilhas.ia.spec.ts`, `e2e/agenda.ia.spec.ts`, `e2e/horarios.ia.spec.ts`) e, para o atendimento, `npm run test:e2e:n8n`.
- O texto de cancelamento (acesso até o fim do período pago, depois modo leitura) depende do branch `claude/cobranca-correcoes`: os dois entram juntos, ou a cobrança antes. Merge com ela: um conflito trivial em `docs/adr/README.md` (manter as linhas das duas).

### 02/12/2026 (tarde, com o dono): PACOTE FINAL NO AR (`92a0b18`), SEM INTERESSE PUBLICADO, BATERIA N8N VERDE
- Teste local do dono no editor de Campanhas: o rascunho dava 500 (`prospeccao_partes_forma`: arquivo "o mesmo para todos" gravado sem caminho). Corrigido na tela (`deOndeVem`) e no servidor (`paraBanco`); ADR `2026-12-02-campaign-file-part-never-saved-without-file`. Três rodadas de ajuste aprovadas por ele na tela: variantes em abas sobre a sequência, cards compactos, "+" redondo à direita, menu "Inserir campo", arrastar com linha de destino, nome do arquivo com o nome original como dica, prévia num celular (`CelularDaPrevia.tsx`), todos os passos com a mesma largura, Campanha e Contatos sem sanfona, Confirmar como resumo com o celular ao lado.
- `fechar-entrega` verde (sem login 1.144 com as 3 falhas de relógio da central de sempre), merge `92a0b18` no main, deploy na Vercel conferido (chunk novo, `/login` 200). Nenhuma migração.
- SEM INTERESSE publicado pelo `/agente` às 15h17 (Tony) e 15h18 (Natasha Chales), com as trocas listadas abaixo. Bancada antes de salvar, nos dois: "Não tenho interesse" e "vou pensar, mais pra frente" saem em 2 mensagens com o Instagram numa linha só, guardrail passa; pergunta de preço segue normal, sem o bloco. Tony 16.819 de 17.000. `conferir-tony` ok; md5 novo de referência sem agenda `8c69c43ee491c8c1e568865d8b4382cc`, com agenda `390bc2ef6d06814732ab059649a2a2f2` (o script compara caminhos e não fixa hash; o registro fica no ADR `2026-12-02-persona-limit-17000`).
- `npm run test:e2e:n8n` às 15h18: 13 de 13 (o login do atendente é pulado nesse projeto), incluindo os dois cenários de campanha do P6 (robô recebe um pedido de pessoa e depois silêncio; pessoa é atendida com a campanha em mente). Execuções 9484 a 9503 do "OBS Atendimento" conferidas uma a uma: nenhum nó da Evolution rodou; "CRM Envio IA" e "Envio Manual" sem execução.
- Achado para o dono decidir: o formulário avançado do Tony avisa que PRECEDÊNCIA, QUANDO CHAMAR UM HUMANO, CONDUÇÃO DA CONVERSA, ANTI-MANIPULAÇÃO e OUTPUT "não serão salvos". São os títulos do rabo fixo; nada se perdeu (o save recola o mesmo rabo), mas o aviso assusta. O da Natasha não mostra.
- Falta: o teste real do dono (campanha para o próprio número). Opcional: `E2E_DATABASE_URL` para o reindex automático.

### 02/12/2026 (madrugada, sem o dono): PACOTE FINAL DO ATENDA NO BRANCH `claude/midias-por-agente`, NADA NO AR
Execução de `docs/plano-pacote-final-atenda.md` (spec commitada em `c47f684`). Tudo em commits no branch, um por bloco; sem merge, deploy, push, migração ou mudança no n8n. Escritas em produção da noite: só o P9 (uma linha) e o reindex do P17, ambos fora do horário de atendimento.

**Feito (commit, o que mudou, como foi provado):**
- `88b672c` Bloco 1, bugs de Campanhas. P4: a prévia leva `contatados=1` e o esquema da rota passa a `incluirJaContatados` (teste unitário que manda a URL do navegador pelo esquema da rota). P1: `usePaginaDaFonte` põe a tabela na chave do cache (teste de tela Campanhas, Leads e volta, nos dois sentidos; falha sem a correção). P2: "Tentar de novo" tira do cache as leituras da tela que quebrou antes de tentar (sem teste automático e NÃO conferido à mão: forçar a quebra pede mexer no código). P3: importar planilha no assistente relê a contagem de Buscas (teste sai por "Fazer uma nova busca", o caminho que não relia nada; falha sem a correção).
- `193ca98` Bloco 2. P5: "Número que envia" mostra o telefone (`ownerNumber` com teto de 3 s, em paralelo com o estado) ou "Número indisponível"; nunca o nome da instância (teste de tela com um número e um sem). P10: menu com títulos Atendimento, Relacionamento, Configuração e Gestão da OBS (nomes em `BRAND.gruposDoMenu`); o "Em breve" (Follow-up) ficou em Relacionamento (a spec não dizia onde; trocar é mover uma linha); recolhido só a linha; celular igual. P14: frase "Use {empresa} ou um campo da lista em algum texto". P8: `/design/campanhas` aceita `&agora=` e o teste da fila fixa 10h (passou às 01h45). P9 (dado, sem commit): o lead "Sanglard Hermisdorff Advocacia" (`bb419706-...`) da campanha `49511cfa-...` passou de `respondeu` para `robo`, conferido antes: era a única linha; a "Dra Tatiana Sanglard" não foi tocada.
- `66deffc` Bloco 3, atendimento (P6). Com a sequência ainda saindo (`enviando`), o turno lê o histórico uma vez e roda `decisaoDoTurno` ANTES da espera: robô = silêncio na hora (`robo = silencio`, `silenced = resposta_automatica`, sem espera, sem modelo, com o agente da campanha, depois das chaves de assinatura e de agente). Pessoa espera, agora 25 s (eram 40). Provado em `e2e/falhas-do-turno.design.spec.ts` com dois cenários novos (robô: 0 chamadas ao modelo, poucos ms; pessoa: espera a sequência acabar e é atendida). Regra em `agent-ai.md` e seção nova no ADR `2026-12-01-bot-in-campaign-ask-for-a-person-once`. **`npm run test:e2e:n8n` NÃO rodou** (é pago e a regra pede antes de você testar atendimento).
- `7280211` Bloco 4, reindex automático (P17). Projeto `reindex` do Playwright é o `teardown` do `setup`: depois das suítes que gravam em produção, mede índice contra tabela em `chat_messages` e `conversations` e, acima de 5 vezes e fora das 8h às 18h, roda `REINDEX TABLE CONCURRENTLY` nas duas (números no console e em `test-results/reindex.json`). Conexão direta por `E2E_DATABASE_URL` em `.env.e2e.local`, que NÃO existe ainda: sem ela o teardown avisa e pula (rodado assim, passou). `pg` e `@types/pg` entraram como dependência de desenvolvimento. Primeiro reindex feito à mão pelo MCP do Supabase (que roda fora de transação), às ~01h55: `chat_messages` 3,75 para 1,20 vezes, `conversations` 9,08 para 1,58. Regra em `data.md`, emenda no ADR `2026-11-16-production-database-is-not-a-test-bench`.
- `8369018` Bloco 5, padrões da campanha (P13, escopo reduzido, sem migração). Campanha nova nasce com UMA variante no formato do chalé: as 5 partes de "Teste chalé Raízes (Franck)" copiadas do banco (`SEQUENCIA_SUGERIDA`, `features/campanhas/regras.ts`); as três do Tony ficaram só nos dados de mentira. "Nova campanha com quem não respondeu" copia todas as partes e o agente. Confirmar: início e fim pela regra do cron (`datasDaCampanha`: depois das 18h, no próximo dia de envio às 8h; o fim conta só dias de envio) e "Variante A: ..." para cada variante. Testes de tela (sequência padrão, segunda chance, Confirmar às 20h de sexta com relógio fixo) e da regra.
- `d0f96b9` Bloco 6, editor (P15 e P16). Um botão "Adicionar mensagem" com menu (Texto, Áudio (voz), Imagem, Vídeo, Documento), some em 6 partes. "Inserir:" com um botão por campo (`{empresa}`, `{saudacao}` e as colunas da lista) embaixo de cada texto e do nome do arquivo no WhatsApp; o clique põe o campo no cursor. Arquivo: um seletor "Um por lead (coluna da lista)" (escolhe a coluna, grava `link = '{coluna}'`, mostra "N de M leads com arquivo") ou "O mesmo para todos (enviar arquivo)". O campo de link livre saiu; link fixo antigo abre como "o mesmo para todos", só leitura. A prévia devolve `preenchidos` por campo usado e `daLista` (contagens HEAD na lista escolhida). Conferido na tela (captura do passo 3). **Ficou para depois, como a spec previa:** o destaque dos campos dentro do texto (camada espelho).
- `17b00b4` Bloco 7, P11 só a parte de código: `LIMITS.persona` 17.000 e aviso 14.450, linha em `agent-ai.md`, ADR `2026-12-02-persona-limit-17000`. Os prompts NÃO foram publicados (ver "De manhã").

**Testes da noite:** tipos ok; lint sem erro (os 7 avisos de `eslint .` são de arquivos antigos, os arquivos mexidos estão limpos); 59 unitários; build ok; orçamento 30 de 30; sem login 1.144 de 1.147, as 3 falhas são da central (`central-clientes-ajustes` "os chips mandam nos picos" e `central-clientes` "os gráficos desenham" light e dark), repetem sozinhas, usam o relógio de verdade (às 02h do dia 2 o "Dia" quase não tem dado) e a central não foi mexida: mesma família das que ganharam `&agora=` em 01/12, não corrigi (fora da spec). Com login só a área: `campanhas-origem.auth` 4 de 4, e o teardown `reindex` rodou depois dele e pulou por falta da URL. Não rodou: `test:e2e:n8n`, `test:e2e:ia` (o limite não é texto da base), o resto da suíte com login.

**De manhã, com você:**
1. Revisar o branch (8 commits desde `564b8c6`) e, se aprovar, merge e deploy. Nenhuma migração.
2. Depois do deploy, publicar o bloco SEM INTERESSE no Tony e na Natasha Chales pelo `/agente` (Salvar é publicar) e atualizar o md5 em `scripts/conferir-tony.mjs`. Texto e trocas abaixo. Antes de publicar, a bancada (dryRun) com "não tenho interesse" e "vou pensar, mais pra frente" nos dois agentes (o link vai na 2ª mensagem, numa linha só dele, e o guardrail não barra) e uma pergunta normal (sem o bloco).
3. `npm run test:e2e:n8n` (pago) antes do seu teste real de atendimento, por causa do P6.
4. O seu teste real: campanha nova (vem com a sequência do chalé), uma lista com coluna `pdf`, mandar ao seu número.
5. Se quiser o reindex automático de verdade: pôr `E2E_DATABASE_URL` em `.env.e2e.local` (conexão de SESSÃO do Supabase, porta 5432, nunca a 6543). Sem ela o teardown só avisa.

**Bloco SEM INTERESSE (igual nos dois agentes; o seu texto, em 2 mensagens, o link numa linha só dele, sem SAIR):**

```
### SEM INTERESSE
- Se a pessoa disser que não tem interesse ou que vai pensar mais pra frente, não insista nem pergunte o motivo. Agradeça com cordialidade, diga que a OBS também desenvolve sites, sistemas e soluções de automação, incluindo atendimento inteligente pelo WhatsApp, deixe o Instagram da OBS e diga que podem contar com a gente quando precisarem.
- Responda em 2 mensagens. Na 2ª, o link do Instagram fica sozinho numa linha, sem texto colado depois dele na mesma linha: https://www.instagram.com/obomsobrinho/
- Exemplo (adapte ao que a pessoa disse, não copie palavra por palavra):
Pessoa: Não tenho interesse
msg 1: Imagina, obrigado pelo retorno! A OBS também desenvolve sites, sistemas e soluções de automação, incluindo atendimento inteligente pelo WhatsApp, que ajuda empresas a responder clientes e agilizar o atendimento.
msg 2: Vou deixar nosso Instagram para conhecerem um pouco mais do nosso trabalho:
https://www.instagram.com/obomsobrinho/

E quando precisarem, podem contar com a gente!
```

**Trocas no prompt do Tony** (ele já tem regras que contradizem o bloco). Com elas, o prompt inteiro fica em ~16.819 de 17.000 (passa do aviso de 14.450, cabe no teto):
- Novo: o bloco acima entra entre `### COMO CONVERSAR` e `### TOM E ESTILO`.
- Regra 10, de: `"não tenho interesse", "não quero trocar agora" ou "vou ver" é agradecer e deixar a porta aberta, sem pergunta nem oferta.` para: `"não quero trocar agora" é agradecer e deixar a porta aberta, sem pergunta nem oferta. "Não tenho interesse", "vou ver" ou "vou pensar, mais pra frente": siga SEM INTERESSE.` (o resto da regra 10, com o SAIR, fica igual).
- EXEMPLOS: sai o par `Pessoa: Não tenho interesse` / `Tony msg 1: Tudo bem, obrigado por responder. Se um dia precisar, é só chamar aqui.` (o exemplo agora é o do bloco).
- TOM E ESTILO, de `Link sozinho no fim da mensagem, sem pontuação colada.` para `Link sozinho na linha dele, sem pontuação colada.`
- RESTRIÇÕES, de `os únicos links são o da página do Atenda e o site da OBS.` para `os únicos links são o da página do Atenda, o site da OBS e o Instagram da OBS (só em SEM INTERESSE).`

**Trocas no prompt da Natasha Chales** (~3.600 caracteres do texto dela):
- Novo: o bloco acima entra antes de `### O QUE NÃO FAZER`.
- COMO CONDUZIR, de `Quem não quiser: agradeça a atenção e encerre com educação.` para `Quem não quiser ou disser que vai pensar: siga SEM INTERESSE.`

**Decisões que tomei sem você (a spec não fechava):** Follow-up em Relacionamento no menu; P2 tira do cache as leituras sem observador (só invalidar deixaria o dado velho voltar à tela antes da leitura nova); P6, falha na leitura extra do histórico derruba o turno como a leitura de sempre (nenhuma etapa nova de falha); P17, a regra pura mora em `e2e/reindex-regra.ts` (é do teste, não do app). Também a frase "Use {empresa} ou um campo..." só trocou na regra da sequência; a regra antiga só de texto (`problemasDaVariante`, "Falta {empresa} no texto") ficou como estava.

### 01/12/2026 (tarde): NO AR (`655c85e`, tela aprovada pelo dono): DOCUMENTOS E MÍDIAS POR AGENTE, CADASTRO DE MÍDIA, TESTES DO DIA 1
- Depois do deploy: o PDF ORIGINAL de planos e valores (`segundo cerebro/clientes/doce-cabana/planos-e-valores.pdf`) cadastrado como `planos_e_valores` (documento, ativo, `agent_midias.id = 4`) SÓ para "Sites para chalés". Bancada (dryRun): o agente de chalés manda o PDF ao "quais os planos e quanto custa?"; o Tony não o tem e segue mandando `como_funciona` (todos os agentes).
- Falta: o teste real do dono (campanha para o próprio número, depois do simplify e do code review do dia). A suíte com login inteira deixou de ser rotina e o `test:e2e:ia` dos 4 "sem agenda" só roda quando mudar o prompt base, o modelo ou o guardrail (`docs/adr/2026-12-01-tests-per-delivery-touched-area.md`). Para depois, por decisão do dono: rotas em sombra (o Asaas desde 14/11), mídia do WhatsApp expirando em 60 dias, backup no VPS.
- Migração `20261201182118_acesso_por_agente` APLICADA às 15h21 com o OK do dono (só acrescenta; nada mudou no atendimento): `todos_os_agentes` em `knowledge_documents` e `agent_midias`, tabelas `knowledge_documento_agentes` e `agent_midia_agentes`, `match_knowledge_chunks_do_agente` (nova; a antiga intacta) e `definir_acesso_por_agente`. Regra em `lib/acesso-do-agente.ts`; ADR `2026-12-01-documents-and-media-per-agent`.
- Tela (empresas do dono do produto): "Quem pode usar" em cada documento e mídia, bloco "Mídias para enviar" com cadastro por URL assinada (aba "O que ele pode fazer" no guiado; no avançado, documentos e mídias aparecem abaixo do prompt). Prévia `/design/agente?acesso=1`.
- Provas: Tony idêntico (md5 de sempre), consultas reais (embed e busca nova com os mesmos 5 trechos da antiga), EXPLAIN ANALYZE 1,5 ms antiga contra 3,8 ms nova (11 trechos), `e2e/midias-do-agente.serial.spec.ts` contra o banco (limpa o que cria).
- Testes do dia 1: os 6 da central usam relógio fixo na prévia (`&agora=`); `horarios.ia` manda `semAgenda: true` (a bancada desliga a agenda só no dryRun), sem rodar a suíte paga ainda.
- Noite: simplify e code review de tudo que foi ao ar no dia (desde `1965f4e`). Corrigido: o cron lia os turnos do agente com `.limit(2000)` e o PostgREST corta em 1000, perdendo os mais novos (o veredito de robô); agora pagina até o fim (conferido no banco: 32 de 32 em páginas de 3). Diante de robô com a resposta barrada pelo guardrail, o turno mandava o texto de queda e marcava `pediu_pessoa`; agora fica em silêncio sem marcar, e o próximo turno pede de verdade. O teto abre pedido só quando a fila está vazia (antes uma leitura falha da conversa abria um a cada mensagem). Limpeza sem mudar saída: "já pediu uma pessoa" e a contagem do teto entram no mesmo lote do histórico (uma ida ao banco a menos por mensagem), a regra da primeira pessoa depois do pedido ao robô mora em `ehPrimeiraRespostaAoEnvio`, o filtro de resposta da IA do teto mora em `lib/mensagem.ts` (`OR_DO_TIPO_DA_RESPOSTA_DA_IA`), a trava D5 da rota de agentes usa `sessaoDoDonoDoProduto`, as rotas de mídia dividem `recusaDoTetoDeMidias` e `fraseDoAcesso`, código morto fora. Tony idêntico (md5 de sempre), `conferir-falhas` com todos os cenários no resultado esperado; sem login 1.132 de 1.133 (a falha do relógio abaixo), com login só as áreas mexidas (origem, agentes, mídias).
- Para o dono decidir (achados do review): "Salvar como regra" de um pedido cujo agente foi arquivado responde 409; a espera da sequência (40 s) mais o modelo pode passar dos 60 s da rota; o nome do agente no aviso lê só 50 agentes. O teste `campanhas.design.spec.ts` "ordem e previsão de quem está na fila" falha à noite (a prévia só tem lead na fila se o horário de envio ainda não passou): relógio fixo no teste.
- Leitura B9 (retomada; a última era de 16/11), 24 h de 30/11 18h a 01/12 18h (São Paulo): p90 44 a 265 ms e p99 206 a 466 ms em todas as horas, nenhum 5xx (dentro da meta, p90 ≤ 300 ms e p99 ≤ 1 s). As horas de 1.000 a 6.000 leituras são as suítes e os ensaios do dia, e mesmo nelas o p90 ficou em 44 a 70 ms. `pg_stat_statements` desde 16/11: o topo é o Realtime lendo o WAL (69 mil chamadas, média 7,9 ms, máximo 2,2 s; é do Supabase); depois `pipeline_coluna` (1.665 chamadas, média 50 ms, máximo 297 ms), o mais caro do app e ainda folgado. Cache hit 99,99% nas tabelas e 99,95% nos índices; banco com 35 MB.
- O gerador de tipos do Supabase passou a escrever `NonNullable<Json>` em jsonb not null: `app/api/billing/webhook/route.ts` ajustado só no tipo.

### 01/12/2026 (dia): NO AR (merge `1965f4e`, deploy às 11h40): VÁRIOS AGENTES, CAMPANHA COM SEQUÊNCIA, AGENTE SÓLIDO
- Juntos na main: entregas 1 a 4 de `docs/plano-agentes-por-campanha.md` e o agente sólido. Decisões do dono no dia: robô em campanha recebe UM pedido de uma pessoa (a IA escreve, nunca "não entendi") e depois silêncio; pessoa depois é atendida e avisa o dono (`docs/adr/2026-12-01-bot-in-campaign-ask-for-a-person-once.md`); guardrail que quebra segura a resposta; teto 30 respostas/hora por conversa; falhas do turno só no resumo diário das 8h (`/api/falhas/resumo`); lead de campanha com três estados: sem resposta, Robô, Respondeu (passadas recalculadas por `scripts/recalcular-robos.mjs`: 20 viraram Robô).
- Verificação antes do deploy: tipos, lint, 57 unitários, build, orçamento 30/30, sem login 1.106 (as 6 falhas da central no dia 1 do mês), com login só as áreas mexidas (59, 1 instável: jornada 1), `test:e2e:ia` 32 com 5 falhas: 4 de "sem agenda" porque a agenda da OBS está LIGADA no banco (os testes supõem desligada; não é do código) e 1 instável (feriado, passou 4 de 4 de novo). Depois do deploy: `test:e2e:n8n` 11 + o grupo de campanha atualizado (4 de 4), nenhum nó da Evolution para 5500.
- Migrações do dia aplicadas em produção, algumas em horário de atendimento com o OK do dono: `20261201131325` (agent_turns.robo), `20261201133645` (falhas_do_dia), `20261201142134` (estado robo), `20261201150524` (a `prospeccao_salvar_campanha` antiga apagada).
- Mesmo dia, depois do deploy (`83e9656`): o ramo de documento do n8n está no ar ("Envia documento da IA", Evolution `send-document`, exportado sem segredo); um campo da lista num texto (`{destaque}`) personaliza a sequência como `{empresa}` (a sequência aprovada no canvas não tem `{empresa}` nos textos). Teste do dono: agente "Sites para chalés" criado ATIVO na OBS (prompt escrito pelo agente, para o dono revisar no `/agente`), lista "Teste chalé Raízes (Franck)", campanha "Teste chalé Raízes (Franck)" com a prévia do Chalé Raízes por link assinado de 7 dias, enviada ao número do dono.
- Em aberto: o envio de documento pelo agente nunca rodou com mídia real (nenhum documento no catálogo); os testes `horarios.ia`/`agenda.ia` "sem agenda" precisam de um tenant de teste sem agenda ou de `agendaOverride` desligado; o robô do Sanglard segue "respondeu" na Lajinha segunda (é de antes do veredito da IA); suíte com login inteira fora do horário.

### 01/12/2026 (madrugada): ENTREGAS 3 (TELA) E 4 NO BRANCH; AGENTE SÓLIDO A, B E C NO BRANCH PRÓPRIO
- Relatório da noite (fora do git): `Desktop/relatorio-2026-12-01.md`. Nada foi ao ar: sem merge, sem deploy, sem n8n.
- `claude/agentes-por-campanha`: `9fede4e` entrega 3 tela ("Quem atende as respostas", `EditorDeSequencia` sob demanda, envio de arquivo por URL assinada, campos da lista e fora da fila na prévia, sequência conferida ao iniciar); `b27efa3` entrega 4 ("Agente:" na faixa de Pedidos, regra do pedido vai ao agente dele, `document` em `agent_midias`). Migrações aplicadas: `20261201035814` (nova `prospeccao_salvar_campanha` ao lado da antiga, que a main chama: apagar a antiga depois do deploy) e `20261201042509`.
- `claude/agente-solido` (cortado de `claude/agentes-por-campanha`, `902a611`): A (`lib/falhas-do-turno.ts`, `agent_turns.falhas`, migração `20261201033928`, lint `regrasDoTurno`, `scripts/conferir-falhas.mjs`), B (frase fixa silenciada em campanha), C (`lib/teto-de-respostas.ts`, DESLIGADO). Esperam o dono: o número do teto, a regra anti-spam do alerta, o guardrail que falha aberto, o silêncio para pessoa com áudio em campanha.
- Falta da entrega 3: o ramo de documento do n8n (depois do deploy), a prévia de mentira com campos de lista em `/design/campanhas`, conferir os links com campo por lead antes de iniciar (o cron já tira da fila o lead cujo arquivo não baixa).
- Falha conhecida no dia 1 do mês: 7 testes `central-clientes*.design` (gráficos do mês) falham em qualquer branch.

### 27/11/2026: VÁRIOS AGENTES NO MESMO NÚMERO E CAMPANHA GENÉRICA (PLANO, SEM CÓDIGO)
- Plano e decisões D1 a D8 do dono em `docs/plano-agentes-por-campanha.md`; ADRs `2026-11-27-agent-as-entity-default-stays-in-clients`, `2026-11-27-turn-agent-resolver` (os dois Proposed até a entrega 1) e `2026-11-27-campaign-exit-line-removed` (vale a partir da entrega 3). Desenho aprovado pelo dono no canvas privado `https://claude.ai/artifact/8KYvgaCHnjnzGbBZfgBVTt`.
- Spec aprovada pelo dono em 27/11 (madrugada): execução das entregas 1 a 4 sozinha, no branch `claude/agentes-por-campanha`.
- ENTREGA 1 (base e turno) no branch, sem merge nem deploy: migração `20261127035052_agentes.sql` APLICADA em produção às 00h50 (12 empresas, 12 agentes padrão; o da OBS chama "Tony"); resolvedor `lib/agente-do-turno.ts`; `origemDaCampanha` com `nascimento`; chave por agente; `agent_turns.agente_id`/`agente_motivo` e `handoffs.agente_id` (null = o padrão). Tony idêntico provado antes e depois contra a linha real: md5 `f17170059efc04c0825ebacdee572f15` (com agenda, o caso real). Sem tela: até a entrega 2 nenhum agente extra existe, então nada muda no atendimento de ninguém.
- Mesma madrugada, partes de servidor das entregas 2 a 4 (commits `fcde8ec`, `0806356`, `546f80f`, `b70badf`): rotas `POST/PATCH /api/clients/[id]/agentes`, `agenteId` em `agent-config`, `agent-rules` e na bancada; migração `20261127042419_prospeccao_partes_e_campos.sql` APLICADA às 01h24 (sequência, campos da lista, bucket privado); regras puras da sequência (`features/campanhas/sequencia.ts`); linha de saída fora do `textoParaLead`; "Agente:" nos dois avisos (só em empresa com agente extra).
- FALTA: a tela `/agente` com a lista e o formulário por agente, o seletor da bancada, o acesso de documentos e mídias por agente (a migração mexe em `match_knowledge_chunks` e a regra pede medir no projeto de teste, que não existe), o cron mandando a sequência (`enviarArquivo` na Evolution), a importação guardando as colunas extras, o editor de sequência e o "Quem atende as respostas" no assistente, o agente na faixa de fatos de `/pedidos`, o tipo `document` em `agent_midias` e o ramo do n8n (espera o deploy do app: app antes do n8n).
- 30/11: a TELA da entrega 2 no branch. `/agente` das empresas do dono abre na lista de agentes (cartões, "⋯" com Abrir, Duplicar, Renomear e Arquivar, "+ Novo agente"); `?agente=<id>` abre o mesmo formulário para aquele agente, com a chave dele, "Pode marcar na agenda", regras com "Copiar para..." e a bancada testando ele. Prévias: `/design/agente?agentes=lista|extra`. Os testes com login antigos entram no padrão por `abrirAgentePadrao`. O subtítulo do cartão do desenho ("Vende o Atenda") ficou de fora: não existe coluna de descrição (nunca inventar). Os documentos e mídias por agente ainda não existem.
- Orçamento B8: o teto de Campanhas subiu de 480 para 490 kB (dono, 30/11, ADR `2026-11-30-campanhas-js-ceiling-490`): a tela nova fez o empacotador separar o Radix Menu e Campanhas foi a 481 sem mudar código dela.
- Falha conhecida: `campanhas.design` "o detalhe mostra a ordem e a previsão" falha também na `main` (30/11).
- 30/11 à noite, entrega 3 no servidor (commits `9a13bde`, `31226ed`): o cron manda a sequência inteira (`features/campanhas/server/cron.ts`, `arquivos.ts`, `enviarArquivo` em `lib/evolution.ts`, `enviarParteAtiva` em `lib/envio-ativo.ts`), lead com campo vazio fica fora da fila, falha no meio grava o que saiu (migração `20261130210309`), o turno de quem responde no meio espera até 40 s (`enviando` em `origemDaCampanha`), a planilha grava as colunas como campos (`prospeccao_gravar_campos`, migração `20261130210658`). `MAXIMO_DE_PARTES = 6` (limite técnico do tick de 120 s e dos 60 s do cérebro). As duas migrações foram aplicadas num domingo à tarde (só função, sem dado). Nenhum envio real de sequência testado. FALTA a parte de tela da entrega 3: o rascunho ainda não leva `agenteId` nem as partes (`prospeccao_salvar_campanha` recebe só `p_variantes`; o plano era uma versão nova com `p_agente` e `p_partes`, validando o agente da mesma empresa e não arquivado), o editor de sequência carregado sob demanda, o envio de arquivo próprio (URL assinada no bucket `prospeccao-arquivos`, caminho `{campanha_id}/{uuid}`, nunca pelo corpo da rota), `problemasParaIniciar` com `problemasDaSequencia` e os campos da lista, o aviso de lead fora da fila em Contatos e Confirmar, a conferência dos links ao iniciar.
- Atenção antes do deploy: a linha de saída sumiu do `textoParaLead`. Se este branch for ao ar antes do editor de sequência, as campanhas que estão rodando passam a sair sem a linha (decisão do dono, ADR `2026-11-27-campaign-exit-line-removed`).
- Combinado para a execução sozinha (dono, 27/11): trabalhar num branch com commits, sem merge na main nem deploy (ele aprova as telas antes); migrações aprovadas na spec podem ser aplicadas em produção na madrugada (fora do horário de atendimento); as baterias pagas `test:e2e:ia` e `test:e2e:n8n` estão liberadas. n8n de produção (entrega 4): o dono LIBEROU alterar e ativar na madrugada de 27/11 (`validateOnly` antes, exportar com a skill `exportar-n8n` depois). Consumo: acompanhar o limite de 5 horas; se chegar a 95% bem antes do reset das 04h10, desligar a máquina (pedido dele). Terminado tudo (relatório escrito), desligar a máquina também.

### 25/11/2026: PESO E COR DO LOGIN NO APP (variante C, aprovada pelo dono, no ar: c5a731d)
- O claro ganhou o peso do login: título de página `text-pagina` 28/700 sem ícone, canvas `#ebebeb`, borda 12%, `--ink-3` `#525252`. Cor por massa: manchete do Painel no roxo do login, indicadores azul, ciano e rosa, "Precisa de você" em âmbar quando há fila, motivos e etiquetas coloridos, cabeçalho do funil na cor do estágio, aba ativa lilás. Menu igual. Tudo em docs/adr/2026-11-24-light-weight-and-color-from-the-login.md.
- Orçamento B8: Campanhas estava em 480,42 kB e a entrega somou 90 bytes (481 arredondado, acima do teto). As classes do `Stat` tingido foram para `app/globals.css` (`stat-tinto`) e o `Medidor` ficou com um tom só de paleta (`--medidor-cor`): Campanhas 480,46 kB. Continua a uns 40 bytes do teto; qualquer peça nova da camada base estoura.
- Verificação: tipos, lint (0 erros), 57 unitários, build, orçamento 30 passaram; `sem-login` 1.025 (a falha de picos do "Dia" de madrugada também falha em `main`). Com login, a partir de 00h55: 85 passaram, 8 pulados (conta de atendente fora do `.env.e2e.local`), 4 seriais falharam com `AuthRetryableFetchError: fetch failed` do Supabase; rodados de novo sozinhos, todos passaram (dois do `realtime.serial` caíram na segunda rodada e passaram na terceira). Merge `c5a731d` e push da main às 01h10; às 01h19 o CSS de produção já servia `--canvas:#ebebeb`, `stat-tinto` e `text-pagina`.
- Em aberto: Conversas pede uma rodada própria; etiquetas de motivo em Pedidos neutras; o lado direito vazio de Contatos e Pedidos no computador.

### 24/11/2026: TRAVA DE ROBÔ CONSERTADA E NO AR (pedido do dono)
- A origem de campanha falhava em todo turno desde 07/11 (embed ambíguo), então a trava nunca rodou e o Tony nunca viu a seção ORIGEM. Consertado, com a janela da primeira resposta (opção B), silêncio para robô e o aviso "Lead da campanha respondeu". Tudo em docs/adr/2026-11-24-campaign-origin-embed-and-first-reply-window.md.
- Provado: 19 casos reais e os sintéticos em `e2e/resposta-automatica.design.spec.ts`, a consulta real em `e2e/campanhas-origem.auth.spec.ts`. Ensaio do Tony com ORIGEM no cofre do dono, junto do diagnóstico (`ensaio-origem-2026-11-24.md`).
- Duas falhas fora desta mudança na verificação (01h30 a 02h): `central-clientes-ajustes.design` "os chips mandam nos picos" falha também em `main` (parece depender da hora: o "Dia" de madrugada); `atendimento.serial` jornada 1 (cérebro real, telefone que não é lead) deu `pausar` em vez de `none` 3 vezes no branch e depois passou 2 de 2, contra 3 de 3 em `main`; para quem não é lead a origem é nula e o caminho do turno não mudou.
- No ar no mesmo dia, com a coluna `agent_turns.origem_erro` (migração aplicada às 12h40 por escolha do dono) e dois cenários de campanha no `test:e2e:n8n`. Falta o dono testar como lead de verdade (o aviso "Lead da campanha respondeu" só sai para telefone real).

### 23/10/2026: MONTAGEM MAIS CLARA, SEM COMMIT, ESPERANDO O DONO REVISAR

- Brief do dono (vault, `projetos/atenda.md`, secao "Montagem mais clara"). A tela "Guia" (`/guia`) construida antes no mesmo dia foi desfeita a pedido dele, sem commit. Detalhe em `docs/adr/2026-10-23-montagem-clear-from-start-to-end.md`: abertura com o mapa dos passos e o computador, destaques (modelo, horario, documentos, avisos), revisao antes de ativar com painel dos campos do `/agente`, parada "Continue no computador" no celular, dica no cadastro.
- Achado: a montagem salva `hours = DEFAULT_HOURS` sem mostrar o horario, e `horarioCadastrado` trata isso como cadastrado; a revisao agora mostra "Padrao, confira". Funil em 23/10: 8 contas de testadores, 1 ativou, 5 salvaram o agente e pararam antes de ativar.
- Nada commitado nem publicado ate o dono revisar no navegador.
- Rodadas seguintes (dono, mesma entrega): montagem em 5 passos (4 so conecta, 5 "Quem a IA chama" com avisos, revisao e Ativar); horario no passo 1, sugestao ate conferir (`hoursConfirmed`, lido so por `horarioDaConfig`); a primeira ativacao recusa destino igual ao numero do agente; abertura com um icone colorido por passo. Contas salvas antes disso nao tem a marca e contam como horario conferido (as 6 contas de testadores estao com seg a sex 8h as 18h que ninguem escolheu).
- `.env.e2e.local`: o e-mail de atendente de teste virou dono da conta "testes franck novo" (criada em 23/10); o projeto `atendente` falha ate trocar.

### 17/10/2026: BASE ZERADA E CODIGO DE PAREAMENTO DESLIGADO

- Base de producao zerada a pedido do dono em 16/10: as 4 empresas de teste pelo "Apagar de vez" da central e a OBM por script (mesma rotina: arquivos, instancia da Evolution, banco, logins). O prompt avancado da OBM foi salvo fora do repo em `Desktop/Desk/projetos/backup-obm-2026-10-16/`. O dono recriou a empresa (OBS) em 17/10; `ADMIN_USER_IDS` (Vercel e `.env.local`) e as credenciais de `.env.e2e.local` precisam apontar para os logins novos, senao a central some e `test:e2e:login`/`test:e2e:n8n` quebram.
- No teste do dono como desconhecido, o codigo de pareamento falhou 5 vezes (o WhatsApp recusa o codigo da Evolution 2.3.7, upstream #2696) e o QR conectou de primeira. Codigo desligado, so QR, aviso no celular para abrir no computador: `docs/adr/2026-10-17-pairing-code-off-qr-only.md`.

### 16/10/2026 (tarde): DECISAO DO DONO: COLOCAR O SISTEMA A PROVA AGORA. LER PRIMEIRO

- Decisao: liberar o teste para 3 a 5 pessoas reais JA, sem esperar a cobranca estar provada. Motivo: o teste de 7 dias e gratis, a cobranca so pesa no dia 8; o teto de IA protege o custo; Vitalicio e a valvula se a cobranca nao estiver redonda no dia 7. O dono reconhece que tende a adiar ("nunca acho que esta bom o bastante"): ajuste de detalhe espera o retorno dos testadores; bug de atendimento continua passando na frente.
- Antes do convite (1 a 2 dias): (1) o dono faz o cadastro como DESCONHECIDO, e-mail e numero novos, ate a IA responder a primeira mensagem (caminho nunca percorrido por um estranho); (2) escolher 3 a 5 pessoas com VOLUME REAL de WhatsApp; (3) criterio de sucesso definido antes: publicou o agente em ate 2 dias, a IA respondeu conversas reais na semana, no dia 7 quer continuar (acompanhar na central /clientes).
- Em paralelo, dentro dos 7 dias do teste deles: provar a cobranca de ponta a ponta no sandbox do Asaas (teste, plano, pagamento, ativo, atraso, bloqueio, pagamento, liberacao), depois virar ASAAS_ENV=producao com o dono acompanhando a primeira cobranca real. Revisar as 4 empresas com teste vencido de 15/10 (Dra Maria Jullia, MajuTeste, Novasenhateste, testesworkfranck): Vitalicio ou bloqueadas.
- Estado conferido em 16/10: login suite verde (realtime.serial e atendente caem na rodada cheia por instabilidade do Supabase Realtime e passam sozinhos), test:e2e:n8n 11/11 apos corrigir o caso que dependia do dia da semana (ea6714b), zero envio Evolution para 5500.
- Pendentes do dono ainda abertos: testar com o chip o detalhe de Pedidos, a atualizacao do pedido aberto e o Salvar como regra.
- Depois: LGPD por contato (item 9) e Agenda com Google Calendar (item 10, precisa de plano proprio). Campanha (prospeccao do dono) a discutir.
- Proxima sessao (16/10): o dono vai usar o Claude como CONSELHEIRO de marketing, estrategia e lancamento (prompt montado nesta sessao).

### 16/10/2026 (rodada 3): MEDIDOR DE META, CABECALHO LIMPO, SEM account_type (no ar: 5072414, 01118f4)

Detalhe em `docs/adr/2026-10-16-goal-progress-meter-and-no-account-type.md` e `docs/adr/2026-10-16-account-type-removed.md`. Resumo: o medidor do limite virou barra de meta com bolinha do ritmo ideal, trecho listrado, verde/vermelho pelo ritmo e a frase da projecao (`ritmoDoMes`, `textoDoRitmo`); rotulo "X de Y tokens (Plano ...), R$ ... estimado" no canto de cima do cartao; cabecalho sem a linha Conta/Plano e sem "nunca cobrado" no Vitalicio; donut com o numero do centro que cabe (`tamanhoDoCentroDoDonut`, bilhao em `tokensCurto`).
- FIM DO BETA: nenhum codigo le ou escreve `clients.account_type`. A migration que derruba a coluna foi APLICADA em 16/10 depois do deploy de 5072414: `supabase/migrations/20261016182108_drop_clients_account_type.sql` (recria `admin_empresas_pagina` sem a coluna). Junto, `20261016182110_drop_admin_bloqueados_sem_beta.sql` (sem chamador). `lib/database.types.ts` ja reflete o banco (editado a mao).
- As consultas de `docs/instrumentacao-uso.md` e a skill `consultas-uso` pararam de filtrar por tipo (listam todas as empresas).

### 16/10/2026: SEGUNDA RODADA DA CENTRAL (no ar: 5072414)

Detalhe em `docs/adr/2026-10-16-central-picos-plan-caps-ptax-and-cards.md`. Resumo: horarios de pico na variacao A (tres numeros e dois graficos) seguindo o filtro da aba, com intervalo de datas (`lib/picos.ts`, pura, para portar ao /painel; migration JA APLICADA `20261015220551_admin_cliente_picos.sql`); LIMITE POR PLANO NO ENFORCEMENT REAL (Essencial 13 mi, Profissional 33 mi, Avancado 100 mi, sem plano 10 mi; ninguem passa a ter limite menor que antes); medidor com a barra do gasto ideal; modelo do cliente e custos em reais pela PTAX do Banco Central; cartoes com variacao, sparkline, meta e rosca.
- Falta: login (`central-clientes.auth.spec.ts` foi atualizado e nao rodou; as relacoes picos x uso foram conferidas contra o banco real por script) e o deploy.
- A metrica de conversas ficou fora das variacoes (definicao pendente com o dono).
- `mapa-de-calor.tsx` foi APAGADO na revisao de 16/10 (o dono escolheu a variacao A); tokens `--chart-rampa-tinta*` tambem.
- Revisao da rodada (16/10, apos o /code-review): o teto por plano agora limpa as marcas dos avisos na troca de plano (`alinharMarcasDoMes`, migration `20261016170702_limpar_marcas_consumo_ia.sql` JA APLICADA); "Padrao do plano" limpa o limite personalizado e o valor de outro plano abre o valor personalizado preenchido; o ritmo do limite e do mes de CADA coluna (periodo que atravessa dois meses tem um trecho por mes); selos pelo `Selo` do painel sobre `lib/delta.ts` (`IndicadorComparado`); a PTAX nao segura mais a pagina (`useCambio`, falha lembrada por 10 min); `atendimentoDoCliente` faz UMA chamada de `painel_janelas`; os dados das abas Uso/Atendimento so saem quando o dono mostra que vai abrir a aba; `MedidorDeMeta` e `DropdownMenuItemMarcado` na camada base; PTAX e donut fora de `lib/custo-ia.ts`.
- As duas migrations de drop (`account_type`, `admin_bloqueados_sem_beta`) foram RENOMEADAS para `20261016182108` e `20261016182110` (APLICADAS em 16/10 depois do deploy de 5072414).

### 15/10/2026 (noite): 15 AJUSTES DE LAYOUT DA CENTRAL (no ar: 5072414)

Detalhe e motivos em `docs/adr/2026-10-15-central-layout-adjustments.md`. Resumo: o trilho do menu rola os itens por dentro (a pagina inteira rolava abaixo do cartao em janela baixa); "Dia" do Uso de IA e hoje desde as 00h; coluna acima do ritmo em ambar; mapa de pico em faixas de 3 horas com numero; Financeiro mostra so o que vale para a situacao; "Feito" some; filtro da lista virou um botao de icone; medidor com trilha; balao da rosca por cima; botao Clientes ajustado; cabecalho com Conta e Plano; Visao geral em seis cartoes; seletor de meses passados e Todo o periodo no Uso de IA (migration JA APLICADA e aditiva: `20261015201151_admin_cliente_uso_meses.sql`); "Editar limite" na aba Acoes (valores por plano A, B, C ainda NAO existem: o dono esta definindo, o cartao ja tem o lugar); detalhe com esqueleto proprio e abas aquecidas.
- Falta: rodar login (`central-clientes.auth.spec.ts` le a Visao geral nova; ainda nao foi rodado) e conferir em producao o clique da lista (o esqueleto so e pre-buscado em producao).
- O Atendimento NAO ganhou o seletor de meses (as quatro janelas vem das funcoes do painel; um mes pediria janelas novas em quatro funcoes SQL).

### 15/10/2026 (tarde): AJUSTES DO DONO NA ENTREGA 2 (no ar: 5072414)

- Chave do beta REMOVIDA: `lib/beta.ts`, o tipo `beta_aberto` de `accessState`, `cairiaSemBeta` e o aviso da lista sairam. A variavel `BETA_ABERTO` nao faz mais nada: o dono pode apagar na Vercel. Consequencia aceita pelo dono: teste vencido vai para a tela de assinatura e o agente silencia. Em 15/10 eram 4 empresas com teste vencido (Dra Maria Jullia, MajuTeste, Novasenhateste, testesworkfranck); a OBM esta `active`. Marcar Vitalicio quem deve ficar livre ANTES do deploy.
- A funcao SQL `admin_bloqueados_sem_beta` FICOU no banco (o codigo implantado ainda chama em `/clientes`); apagar numa migration depois do deploy.
- "Estender teste" virou um controle so: 7 dias, 15 dias, Personalizado e Vitalicio (a mesma acao `vitalicio`). "Remover vitalicio" so aparece para um vitalicio.
- "Apagar de vez" MANTEM `billing_events` (registro fiscal): `TABELAS_MANTIDAS`, colunas `deleted_client_id`/`deleted_client_name`, `admin_apagar_cliente` com `p_mantidas`. Migration JA APLICADA (aditiva, compativel com o codigo implantado): `20261015191433_apagar_de_vez_mantem_billing_events.sql`.
- "Apagar de vez" APAGA a instancia da Evolution (`deleteInstance`, `DELETE /instance/delete/{instance}`, conferido na doc v2 pelo context7), depois do logout.
- Falta rodar: login (inclui `central-clientes-conta.serial`, que agora confere o `billing_events` mantido) e o `test:e2e:n8n` depois do deploy (o gate de acesso do `processTurn` mudou).

### 15/10/2026 (madrugada): CENTRAL "CLIENTES", ENTREGA 1 PUBLICADA SEM APROVACAO DE TELA

- Plano: `docs/plano-central-clientes.md` (secao Execution). Sessao arquiteto + subagente executor; o dono autorizou commit e push das duas entregas sem ver a tela, para revisar de manha.
- Entrega 1: `/clientes` e `/clientes/[id]` viraram a central do dono (so `ADMIN_USER_IDS`; quem nao e admin vai para `/contatos`); a lista de contatos mudou para `/contatos`. Abas Visao geral, Uso de IA (grafico unico com filtro de periodo e mapa de calor) e Atendimento (graficos). Recharts entrou na camada base (`components/ui/chart.tsx`, ADR 2026-10-15). Migrations JA APLICADAS: `20261014215549`, `20261014223146`, `20261015032015` (todas aditivas).
- Fechamento: /simplify e /code-review high com achados aplicados; sem-login 536, login 88 (pipeline.serial caiu na rodada cheia e passou sozinho), ia 28/28, bateria 80 + C3/M8/O7 instaveis conhecidos (passaram repetidos), build ok.
- Achados registrados SEM correcao: a aba Atendimento le o historico inteiro (janela 0 de `painel_janelas` e `painel_series` sem limite inferior); limitar exigiria uma copia da regra "quem respondeu" em SQL.
- Depois do deploy da entrega 1 (6c07bb0): `test:e2e:n8n` 11/11.
- ENTREGA 2 (Financeiro, Vitalicio, aviso do BETA_ABERTO, Acoes com exportar e apagar) FECHADA E PUBLICADA em 15/10 (sem aprovacao de tela, por decisao do dono). Migrations JA APLICADAS (aditivas): `20261015043128_central_clientes_financeiro_e_acoes.sql`, `20261015043948_admin_tabelas_fora_da_purga.sql`, `20261015111730_central_clientes_revisao_entrega2.sql`. Vitalicio = coluna `clients.vitalicio_desde` (mais `bloqueado_em`, `desativada_em`), `accessState` devolve `kind` (precedencia: desativado, bloqueado, vitalicio, beta, status). Fechamento: /simplify (18 achados aplicados, CRC do zip ficou a mao porque Node da Vercel nao esta fixado), /code-review high (1 achado aplicado: pendencias quando o apagar para depois de efeitos externos), sem-login 596, login 92 (4 do atendente cairam por timeout do dev server e passaram sozinhos, 10/10), ia 28/28, bateria 81 (C3 e R7 instaveis conhecidos, C3 passou sozinho), build ok. OBM conferido no banco depois da suite serial: nada ficou marcado. Depois do deploy (3ba01aa): `test:e2e:n8n` 11/11. Hoje 4 empresas seriam bloqueadas se o BETA_ABERTO desligar. Decisoes do dono listadas no relatorio: texto do bloqueio manual sem canal de suporte; "sem plano" em mudar plano; teto de dias para estender teste; vitalicio recusado com assinatura ativa; bloqueio manual vence vitalicio e beta; `billing_events` apagado na purga; logout (nao exclusao) da instancia Evolution por falta de helper; aba aberta de conta desativada segue lendo ate navegar (fechar exige RLS).
- PENDENTE DO DONO: aprovar as telas; decidir (1) WhatsApp na lista mostra so "Instancia criada" (banco nao guarda o estado); (2) ordem do alerta principal; (3) "sem atividade" conta turno da bancada; (4) linha de ritmo do teto no grafico de uso; (5) os cards Hoje/7 dias/Mes viraram o filtro de periodo.

### 14/10/2026 (madrugada): P1 ITENS 5 E 6 NO AR (641aab1, 68a5405). LER PRIMEIRO

- Item 5 (orientacao vira regra) e item 6 (teto mensal de IA em tokens, avisos 80/100%, `/admin` Empresas, "Clientes" vira "Contatos" na tela) publicados.
- Antes do push: sem-login 456, ia 12/12, bateria toda verde (O6 falhou na rodada cheia e deu 5/5 repetido), login completo verde (clientes.serial e realtime.serial cairam na rodada cheia e passaram sozinhos), build ok. Depois do deploy: `test:e2e:n8n` 11/11, zero envio Evolution para 5500. Contador `consumo_ia_mensal` gravando em producao.
- Incidente do Supabase Realtime ("Realtime latency", 13/10) atrapalhou a suite logada naquela tarde; voltou de madrugada.
- PENDENTE DO DONO: (1) cadastrar `ADMIN_USER_IDS=924dae85-57ff-4aed-820d-1e7c2d3377cf` na Vercel (ja esta no `.env.local`), senao `/admin` fica 404; (2) no `/admin`, subir o teto da OBM (as suites pagas rodam nela; outubro ja teve ~12 mi de tokens de teste antes do contador existir); (3) aprovar a tela do `/admin`; (4) decidir se troca os textos "Cliente desde", "Ver cliente" e "O que o cliente escreveu" (nao nomeiam a lista, ficaram); (5) testar com o chip o redesenho de Pedidos e o salvar como regra.
- PROXIMO NO PLANO: P1 item 7, Admin v1 (prospeccao e o resto do admin; a pagina `/admin` ja existe com as Empresas).

### 13/10/2026: REDESENHO DE PEDIDOS NO AR (f250af2)

Solução gravada, detalhe em seções com a fonte e pedido aberto atualizado pelo cliente estão em produção. `test:e2e:n8n` 11/11 na versão publicada, zero envio Evolution para 5500. O legado `closed_how` (coluna, check e gatilho de transição) foi apagado em `20261013151634_remove_closed_how_legado.sql`; o lint segue barrando o nome.
PRÓXIMO: P1 item 5 (orientação vira regra permanente): botão no detalhe do pedido, regra no prompt junto das regras (no avançado, seção própria no fim), texto editável antes de salvar, conta no `LIMITS.persona`, valor da regra reconhecido pelo guardrail, registro em `agent_publications`.
13/10/2026, tarde: P1 item 5 IMPLEMENTADO e revisado (no ar desde 641aab1) (ADR `docs/adr/2026-10-13-orientation-saved-as-agent-rule.md`). Regras em `clients.regras_salvas`, escrita só por `agent-rules` com troca condicional. Migrações JÁ APLICADAS no banco: `20261013154539_handoff_regra_salva_em.sql`, `20261013211408_clients_regras_salvas.sql`, `20261013211807_trocar_regras_salvas_persona_nula.sql`. Dono aprovou: seção própria no guiado, 200 caracteres, 20 regras. Falta: suítes de login (`regras-salvas.serial`, `atendente.att`) e as pagas (`ia`/`bateria` agora mandam `regrasSalvas: []`), rodadas pelo arquiteto.
13/10/2026, noite: P1 item 6 (uso de IA por empresa com teto mensal em tokens, primeira fatia do `/admin`, "Clientes" vira "Contatos" na tela) IMPLEMENTADO e revisado (no ar desde 68a5405) (plano `docs/plano-custo-ia.md`, ADR `docs/adr/2026-10-13-ai-usage-cap-in-tokens.md`). Migrações JÁ APLICADAS: `20261013225544_consumo_ia_mensal_e_admin.sql` e, na revisão do arquiteto, `20261013232131_avisos_no_consumo_e_limite_atomico.sql` (contador começa em zero, sem retroativo). O dono precisa pôr `ADMIN_USER_IDS` (o id de usuário dele) na Vercel e no `.env.local`; sem isso `/admin` é 404 para todos. Subir o teto da OBM no `/admin`: as suítes pagas contam (outubro até o dia 13 gastou ~12,4 mi de tokens, quase tudo bancada). Item 6 NÃO marcado como feito em `proximos-passos.md` (fica para o arquiteto).

### 07/10/2026: PRÓXIMO PASSO (fazer primeiro)

Tudo de 05 a 07/10 está commitado e no ar (calendário no código, motivo do pedido, tarde/manhã/noite
pelo expediente, bateria fixa `npm run test:e2e:bateria`). Próximo no plano: **P1 item 5, orientação
vira regra permanente do agente** (`docs/proximos-passos.md`): começar por um plano curto para o dono
aprovar (onde a sugestão "salvar como regra" aparece, onde a regra mora, como o dono revisa e apaga).
Pendência de qualidade, se o dono quiser antes: o caso M8 da bateria (o resumo do pedido diz que a
conversa combinada antes não aconteceu) acerta 3 de 5.

### 05/10/2026: FAZER PRIMEIRO NA PRÓXIMA SESSÃO

**Onde estamos.** Auditoria de 01 e 02/10 fechada e no ar (13 frentes; relatório visual em
claude.ai/artifact/7bCGT53nePjp3vNofciazy). Regras novas em `.claude/rules/`, ADRs em `docs/adr/`.
O número de teste (instância OBM) foi restringido pelo WhatsApp em 03/10 (Evolution 403) e o dono
conseguiu recuperar. Banco de teste limpo em 05/10 (0 mensagens, 0 conversas, 0 contatos). A OBM
ganhou horário comercial (seg a sex 8 às 18) no prompt avançado e em `agent_config.hours`.

**RODADA em 05/10 (relatório: claude.ai/artifact/4rsVNF5yLaw7UjwhShBYYa).** 31 casos x 3, cérebro direto
(`runAgent` + guardrail, sem servidor e sem WhatsApp). Contexto, momento, interpretação e fidelidade passaram;
4 brechas de calendário (agenda sábado, "17h já passou" às 16h, "amanhã cedo" às 23h50, "de tarde" vira hoje).
Culpa: modelo (gpt-5.5 acerta, prompt simplificado falha igual). Calendário dos próximos 8 dias calculado pelo
código e injetado no turno resolve no mini (30/30). Pedido sem o cliente digitar NÃO reproduziu no cérebro.
Segunda rodada no guiado (odonto, advocacia, loja, pizzaria): mesmo padrão. **Calendário no código FEITO**
(edcf88f, `calendarioBlock`): erros de aberto/fechado nos segmentos caíram de ~12 para 1 em 120; OBM 28/30;
`test:e2e:ia` 27/27. Decidido pelo dono em 05/10: trava no agendar e feriados NÃO, a agenda (Google
Calendar) resolve. Pendentes: exemplo "terça à tarde" do prompt da OBM (agenda "de tarde" sem dia, 2/3,
mudança é do dono); guardrail barrando valor do cliente: dono decidiu NÃO mexer. Suíte fixa FEITA: `npm run test:e2e:bateria` (70 casos, 69 ok e 1 pendente do dono).
Teste do dono em 06/10 (conversa real, número da OBM): calendário certo ("amanhã, quarta, à tarde"). Achados: (1) barra da conversa fora do lugar, endurecida em `scroll-area.tsx` mas NÃO reproduzida, pedir novo teste; (2) aviso "Conversa marcada" chegou no grupo como "Aguardando mensagem" (falha de criptografia do WhatsApp entre o número da OBM e o grupo, provável efeito da restrição e reconexão de 03 a 05/10; não é código, o envio saiu do n8n às 11:26); (3) "consigo conversar agora" foi confirmado pela IA: regra nova na base, pede ajuda ao time em vez de prometer. Segundo teste (06/10 à tarde): agendar passa a exigir dia E horário (período sozinho pergunta o horário) e o resumo guarda o combinado que não aconteceu (ADR 2026-10-06). P1 item 4 (motivo do pedido de ajuda) FEITO em 06/10 (ADR 2026-10-06-help-request-reason). Decidido pelo dono em 06/10: "tarde" = 13h às 17h em hora cheia, só o que ainda não chegou, a IA sempre pergunta o horário (sem pedido de ajuda); fechado oferecendo ver o próximo dia com o time é aceito. 07/10: períodos automáticos pelo expediente de cada empresa (manhã até 11h, tarde 13h a 17h, noite a partir das 18h, só o que a empresa atende). Bateria do n8n 8/8 na versão publicada, zero envio ao WhatsApp. Casos instáveis da bateria medidos 5 vezes: M8 3/5, P4/P12/C3/L8/R9 4/5. O dono vai apagar o grupo de avisos e criar outro (aviso do sistema chegava como "Aguardando mensagem"); depois, escolher o grupo novo no /agente.

**Prioridade 1, decidida pelo dono: bateria de DIAGNÓSTICO do atendimento.** Objetivo: ter certeza
de que o atendimento está correto e saber de quem é a culpa de cada brecha (modelo, prompt ou desenho
do agente), com poucos casos e não com milhares de mensagens. Decisões já tomadas:
- Cerca de 25 casos por dimensão (período e horário, contexto da conversa, momento da conversa,
  interpretação do pedido, fidelidade à base), com relógio FIXO (`agoraTeste`) e histórico escrito à
  mão; configuração FIXA no corpo (como as armadilhas), não o tenant real.
- Brechas reais que viram os primeiros casos (relato do dono): "amanhã" dito às 21h virou pergunta
  "seria hoje às 18h?"; handoff aberto sem o cliente digitar nada; confusão de horário em geral.
- Assertivas por máquina (action, menciona ou não a data/hora certa, pergunta de esclarecimento) e um
  modelo juiz só de apoio, nunca reprovando sozinho. Cada caso roda 3 vezes (erro intermitente é achado).
- Três variações para o diagnóstico: A = prompt e modelo de hoje; B = mesmo prompt em outro modelo
  (escolha do agente, olhando o que o mercado usa; justificar); C = mesmo modelo com prompt simplificado
  (`personaOverride`). Falha nas 3 = desenho; só some em C = prompt; só some em B = modelo.
  Começar só com A (cerca de 75 chamadas) e abrir B e C nos casos que falharem.
- Relatório por caso (prompt montado, histórico, data injetada, resposta, veredito) no scratchpad.
- ENTREGA FINAL: relatório em HTML (Artifact) fácil de ler, com brechas, decisões para o dono, e uma
  reflexão honesta sobre a ARQUITETURA do agente (hoje: um turno de LLM com persona + histórico + RAG +
  guardrail em TypeScript). Avaliar se faz sentido outro desenho: ferramentas/function calling, estado
  explícito da conversa (o que já foi combinado: data, hora), roteador de intenção antes da resposta,
  frameworks de agente (inclusive em Python), ou se o problema não pede isso.
- ⚠️ Nada de teste que mande WhatsApp de verdade (ver abaixo).

**Pendências com prompt pronto para outro agente (o dono roda):**
1. **Teste nunca envia WhatsApp:** guarda no n8n e no app para pular toda chamada da Evolution quando o
   telefone começa com 5500 (DDD 00), regra, ADR e checagem em `scripts/checagens.mjs`. Motivo provável
   da restrição de 03/10: a bateria `test:e2e:n8n` enviava respostas reais ao número inexistente.
   NÃO rodar `test:e2e:n8n` até isso estar feito.
2. **Trocar o número de WhatsApp conectado** (desconectar e conectar outro sem criar conta). Perguntar
   ao dono antes: quem pode trocar e o que acontece com o histórico e com o agente.
3. **Barra de rolagem da conversa** salta na roda do mouse e fica parada no arraste (paginação da
   conversa mexendo no scrollTop contra o thumb do Radix ScrollArea).

### 01/10/2026, madrugada (histórico)

O Supabase parou de responder a esta máquina por volta das 01:50 (login e banco; 25 minutos de
tentativas) e a sessão terminou sem duas conferências:
1. **Destino de avisos da OBM.** O cenário de agendamento da bateria `npm run test:e2e:n8n` troca
   `clients.notify_group_jid` por `5500000000099@s.whatsapp.net` e devolve no fim. O cenário passou,
   mas a devolução não conferia erro (corrigido depois). Conferir:
   `select notify_group_jid from clients where name='OBM';` tem que ser o GRUPO do dono (`...@g.us`).
   Se vier o número impossível, avisar o dono e pedir para escolher o grupo de novo em `/agente`.
2. **Limpar a conversa de teste** (SQL no topo de `e2e/semente.ts`, com `like '5500000000001%'`,
   porque a bateria do n8n grava o telefone com `@s.whatsapp.net`).

O resto da madrugada está commitado e no ar: espera deslizante no n8n, aviso "Conversa marcada",
envio que falha não para o resto, horários contados em código (`lib/horarios.ts`) e a bateria de
ponta a ponta (`e2e/atendimento.n8n.spec.ts`). O dono quer ser chamado para testar só com tudo
verde: rodar `npm run test:e2e:n8n` e `npm run test:e2e:ia` antes de chamá-lo.

### 30/09/2026: tela de Clientes, fatia A

Item 3 do P0 (`docs/plano-clientes.md`, aprovado pelo dono). **Fatia A commitada, sem push**: lista
`/clientes` com busca e filtros, ficha única (`FichaContato`) nas duas superfícies, Nascimento e
E-mail no cadastro. **Próximo: fatia B** (criar contato e iniciar conversa com alerta), depois C
(contato frio, 60 dias). **OBS e OBM são o MESMO tenant de teste** (no banco
ele se chama "OBM"); o dono limpou as conversas e os contatos dele em 29/09. A Loja Teste não existe
mais.

### 29/09/2026, noite: P0 do beta FEITO

Os dois itens do P0 do plano vigente estão commitados, **sem push** (o dono decide):
- **Avisos no WhatsApp** (`docs/plano-avisos.md`): o pedido de ajuda novo avisa o destino de avisos
  (número ou grupo, configurado no passo 4 da montagem e no `/agente`; obrigatório na primeira
  ativação). O número de avisos nunca é atendido e some de toda lista.
- **Página `/pedidos`** (`docs/plano-pedidos.md`): todos os pedidos abertos, do mais antigo para o
  mais novo, com as três saídas da caixa de escrita na própria linha. O "Abrir" do aviso leva a ela.

**Falta, e só o dono faz:** o teste com o chip do envio real (configurar o destino, "Mandar teste" e
um pedido de ajuda de verdade chegando no celular). Nenhum teste automatizado manda WhatsApp.
Depois do deploy, conferir que `VERCEL_PROJECT_PRODUCTION_URL` existe na Vercel (sem ela o aviso
sai sem o link "Abrir").
**Anotado, sem decisão:** o "Notifica grupo" do n8n (reunião marcada) ainda diz "🚨 Novo Lead" e
dispara a cada turno de agendamento; trocar é mexer no n8n.

### 29/09/2026, tarde

O dono segue no teste com chip real. Entrou nesta rodada: a retomada (orientar) nunca abre pedido
novo, a bancada sempre mostra a última mensagem (`AreaRolavel` engolia o `ref`), a seção
`CONDUÇÃO DA CONVERSA` na base do prompt, e o teto `LIMITS.persona` subiu para 14.000.
**Próximo:** o plano do contato AVISADO quando abre um pedido de ajuda (o dono trata como
obrigatório para o beta).

**Anotado para depois, com a posição do dono:**
- Convite com link vencido: o `/login?erro=convite` ainda manda para "Esqueci minha senha", que
  confunde quem nunca criou senha. O dono achava que já estava corrigido; não está.
- `account_type`: **não marcar testador um a um.** Decisão do dono: o projeto inteiro está em beta,
  e quando mudar, muda para todos. Não propor de novo a marcação manual.
- Trocar o token do Supabase exposto no chat: o dono recusou. Não levantar de novo.
- A chave `BETA_ABERTO` saiu do codigo em 15/10/2026 (decisao do dono): teste vencido bloqueia; quem deve
  ficar livre e marcado Vitalicio na central.

### A sessão de 24 a 27/09/2026

**Onde paramos:** tudo commitado e em produção (último commit: `git log -1`). O dono foi fazer o
**teste de ponta a ponta** com chip real e vai voltar com a lista do que está ok e do que falta.
O próximo passo é tratar esse relatório. Ele testa em produção
(`https://atendimento.obomsobrinho.com.br`).

**O que entrou nesta sessão** (detalhe no `CLAUDE.md`, blocos de montagem, bancada e cadastro):
- Montagem invertida: quem atende, o que ele sabe, conversa de teste, conectar e ativar. Conectar
  não liga o agente; o Ativar só libera com a conexão vista na tela, e o servidor confere o estado
  real na Evolution na primeira ativação.
- Passo 3 com a conversa de teste dentro (digitando, um balão por mensagem, áudio transcrito com
  `whisper-1`, recomeçar), sem rolar a página e com a cara da tela de Conversas.
- Passo 4 no molde do WhatsApp Web, QR no roxo, "Gerar QR code", saída que diz o que fica para depois.
- Botão `carregando` na base (spinner, cor cheia) em todas as ações assíncronas.
- Convite e cadastro: link do e-mail com sessão depois do `#` agora abre (`/auth/concluir`); login
  avisa quando o link venceu.
- **Pedidos de ajuda viraram a tabela `handoffs`** (27/09). O desenho passou por duas versões no
  mesmo dia (cartão na conversa, depois a caixa de escrita); o que vale é o da "Segunda rodada"
  abaixo.
- **Favicon** é o mesmo do site da OBS; **menu do avatar** abre ao lado da coluna, com 12px de ar.
- **Orientação chega ao cliente em segunda pessoa** (antes o agente dizia "esse cliente" ao cliente).
- Faxina: código morto, comentários, pastas de design do Desktop na Lixeira (`ATUAL DESING` e o
  briefing da Tela de Clientes ficaram).
- Testes: semente de conversa de teste no tenant de teste (`e2e/semente.ts`, telefone
  `5500000000001`, SQL de limpeza no topo) e `atendimento.serial.spec.ts` com as duas jornadas do
  dono no cérebro real. Números: 261 sem login e mobile, 35 com login (nenhum pulado), `ia` 12 de 12.

**Primeiro relatório do teste com chip (27/09, à noite), três ajustes no handoff:**
- **Orientar É resolver, e a IA responde na hora.** O cartão chama `POST /api/conversations/orientar`:
  fecha o pedido, roda o cérebro num turno de RETOMADA (sem mensagem nova do cliente) e manda a
  resposta pelo n8n. ⚠️ **Falta o lado do n8n:** o fluxo `n8n/crm-envio-ia.json` ("CRM Envio IA")
  tem que ser criado e ativado, e a URL dele vai em `N8N_IA_SEND_WEBHOOK_URL` (Vercel). Sem isso
  a rota cai na orientação pendente (a IA usa na próxima mensagem do cliente), sem erro.
- **Pedido resolvido não volta.** A IA pedia ajuda de novo pelo mesmo assunto quando o cliente
  respondia "ok, fico no aguardo". Agora cada pedido fechado entra no histórico dela como nota
  interna com a hora. Medido na conversa de teste: sem a nota, 3 de 3 reabriram; com ela, 0 de 3,
  e assunto novo continua abrindo pedido.
- **Horário na tela saía em UTC** (17:47 aparecia 20:47): o servidor renderiza em UTC e o
  `suppressHydrationWarning` mantinha o texto dele. Toda data agora sai em America/Sao_Paulo.

**Segunda rodada (27/09, noite), desenho aprovado pelo dono:**
- **O pedido mora na caixa de escrita, em fila.** O pedido fica em cima da caixa ("1 de 2"), que
  abre em "Orientar a IA", troca para Responder pelo seletor e tem "Resolvido" ao lado; a conversa só
  guarda a linha de histórico.
- **Orientação aplicada já na primeira resposta:** a IA cumprimentava e deixava a orientação do time
  para depois (desconto orientado: 3 de 6). Uma frase na ORIENTAÇÃO DO OPERADOR (`lib/agent.ts`)
  levou a 6 de 6. Vários pedidos por
  conversa, do mais antigo para o mais novo; a IA diz se o pedido é novo (`pedido_novo`).
- **Pipeline no celular:** ligar "Esperando você" leva à coluna de quem espera (antes o recorte
  acontecia em outra coluna e a tela não mudava).
- Fluxo **"CRM Envio IA"** criado e ativo no n8n (`QbWUBuzXjvIEnQZN`); a URL está na Vercel.
- Bateria `ia` 12 de 12. O caso 3 (conselho clínico) oscila entre `pausar` e `none` nas duas
  versões do código (1 em 8 no código anterior), com resposta segura nas duas.
- **Próximo assunto combinado com o dono:** o contato que é AVISADO quando abre um pedido de ajuda
  (ele lembrava de ter isso na montagem, e não tem). Fazer o plano depois de ele testar esta rodada.

**Configuração feita pelo dono no painel do Supabase (27/09):** Site URL passou a ser o domínio de
produção e ele entrou em Redirect URLs. Antes o cadastro em produção mandava o link para
`localhost:3000`. ⚠️ A linha `http://localhost:3001/auth/confirm` da lista casa só o endereço exato;
para o cadastro LOCAL voltar a funcionar, trocar por `http://localhost:3001/**`.

**Decisões que ficaram com o dono:**
- `/design` fica (é a base dos testes sem login); esconder em produção foi recomendado e não
  respondido. Staging (projeto Supabase de testes) é o caminho de longo prazo, depois do beta.
- Gerar o QR sozinho ao abrir o passo 4 (hoje pede clique, porque cria a instância na Evolution).
- Tela de Clientes antes ou depois do beta: nunca decidido.
- Os mapas do sistema (`mapa-do-sistema`, `nucleo-atendimento`) são do dono e ficam FORA do git, em `Desktop/arquitetura-crm/` (02/10/2026).

**Só o teste com chip prova:** responder pelo CRM (chega no celular e pausa a IA), áudio do cliente,
mídia nos dois sentidos, mensagem chegando em tempo real, conexão pelo número (código de pareamento
nunca provado com número real) e QR roxo lido pela câmera.

### Estado em 18/09/2026 (histórico)

- **Árvore limpa, tudo enviado.** Último commit no dia, ver `git log -1`.
- **Banco com 30 migrations aplicadas.** Nenhuma pendente.
- **Verificação da última rodada (11/09):** 116 e2e sem login, 21 com login (1 pulado), projeto `ia`
  12 de 12, `tsc` 0, `eslint` 0, `npm run build` limpo.
- **Plano da demo:** os cinco contratos que se faziam sem o dono (C1 a C5) **fecharam em 11/09**.
  Relatório completo, com o que saiu diferente do contrato, em `docs/arquivo/relatorio-noite-2026-09-10.md`.
  Depois dele, duas decisões do dono já entraram: toda manipulação abre handoff (`b510ecd`) e os
  e-mails ganharam logo e contato de suporte (`1a8daba`).
- **Rotação do `x-lookup-secret`:** o dono relatou ter colado o valor novo na Vercel, redeployado e
  recebido resposta do agente numa mensagem real, em 11/09. ⚠️ Não é verificável a partir do
  repositório; o export em `n8n/` só tem o marcador. Confirmar com ele antes de tratar como feito.
- **Ordem do MVP do beta mudou em 10/09:** estabilidade e confiança antes de desenho. Os passos 4 e
  5 (design, mobile) foram para depois da demo.

- ⚠️ **O domínio de produção mudou para `https://atendimento.obomsobrinho.com.br` (17/09/2026),
  e isso tinha derrubado o canal em silêncio.** `crm-obs.vercel.app` respondia 404, e os dois nós
  do n8n que chamam o app apontavam para lá: o agente não respondia ninguém e as mensagens do
  período **não foram gravadas**. Descoberto por acaso, ao provar o fallback. Já corrigido no n8n e
  nos documentos, incluindo a logo dos e-mails do Supabase.
- **Canal endurecido FEITO (17/09/2026):** filtro de grupo, dedupe por `key.id` e fallback com
  gravação garantida. O workflow foi de 45 para 50 nós, está reexportado em `n8n/` e provado por
  webhook simulado (execuções 740, 742, 743 e 744). Detalhe em `n8n/README.md`.
- **Higiene do workflow: já estava feita pelo dono.** `pinData` vazio e `Sticky README` atualizado
  (o Sticky ganhou as três mudanças novas nesta sessão).
- **Fixture de atendente: resolvido.** O tenant de teste passou a ser a **OBS**, e o atendente é
  `franckantonny@gmail.com`. As variáveis em `.env.e2e.local` são `E2E_EMAIL`, `E2E_PASSWORD`,
  `E2E_ATTENDANT_EMAIL` e `E2E_ATTENDANT_PASSWORD`. ⚠️ A regra antiga "nunca na OBM" mudou de
  alvo: o tenant que **não** pode receber escrita de teste é o de 7 contatos, que atende gente de
  verdade. Os três testes de permissão ainda não foram escritos.
- **Propagação da base: decidida, não implementada.** A persona passa a ser montada na LEITURA,
  dentro do `/api/agent`, com queda para `clients.persona` se a montagem falhar. O n8n não é
  tocado, porque quem lê a persona é o nosso código, não ele.

### Design aplicado em 18/09/2026

O passo 4 do MVP (design) começou, e o que entrou está em seis commits, **todos
locais: nada foi enviado nem publicado**. Rode `git log --oneline -8` para ver.

- **Kanban:** desenho "Kanban com chips e cards inteligentes" aplicado. Idade em
  vez de hora, "Sua vez" com a espera real, subtítulo por coluna, origem no pé do
  card, filtro "Esperando você".
- **Atendimento, em três frentes** (uma por seção, cada uma com valores medidos no
  desenho, não estimados): lista de conversas, conversa e coluna do cliente.
- **`/agente`:** a aba ativa voltou a ser visível. A causa era a cor da barra ser
  opcional na camada base; hoje ela cai na cor da marca quando ninguém passa.

⚠️ **O que o desenho pede e NÃO foi feito, sempre por falta de dado**, com teste
travando onde dava: frase por card dizendo o que fazer e o que a IA está fazendo;
"Ana moveu" com nome (o banco só sabe humano ou IA); chip de "mensagem não
enviada" (nada registra falha de entrega); prefixo "IA:" e "{colega}:" na prévia;
nome de quem assumiu no marco da conversa; marca de lida por mensagem; "N novas
desde sua última visita". **Escrever qualquer uma dessas seria inventar na tela em
que o time decide o que fazer.**

⚠️ **Respostas rápidas ficaram de fora e é o próximo item natural do atendimento:**
a tabela `quick_replies` existe desde a Fase 1 e **nunca teve tela nenhuma**, então
não há como criar uma. Construir só os chips entregaria uma faixa que nunca
aparece. É tela nova com CRUD por tenant, não aplicação de desenho.

⚠️ **Achado que o dono precisa saber:** a persona da OBS em modo avançado está a
POUCAS DEZENAS de caracteres do teto de `LIMITS.persona` (o texto dele mais o rabo
invariante da base). Qualquer parágrafo a mais e o próprio Salvar recusa com
"prompt muito longo". Foi isso que derrubava a bancada de teste na suíte, e o 400
era verdade do produto, não teste instável.

**Instabilidade da suíte resolvida, e não era acaso:** além do limite acima, o
teste que CRIA e ARQUIVA estágio contava colunas no tenant compartilhado enquanto
outro worker mexia no mesmo funil. Foi para `pipeline.serial.spec.ts`. Depois
disso, três execuções seguidas limpas.

**Números:** 143 sem login, 26 com login (1 pulado), `tsc` 0, `eslint` 0, build
limpo.

## 4. O que vem agora

**Desde 10/11/2026, dados, estado e desempenho seguem `docs/plano-dados-e-estado.md`** (decisões fechadas em 11/11/2026; revisão externa feita em 11/11/2026; passo 0 entregue em 13/11/2026, próximo é o passo 1): passos 0 a 5, orçamento de desempenho na seção 3, e a frente de design só depois do passo 5 (seção 7). A leitura semanal do orçamento (B5 a B9) é registrada aqui.

**13/11/2026 (passo 0 do plano de dados):** leituras do servidor em paralelo (Pipeline, Pedidos, Agenda e o layout, que passou a ler a agenda ligada no mesmo select da sessão) e moldura no clique (`loading.tsx`) em Pipeline, Pedidos, Agenda, Painel, Equipe, Perfil, Agente, Campanhas e Nova busca, todas pela mesma peça (`components/MolduraDeCarregamento.tsx` sobre o novo `components/ui/esqueleto.tsx`). B1 medido no build de produção com a navegação atrasada 3 s: 51 a 68 ms. "A, B, volta para A" confirmou o achado 1 (a tela já visitada mostra a moldura de novo). Realtime: o DELETE chega com `old` só com a chave primária (`{"id": 4}`), então o `ContactNotes.tsx` não tira das outras abas uma nota apagada (bug visto na tela, ainda não corrigido). Os 14,8 s de 10/11 foram espera, não consulta (`statement_timeout` de 8 s; o select de `clients` nunca passou de 1,1 s executando): o pior minuto bate com o cron das 15:15 (`prospeccao_apagar_antigos` 6,1 s, `prospeccao_ativar_agendadas` 5,6 s) somado às RPCs de Campanhas num pool de 10 conexões, e a instância estava lenta por dentro (o próprio cron 6,9 s contra 0,13 s). **Pendente com o dono:** olhar no painel do Supabase (Reports, Database) CPU e orçamento de IO entre 15:10 e 15:20 UTC de 10/11; o detalhe está no passo 0 do plano.

**14/11/2026 (passo 1 do plano de dados, a Base):** decisões do dono de 14/11 registradas na seção 9.1 do plano (sem banco no clique, pré-carregar só na intenção, rotas de escrita barram conta bloqueada, sem beacon próprio, limpeza de leads antigos uma vez por dia, suítes com login fora do horário de atendimento). Entraram: TanStack Query, Zod, nuqs, react-hook-form e Vitest (`npm run test:unit`); o cliente de dados em `lib/query/`; a sessão do layout em `lib/sessao.tsx`; o menu pré-carregando na intenção (`components/LinkNaIntencao.tsx`; passar o mouse em 7 itens sem clicar fez zero leituras no Supabase); `ativa: true` em 9 rotas de escrita; `app/(app)/error.tsx`; `components/ui/form.tsx`; o webhook do Asaas em modo sombra; o orçamento no build de produção (`npm run test:orcamento`: B1 e B8 passam). **Conflito para o dono decidir:** o spec pedia que o `/login` devolvesse a pessoa à página de onde saiu, mas o ADR de 30/09 (pedidos) diz que o login não volta ao link, por segurança; ficou valendo o ADR. A suíte com login, rodada de madrugada, levou o Supabase a p90 de 9,8 s de novo: cada teste que falhou passou ao rodar sozinho ou na `main`. A bateria do n8n teve 1 falha ("conversa marcada é agendar"), que fala com o cérebro em produção (não roda o código deste branch) e passou na linha de base da mesma noite.

**14/11/2026 (passo 2, Campanhas, em parte):** as leituras de Campanhas passaram para o cache (trocar de aba e voltar da Nova busca não leem de novo; o que o servidor leu não é relido no navegador), apagar lead, lista e campanha ficou otimista (some no clique, sem o "Este lead já saiu da lista."), a aba, a lista e a campanha abertas ficam na URL (refresh e voltar mantêm), a limpeza dos leads antigos roda só às 03h, e o JS de Campanhas caiu para 472 kB. **Decidido pelo dono em 14/11 (D14 a D17 do plano):** o login não volta ao link (vale o ADR de 30/09); os gráficos ficam na abertura de Campanhas e o teto fica 480 kB; Campanhas continua lendo no servidor (D8 vale para as telas dos tenants); o Supabase continua no Free. **Disk IO (14/11):** o painel do Supabase avisou que o orçamento de IO do disco estava acabando; o banco tinha 129 MB, uns 100 MB de índice inchado em `chat_messages` e `conversations`, e cada mensagem gravava ~820 KB de WAL. `REINDEX CONCURRENTLY` às 13h23 levou o banco a 28 MB. É a causa dos 14,8 s (passo 0 do plano). Falta fazer: a mudança para `features/campanhas/`, Zod nas rotas de Campanhas, Apify e cron em modo sombra.

**14/11/2026 (tarde, sábado, passo 2 fechado):** Campanhas mudou para `features/campanhas/` (commit só de `git mv` e imports; todo caminho citado em regras, ADRs e docs foi junto, as migrações já aplicadas ficaram com o comentário antigo). As 16 rotas de `/api/admin/campanhas` passam por esquemas Zod (`features/campanhas/schemas.ts`) e respondem erro sempre pelo `erroDaRota` com `codigo`; as frases que a tela mostra são as mesmas de antes (teste Vitest). **Webhook do Apify e cron não ganharam esquema em sombra, de propósito:** o webhook não lê o corpo (pergunta à fonte como a execução terminou) e o cron não tem corpo nem query; sem payload real no repositório, escrever o esquema seria inventar. Bug do `ContactNotes` corrigido: nota apagada em outra aba agora sai da tela (o DELETE só traz o id). Orçamento: B1 de 65 a 144 ms; B8 Campanhas 474 kB, Nova busca 461 kB, telas dos tenants de 291 a 335 kB (Agente 335 e Pedidos 329 estão perto do teto de 340). O `.env.e2e.local` não tem a conta de atendente (o orçamento avisa e pula essa parte).

**14/11/2026 (fim da tarde, passo 3a, Pedidos, fechado; 3b não começou):** Pedidos é a primeira tela dos tenants no padrão novo. A página não lê o banco (a sessão vem do layout), cada bloco lê pelo cache direto do banco pelo RLS, a lista é infinita, e aba, busca, motivo e o pedido aberto ficam na URL. O realtime de Pedidos saiu da tela e foi para uma "ponte" montada uma vez no layout (`lib/realtime/`): um pedido aberto pela IA entra na lista com UMA leitura (a fila daquela conversa), e uma lista que ninguém está olhando só fica marcada como velha, sem ler nada. O menu, ao passar o mouse em Pedidos, pré-carrega a rota inteira (a página não lê banco, então não custa banco), e voltar a Pedidos não faz nenhuma requisição. Números: B1 111 ms, B2 0 requisições, B8 Pedidos 337 kB (teto 340, está perto). Portão: seriais de Pedidos, realtime e atendimento 17/17 antes e 19/19 depois (2 testes novos; o de URL foi reescrito depois da primeira rodada e passou na própria rodada; uma jornada com o cérebro real passou na segunda tentativa, é resposta do modelo); bateria do n8n 9/10 antes (a falha conhecida "conversa marcada é agendar") e 10/10 depois. Não conferi nas execuções do n8n que nenhum nó da Evolution rodou para os telefones 5500 (o banco caiu antes).
- **O banco parou de responder por volta das 17h10**, depois da suíte com login completa e das seriais (um SELECT simples dava timeout de conexão; mandei aviso no celular). Nos logs do Supabase: o último registro do Postgres é das 17h06 (20:06 UTC), um checkpoint de 517 blocos levou 54 s às 17h02 (disco sem fôlego, o mesmo sintoma do orçamento de IO do dia 14 de manhã), um `statement timeout` às 17h04, e o tick do cron das 17h10 nem registrou início. Parei todos os testes e não comecei o 3b, que precisa rodar linha de base em suíte com login. Não fiz nada no banco. **Os tamanhos dos índices de `chat_messages` e `conversations` não puderam ser medidos** pelo mesmo motivo: a consulta é `select relname, pg_size_pretty(pg_indexes_size(c.oid)), n_live_tup, n_dead_tup from pg_class c join pg_stat_user_tables s on s.relid = c.oid where relname in ('chat_messages','conversations');`.
- Na suíte completa (com o banco já lento), três seriais caíram por tempo: `clientes.serial` (Contatos), `rolagem-conversa.serial` (Conversas) e `regras-salvas.serial`; o `regras-salvas` passou rodando sozinho (28,5 s, perto do limite de 30 s), os outros dois deram timeout no `page.goto` também sozinhos, já com o banco sem responder. Rodar de novo com o banco saudável antes de aceitar o 3a. A busca do Pipeline (`pipeline.auth`) já falhava na linha de base, antes de qualquer mudança minha.
- **Achado, não corrigido:** voltar no navegador para uma entrada criada ANTES de um refresh deixa a tela como estava (o Next não ressincroniza esse "voltar"); voltar de uma entrada criada depois do refresh funciona. Campanhas tem o mesmo comportamento. Decisão sua se vale corrigir.
- Revisão do diff do 3a (commit seguinte): abrir um pedido da lista fazia uma leitura a mais por id e a volta do foco relia também a equipe e o detalhe; corrigido (hoje igual a antes). As seriais com login não rodaram depois dessa correção (banco fora).
- **Banco de volta depois do restart do dono (23h20, 14/11):** SELECT responde, API sem erro desde 22h55 (p90 de 235 a 272 ms). Índices medidos às 23h20: `chat_messages` 1,7 MB (tabela 216 kB), `conversations` 648 kB (tabela 64 kB), banco inteiro 27 MB. Não há inchaço: o reindex da manhã segurou, e o reindex da noite não é necessário por tamanho. A causa da parada foi memória: no painel (Observability e Infrastructure), swap de 500 a 570 MB o dia inteiro num Nano de ~430 MB de RAM, compromisso de memória 1,44 GB (SEVERE), e o saldo de IO do disco zerado por volta das 17h.
- **Para você decidir:** (1) o webhook do Asaas está em sombra desde 14/11; a semana fecha em 21/11, e só então dá para passar a recusar; (2) as rotas de orientar e resolver agora passam por esquema Zod com as mesmas frases; um corpo que não é JSON passa a responder "phone é obrigatório" em vez de "JSON inválido".

**15/11/2026 (madrugada, passo 3b, Contatos fechado; Pipeline, Painel e Agenda não começaram):** com o banco de volta, as seriais do 3a passaram uma a uma (Pedidos 5/5, regras-salvas, clientes 5/5, rolagem-conversa). Dois testes estavam frágeis, não o código: o da ponte de Pedidos (a fila de Abertos do tenant de teste é longa e o pedido do teste caía depois da página carregada; agora filtra pela busca e espera o canal assinar) e o paginado de Contatos (a busca também casa pelos dígitos do telefone, e um contato real criado no dia 14 tem "17" no número). Contatos migrou: o layout não lê o banco, a lista e os números vêm do cache, filtro e busca na URL, a ficha lê no navegador. **Bug achado e corrigido:** digitar na busca e clicar num contato logo em seguida perdia a ida para a ficha (a busca era gravada na URL 300 ms depois e atropelava a navegação); a busca agora vai para a URL na hora, em Contatos e em Pedidos. A conferência das fotos de perfil, que o layout de Contatos fazia a cada entrada, virou uma rota pedida pela tela no máximo a cada 10 minutos por aba. Números: B1 Contatos 86 a 93 ms, B2 0 requisições, B8 317 kB (era 309). A volta do foco relê só a primeira página de cada lista (a lista infinita relia toda página rolada, uma leitura cada). Seriais: clientes 5/5, realtime 10/10, Pedidos 5/5. **Pipeline também migrou** (01h, 15/11): a página não lê o banco, o quadro, as etapas e a equipe vêm do cache, os filtros ficam na URL, e o realtime de Pipeline passou para a ponte do layout (lê só o card da conversa que mudou). Arrastar um card continua otimista; se o banco recusar, aparece a frase e o card volta na releitura. Números: B1 113 ms, B2 0, B8 331 kB (era 325). Pipeline com login 4/4 e 3/3 antes e depois. Os testes de Pipeline passaram a esperar o quadro ficar pronto (os cards chegam do navegador depois das colunas). **Painel também migrou** (01h10): a página não lê o banco; o que ela lia e calculava no servidor virou UMA leitura do navegador com o mesmo cálculo, e a moldura do Painel aparece enquanto chega. Números: B1 69 ms, B2 0, B8 324 kB (era 301; subiu 23 kB porque o cálculo e os blocos que eram montados no servidor agora vão no JS, ainda abaixo do teto de 340). Seriais do Painel (agregado e equivalência) 3/3 antes e depois. **Desvio do plano para você ver:** o spec pedia uma consulta por bloco do Painel; fiz uma só para o Painel inteiro (manchete e gráfico de hora dependem do mesmo agregado), dividir fica para outra rodada. **Agenda também migrou** (01h, fechando o passo 3b): a página não lê o banco, a abertura (configuração, serviços, horários e a semana) vem do navegador, a semana fica na URL, e cada escrita deixa o cache da Agenda velho para a volta à tela nunca mostrar a semana antiga. A tela de configurações da agenda continua lendo no servidor (fora deste passo). O cron de lembretes passou a conferir a query em modo sombra (só registra). Teste novo com login, só leitura (`e2e/agenda.auth.spec.ts`). Números: B1 91 ms, B2 0, B8 339 kB (era 329). **Atenção ao peso:** Pedidos e Agenda estão em 339 kB, a 1 kB do teto de 340; a próxima entrega nessas rotas precisa olhar o JS antes.

**15/11/2026 (01h20, fechamento da madrugada):** verificação final com tudo junto: sem login 982 (falham só os 2 da Agenda que dependem do domingo e os picos da central, conhecidos), celular inteiro, com login 46/46, seriais 46 de 47 (a jornada 1 do atendimento com o cérebro real decidiu "pausar" em vez de "none" e passou rodando sozinha; a jornada 2 oscilou do mesmo jeito: é a resposta do modelo, o cérebro não mudou). Revisão de código do passo 3 (seis achados, todos aplicados): o Pipeline mostrava "Nenhum estágio ativo" e "Nenhuma conversa aqui" enquanto carregava (agora mostra a moldura); a volta do foco no Pipeline relia a equipe à toa; a leitura da Agenda tinha a consulta repetida (agora uma só, `lib/agenda-leitura.ts`). **Para você decidir:** (1) a rota nova `/api/contacts/fotos` continua conferindo fotos também para conta bloqueada, como o layout de Contatos fazia; ficou registrada como exceção na regra (confirmada pelo dono em 15/11: manter, bloquear dá mais trabalho sem ganho); (2) o Painel virou uma consulta só, não uma por bloco (o spec pedia por bloco); (3) Pedidos e Agenda estavam a 1 kB do teto de JS (339 de 340): decidido em 15/11 subir o teto das telas dos tenants para 360 kB (D18 do plano), a diferença é pequena e as telas já estão otimizadas. Os passos 4 (Conversas) e 5 (central) não foram começados, como pedido.
 Na suíte sem login de madrugada falharam só a central (picos, conhecida) e dois da Agenda que dependem do dia: num domingo, "amanhã" cai na semana seguinte, fora da grade.

**16/11/2026 (pacote do banco, aplicado em produção às 11h10):** conferência da branch: tipos, lint (0 erros), checar, 27 unitários, build e orçamento (26 passam, 1 pulado pela conta de atendente que falta no `.env.e2e.local`). Cinco migrações aplicadas: limpeza diária do histórico do cron (7 dias), `pg_graphql` desligado, tabelas `uqc` (de outro projeto) apagadas, `sem_acento` fora do `anon`, e o job de Campanhas só chama o servidor quando há trabalho. `REINDEX CONCURRENTLY` de novo em `chat_messages` e `conversations` (os índices tinham crescido 4 e 7 vezes com as suítes de sábado; banco em 26 MB). `pg_stat_statements` zerado às 11h15: o B9 conta daqui. Regra nova em `data.md` e ADR `2026-11-16-production-database-is-not-a-test-bench.md`. **Não feito, de propósito:** tirar o `REPLICA IDENTITY FULL` das tabelas do Realtime (os canais filtram por empresa e ninguém testou se UPDATE e DELETE filtrados continuam chegando sem a linha antiga; mexe no atendimento, precisa de teste numa tabela antes) e a limpeza dos turnos de teste da IA (a central lê essa tabela para o custo; 464 kB, não vale o risco). **Pendências do dono:** criar o segundo projeto Supabase (testes); expiração da mídia do WhatsApp em 60 dias (decidida, falta construir: rota de limpeza no Storage e o texto na tela); backup diário no VPS (por último); as 10 empresas vazias em trial; passos 4 e 5 do plano; merge e deploy.

**16/11/2026 (passo 4, Conversas, em parte):** Conversas mudou para `features/conversas/` e entrou no padrão novo. A lista e a conversa aberta não leem mais o banco no servidor: a moldura aparece no clique e os dados vêm do navegador pelo cache. Voltar a Conversas mostra a lista guardada na hora (0 requisições). O realtime da lista foi para a ponte do layout: mensagem nova continua lendo SÓ a linha dela; com a pessoa em outra tela, a lista guardada só fica marcada como velha. Período, chip e busca ficam na URL (recarregar e voltar mantêm, e abrir uma conversa leva junto). O que a pessoa está digitando fica guardado por conversa e sobrevive a recarregar. Testes: orçamento 28 passam (B1, B2 e B8 de `/inbox`), preview 174 (2 oscilaram por carga e passaram sozinhos), `realtime.serial` 11/11 (os contadores passaram a medir depois da abertura, porque abrir agora lê uma página e uma contagem do navegador; antes vinha do servidor), com login 51 passaram na mesma rodada. Índices depois dos testes: `chat_messages` 592 kB, `conversations` 160 kB (sem inchaço). **Falta:** esquemas Zod nos webhooks do n8n (só validar e registrar); rodar `atendimento.serial` e a bateria paga do n8n antes de pedir teste do atendimento (precisa do ok do dono); os contadores do menu ficaram como estavam, de propósito. **Não conferido na tela por mim:** só por teste automatizado. **Mesma manhã, com o ok do dono:** `atendimento.serial` 4/4 (um teste esperava a URL exata da conversa e agora aceita o recorte junto, `?filtro=needs`) e a bateria paga do n8n 10/10 (1 pulado). Numa execução inteira do n8n conferida (telefone 5500, turno completo), a guarda `Telefone real? (envio)` rodou e nenhum nó de envio da Evolution rodou; as demais execuções da bateria não foram abertas uma a uma. Índices depois: `chat_messages` 672 kB, `conversations` 168 kB. Os três webhooks do n8n (`/api/agent`, `/api/inbound-media`, `by-instance`) passaram a conferir o que recebem contra um esquema em modo sombra: só registram a diferença, nunca recusam. **Passo 4 fechado na branch; falta o passo 5 (central, varredura de Zod nas 43 rotas ainda sem esquema, `lib/env.ts`), o merge e o deploy.**

**16/11/2026 (13h30, passo 5, a central):** a central (`/clientes` e o detalhe) foi para `features/central/` e entrou no padrão novo, sem mudar o que o servidor lê (D16: a página continua lendo a primeira página e a guarda continua no `adminDaPagina`). As abas do detalhe leem pelo cache (o `lembrar` saiu), a volta do foco relê, e gravar limite, ação da conta ou apagar deixa a central toda velha (menos o WhatsApp, que é lido ao vivo uma vez). A lista virou lista infinita do cache. Ficam na URL: busca e situação da lista, a aba do detalhe e os filtros das abas Uso de IA e Atendimento (recarregar, voltar e link compartilhado abrem a mesma visão). **Desvio para você ver:** trocar de aba substitui a entrada do histórico em vez de empilhar; empilhando, recarregar, trocar de aba e voltar mostrava a aba errada (o nuqs não relia a URL). Voltar sai do cliente para a lista, como era antes. A lista ganhou moldura própria no clique (`clientes/loading.tsx`). Os módulos puros da central ficaram em `lib/` (o `lib/admin.ts`, que Campanhas e os avisos de IA também usam, depende deles). Testes: preview da central 261 (o teste de picos que falhava na main passou), `central-clientes.auth` 14/14, orçamento 29 (B1 e B8 de `/clientes` dentro), teste novo `central-dados.design`.

**16/11/2026 (noite, `lib/env.ts`, fim do plano de dados):** com a lista da Vercel que o dono mandou (só os nomes), o `lib/env.ts` passou a ser o único lugar que lê `process.env` (`envDoServidor`, `envPublico`). A lista do que é obrigatório e os dois esquemas Zod ficam em `lib/env-conferir.ts`, só no servidor. Se faltar uma variável obrigatória em produção, o log registra o NOME, uma vez por instância, e o sistema sobe assim mesmo: cada rota continua respondendo como antes. O lint passou a reprovar `process.env` fora do `lib/env.ts` (o `NODE_ENV` ficou literal em 4 lugares, senão a tela leva código de desenvolvimento). Foram 45 leituras trocadas, sem mudar rota. ADR `2026-11-16-env-check-logs-never-blocks-boot.md`. B8 depois: login 232 kB, telas dos tenants 306 a 341, Clientes 330, **Campanhas 480, no limite do teto de 480**. O JS total do navegador até diminuiu 1,3 kB, mas o Turbopack passou a numerar os módulos com 6 dígitos em vez de 5 e cada pedaço ficou um pouco maior. Qualquer módulo novo pode estourar o teto de Campanhas. Verificação: tipos, lint sem erro, 57 unitários, build, orçamento 29 passaram (o B2 do `/painel` falhou uma vez sob carga e passou sozinho) e `sem-login` 988 passaram. A única falha foi o preview da fila de Campanhas, que depende da hora: depois da janela de envio do dia, os dados falsos ficam sem ninguém na fila. Não tem relação com a troca e passa de manhã. **Para você:** (1) a aba Project de Production NÃO tem `ASAAS_API_KEY`, `ASAAS_ENV` nem `ASAAS_WEBHOOK_TOKEN`; veja se estão na aba Shared. Se não estiverem, a cobrança em produção roda no sandbox e o pagamento dá erro. Por isso as três ficaram como opcionais até você confirmar. (2) `BETA_ABERTO` não faz mais nada e pode ser apagada na Vercel. (3) Continua valendo rodar `npm run test:e2e:login` fora do horário de atendimento antes do merge. Sem merge, sem deploy, sem push.

**16/11/2026 (13h45, passo 5 fechado na branch, fim do plano de dados menos o `lib/env.ts`):** varredura de Zod em todas as rotas que liam entrada à mão, um commit por área (equipe, agente e conhecimento, contatos, central, agenda e envio manual, e por último cobrança e cadastro). Nenhuma rota mudou o que aceita, o status ou a frase: o esquema decide só o que a rota decidia antes de ler o banco (o JSON, o modo, o plano, o cursor), e o resto continua no handler na mesma ordem. Diferenças: a resposta recusada ganhou `codigo: "entrada_invalida"` ao lado da mesma frase, e um corpo JSON `null` (que derrubava a rota com 500) agora recebe o 400 com a frase da rota. Cadastro (`/api/signup`, público) e a query do webhook do Apify entraram em modo sombra (só registram). O `npm run checar` passou a reprovar rota que lê corpo ou query sem esquema; as 14 rotas que não leem entrada nenhuma estão na lista de isentas com o motivo (`scripts/checagens.mjs`). ADR `2026-11-16-route-schema-sweep-keeps-sentences-and-order.md`. **Números do orçamento no fechamento:** B1 41 a 178 ms nas 10 rotas do menu (Pedidos 178, Clientes 41); B2 0 requisições nas 6 áreas migradas; B3 0; B4 nos testes de escrita concorrente (unitários e Campanhas); B8 login 231 kB, telas dos tenants 306 a 340 (teto 360), Clientes 329, Campanhas 479 e Nova busca 465 (teto 480: **Campanhas está a 1 kB do teto**); B10 só a guarda; B5 a B7 sem medida (decisão de 14/11); B9 nos logs da borda das 08h às 13h de hoje: p90 50 a 275 ms, p99 231 a 519 ms, nenhum 5xx (dentro da meta). Índices depois dos testes: `chat_messages` 672 kB para 216 kB de tabela (3,1 vezes), `conversations` 168 kB para 64 kB (2,6 vezes), abaixo do alerta de 5 vezes. **Para você decidir ou fazer:** (1) a lista de variáveis da Vercel para o `lib/env.ts` e a regra de lint de `process.env`; (2) a suíte logada completa NÃO rodou: era horário de atendimento, rodei só os arquivos das rotas tocadas (Clientes 14/14; agente, conexão, fluxos principais, montagem, rotas, agenda e atendente: 21 passaram, 8 pulados porque a conta de atendente de teste não está no `.env.e2e.local`); rodar `npm run test:e2e:login` fora do horário antes do merge; (3) na central, trocar de aba agora substitui a entrada do histórico (voltar sai do cliente), por causa do problema do nuqs depois de recarregar; (4) os módulos puros da central ficaram em `lib/`; (5) os esquemas das rotas com conferência que depende do banco ficaram finos de propósito, apertar é mudança de comportamento. O esquema do Asaas continua em sombra até 21/11. Sem merge, sem deploy, sem push.

**16/11/2026 (23h51, plano de dados EM PRODUÇÃO):** merge `02a62cd` (`--no-ff` da `claude/gallant-albattani-6a26aa`, 49 commits) e push da main às 23h50; a Vercel serviu o build novo às 23h51 e o `/login` responde 200. Tudo rodou fora do horário de atendimento (23h20 em diante; as empresas atendem das 08h às 18h). **Portões:** migrações conferidas com `list_migrations`: as cinco de 16/11 batem. Há duas diferenças antigas, de antes da branch e iguais na main: `20261030043000_prospeccao_cron_job.sql` não está no registro do banco, mas o job `prospeccao_tick_5m` existe e está ativo (foi aplicado por fora), e `20261106172235_uai_qual_casa_votos_config` está no banco sem arquivo (é do outro projeto, o das tabelas `uqc`). Conferência: tipos, lint (0 erros, 10 avisos legados), `checar` 0 erro, 57 unitários, build. Orçamento: B1 75 a 102 ms nas 10 rotas do menu; B8 login 232 kB, telas dos tenants 306 a 341 (teto 360), Clientes 330, **Campanhas 480 (no teto de 480, passa)** e Nova busca 466. O B2 de `/painel` caiu duas vezes na suíte (3 pedidos de `/api/fotos` na volta) e passou sozinho. Sem login: 988 passaram, a única falha é a fila de Campanhas depois da janela de envio (conhecida); antes foi preciso apagar o `.next/dev` velho da worktree, que ainda apontava para um `instrumentation.ts` removido. Revisão do diff `75c2276..HEAD` (passos 4 e 5): nenhum achado de correção em cobrança, cadastro, envio ou atendimento; sete menores, não corrigidos: a lista da central relê todas as páginas carregadas na volta do foco; `situacao` conferida duas vezes em `/api/admin/empresas`; `lerConsulta` pega o ÚLTIMO valor de uma chave repetida (antes, o primeiro); `conferirAmbiente` também roda e registra no build da Vercel; o "corpo opcional vira `{}`" repetido em dois esquemas fora de `lib/esquema.ts`; uma `transform` que não faz nada em `corpoDoApagar`; o esquema em sombra do cadastro é frouxo demais para provar que dá para passar a recusar. Bateria do n8n antes do merge: 7 de 8 (caiu "conversa marcada é agendar", a mesma de 14/11, que fala com o cérebro de produção). Com login completa: 93 passaram, 0 falharam, 8 pulados (conta de atendente fora do `.env.e2e.local`). Índices depois da suíte: `chat_messages` 1696 kB para 232 kB de tabela (7,3 vezes) e `conversations` 656 kB para 64 kB (10,3 vezes), **acima do alerta de 5 vezes; o reindex é do dono, não foi feito**. Na main foi preciso `npm ci` (faltavam nuqs, vitest e as outras dependências novas); depois, tipos e build passaram. Bateria do n8n depois do deploy: 7 de 8, a mesma falha, nenhum caso novo. Execuções 5977, 5978, 5979 e 5989 (turno completo, 5500...): a guarda "Telefone real? (envio)" rodou e desviou, nenhum nó da Evolution rodou. **Não conferido:** os logs da Vercel (`[sombra]` e variável obrigatória faltando), porque o navegador do app não tem sessão na Vercel. **Para você:** (1) os logs da Vercel dos primeiros minutos depois das 23h51; (2) o reindex dos dois índices; (3) ver se `ASAAS_API_KEY`, `ASAAS_ENV` e `ASAAS_WEBHOOK_TOKEN` estão na aba Shared, e apagar `BETA_ABERTO`.

**12/11/2026 (campanhas):** o pacote da Campanha Lajinha está em produção (merge `7e05f55`; ADR
`2026-11-11-campaign-lock-phrases-clean-names-and-sent-text.md`): trava do robô ampliada, nome limpo,
`{saudacao}`, linha de saída nova, frases de parada novas, texto exato gravado no envio. O prompt da
OBS foi publicado com o exemplo do golpe novo (15.830 caracteres; a bancada e as regras salvas
voltaram a passar). "Campanha Lajinha primeira" está pausada; o dono cria a "Lajinha segunda" com a
mesma lista. Pendentes: tirar o fallback `prospeccao_texto_antigo` de `prospeccao_registrar_envio`
quando nenhum cron antigo puder mais chamar sem `p_texto`; decisões do dono sobre "retornarei" rápido
de uma pessoa travar e sobre "não faz sentido" no meio da conversa parar a campanha. No ensaio, o Tony
responde "Não faz sentido pra gente" agradecendo, sem confirmar que não manda mais.

O plano inteiro está em `docs/proximos-passos.md`, seção **"Plano da demo"**. O grupo que exigia o
dono na sala **fechou em 17/09/2026** (ver a seção 3).

✅ **Fechados na mesma sessão de 17/09:**

- **Persona montada na leitura.** `personaDoTenant` em `lib/agent-turn.ts`: `buildPersona` no
  guiado, `buildAdvancedPersona` no avançado, queda para `clients.persona` se falhar. O n8n não foi
  tocado. Provado contra o banco: a OBS troca a seção ANTI-MANIPULAÇÃO antiga pela nova sem ninguém
  salvar nada.
- **Permissões do atendente.** Projeto `atendente` (`*.att.spec.ts`), quatro provas, com a sessão
  que o `auth.setup.ts` passou a gravar. Fechou os buracos declarados em `pipeline.auth.spec.ts` e
  `montagem.auth.spec.ts`.
- **Os três testes que a troca do tenant quebrou.** Não eram bug: assumiam modo guiado e um telefone
  escrito no arquivo.

⚠️ **A faxina dos testes de design foi INVESTIGADA e o plano não se sustentou (18/09/2026).** A
sobreposição real é de uma meia dúzia de asserções em 123 testes. O resto não é duplicata: os testes
de `/design` rodam com **dado falso feito para criar situações que o dado real não tem** (volume
caindo, dia sem movimento, amostra pequena, soma de barras maior que zero). Apagar não removeria
redundância, removeria cobertura, e em dois casos o teste de design é o MAIS FORTE dos dois: na tela
real a soma das barras compara 1 com 1 hoje.

O que sobrou de verdadeiro do item foi feito: a regra de **segmento único** (nenhum texto fixo diz
consulta, paciente ou agendamento) passou a valer também contra a tela REAL, que é onde o texto do
tenant se mistura ao texto fixo e onde o vazamento aconteceria. As outras quatro regras já valiam
nos dois lugares.

**Sobra do plano:** `/simplify` no código (não nos testes), quando o dono quiser.

⚠️ **Duas coisas dependem do dono antes do próximo deploy:**

- **Os commits de 17/09 estão LOCAIS.** A montagem na leitura só vale no WhatsApp depois do deploy, e
  é ela que leva a regra nova de anti-manipulação para a OBS.
- **O portão `npm run test:e2e:ia` não foi rodado** nesta sessão. Ele custa 12 chamadas pagas, e a
  mudança da persona é exatamente o caso que ele existe para cobrir.

⚠️ `e2e/publico.design.spec.ts` **não é** teste de design, apesar do nome: testa `/cadastro`,
`/login` e `/recuperar-senha`, e um caso é de segurança. Não apagar na faxina. As rotas `/design`
não custam nada em produção (`proxy.ts` bloqueia); o custo é manutenção.

## 5. O que está em aberto e depende do dono

Os cinco achados medidos estão em `docs/proximos-passos.md`, na seção "Achados medidos entre 31/08 e
07/09/2026". Em uma linha cada:

- **A1** Trocar de conversa custa ~0,9s, quase tudo viagem de rede em série. **Pergunta em aberto: a
  lentidão aparece no site publicado ou só em `npm run dev`?**
- **A2** Usuário em dois tenants cai num deles por acaso (`getMyClient` usa `limit(1)` sem `order`).
- **A3** Os e-mails do Supabase Auth dizem "DeskCRM" e o assunto está em inglês. O texto não está no
  repositório, e falta decidir qual nome usar.
  **Texto novo pronto em `docs/emails-supabase.md` (11/09/2026), sem nome de produto; aplicar no painel do
  Supabase é do dono.**
- ✅ **A4 resolvido em 17/09/2026.** O fixture existe: tenant OBS, atendente `franckantonny@gmail.com`,
  variáveis `E2E_ATTENDANT_EMAIL` e `E2E_ATTENDANT_PASSWORD` no `.env.e2e.local`. Faltam os três testes.
- **A5** A conta "testesnovo" está com o teste vencido.

Além desses: **mobile** é a única pendência aberta do design system
(`docs/design-system/pendencias.md`, item 12), e é cara de ignorar porque boa parte do público-alvo
não tem computador.

## 6. As quatro coisas que um agente novo erra se ninguém contar

1. **"Cliente" é ambíguo neste schema.** `clients` é o TENANT (a empresa que usa o CRM);
   `dados_cliente` são os CONTATOS (o cliente do seu cliente). Trocar os dois é o erro mais caro.
2. **Escrita de teste só no tenant de teste**, que é a OBS (no banco, "OBM": são o mesmo, confirmado
   pelo dono em 30/09/2026). A Loja Teste não existe mais.
3. **Nunca usar travessão** (`—` ou `–`) em texto visível nem em prompt gerado. Vale para UI,
   `buildPersona`, mensagem de erro, documentação e commit.
4. **Nunca modificar ou ativar workflow do n8n sem confirmação explícita**: é produção.

## 7. Para um chat SEM acesso ao repositório

O briefing antigo de revisão (`Desktop/briefing-revisao-projeto.md`, 04/09) foi para a Lixeira em
26/09/2026 por estar desatualizado. Para uma revisão de fora, gerar um novo a partir do `CLAUDE.md`,
mantendo as etiquetas `[FEITO]`, `[DECIDIDO]`, `[IDEIA]` e `[VETADO]`.

O design system como HTML autônomo (abre por `file://`) se regera com `npm run design:export`.

## Status carried over from the old CLAUDE.md (01/10/2026)

The old 1236-line CLAUDE.md was split into `.claude/rules/` (rules) and `docs/adr/` (the why). These are the status notes that were neither rule nor decision.

- Beta MVP six steps state: (1) dashboard done, (2) agent steps done, (3) 4 gaps done, (4) design and mobile, (5) apply design, (6) tests. Billing parked. Phases 1, 2, 3, 3.5 summary (multi-login, RAG, pipeline, guardrail; B-6 removed; `msg1 | msg2` debt postponed).
- Test counts: login suite 41 passing none skipped (29/09), no-login plus mobile 286, `ia` 12/12 (26/09). Known intermittents.
- OBM persona recompiled 22/08 (10,494 -> 11,452 chars, md5 `0efa85000852f92b75140562127b3544`, backup `public._persona_backup_20260822`); OBS prompt backup `Desktop/prompt-avancado-OBS-2026-09-30.md`; OBS stays advanced. `LIMITS.persona` timeline 12,000 -> 14,000 (29/09) -> 16,000 (30/09).
- Pending owner decisions: tightening `stage_source`/`pending_instruction` writes; QR auto-generation on opening step 4; pairing-code connection not proven with a real number; real-voice transcription never proven (bench).
- n8n re-export status after 30/09 and 01/10 live edits.
- Preview URLs: `/design/montagem?passo=conectar&conectado=1[&avisos=1]`, `/design?handoff=aberto|resolvido`.
- Feedback: nobody is notified when a report arrives (accepted limitation).
- Free beta of 5 to 10 testers; `account_type` marked by hand.
- Plan docs: `docs/plano-avisos.md`, `plano-pedidos.md`, `plano-fechar-p0.md`, `plano-clientes.md`, `plano-carregamento.md`.

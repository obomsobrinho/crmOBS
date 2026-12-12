# Relatório: cobrança do Atenda no sandbox do Asaas (02/12/2026)

> Brief: `segundo cerebro/assets/atenda/cobranca-2026-12-02/brief.md`. Código no `main` `31305a7`, sem nenhuma alteração. Servidor local (`npm run dev`, porta 3001) contra o banco de produção, só na empresa "testes franck novo" (`79d544eb-4817-43c6-bb9a-9a685a611496`). Executado em 02/12/2026 entre 18:50 e 19:00 (horário de São Paulo). Nada foi para produção: nenhuma variável da Vercel, nenhum deploy, nenhum commit, `ASAAS_ENV` continuou `sandbox`.
>
> Capturas e payloads enviados: `AppData/Roaming/Claude/side-session-notes/local_4b6f3186-aa0d-4062-98bd-122fffb2049e/cobranca-sandbox-evidencias/` (fora do repo).

## Resumo

| Passo | Resultado |
|---|---|
| 1. Teste vencido bloqueia | Passou (pipeline e painel redirecionam, não ficam em modo leitura) |
| 2. Assinar não libera | Passou |
| 3. Pagar libera | Passou (webhook por reenvio, sem túnel) |
| 4. Reenvio idempotente | Passou |
| 5. Atraso vira carência | Passou (evento simulado com a cobrança real) |
| 6. Fim da carência bloqueia | Passou |
| 7. Pagar o atraso libera | Passou no estado; a tela leva à fatura errada (B1, B2) |
| 8. Troca e cancelamento | Passou no pedido; cobranças pendentes não mudam de valor (B3); conta cancelada reativa com evento tardio (B4, grave) |
| 9. Token errado e vitalício | Passou |

Empresa de teste devolvida ao estado inicial (conferido coluna a coluna). Assinatura do sandbox removida.

## Estado inicial da empresa de teste (anotado antes de tudo)

| Coluna | Valor |
|---|---|
| subscription_status | trialing |
| trial_ends_at | 2026-10-31 00:59:08.223+00 |
| grace_until | null |
| billing_provider, billing_customer_id, billing_subscription_id, billing_seats, billing_plan | null |
| billing_updated_at | 2026-10-24 00:59:11.403139+00 |
| vitalicio_desde, bloqueado_em, desativada_em | null |
| onboarding_tested_at | null |
| billing_events (tabela inteira) | 0 linhas |

Dono: um usuário só, papel `dono`, só nesta empresa. Login feito por link mágico gerado pela API admin do Supabase (sem e-mail enviado, sem senha).

## Como o webhook foi testado (plano B) e o que isso não prova

- Nenhuma ferramenta de túnel instalada (cloudflared, ngrok, localtunnel: ausentes). Não instalei nada. O túnel ficou **pendente**.
- O sandbox tem UM webhook cadastrado ("Assinatura CRM"): URL `https://crm-obs.vercel.app/api/billing/webhook`, **`enabled: false`**, com token (`hasAuthToken: true`), envio `SEQUENTIALLY`, eventos `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`. Não mexi nele (é configuração da conta). Como está desligado, o sandbox não gerou envio nenhum para eu copiar do painel.
- Plano B usado: busquei o objeto REAL do pagamento no sandbox (`GET /v3/payments/{id}`) e o mandei ao `localhost:3001/api/billing/webhook` dentro do envelope documentado pelo Asaas (`id`, `event`, `dateCreated`, `account`, `payment`), com o `ASAAS_WEBHOOK_TOKEN` do `.env.local` no cabeçalho `asaas-access-token`. Os ids de evento começam com `evt_replay_` para ficar claro no banco que são reenvios do teste.
- O que isso NÃO prova: que o Asaas entrega no nosso endereço, com o nosso token, e que o `id` de evento real dele se comporta como o meu. Isso só o primeiro evento real (ou um túnel) prova.

## Passo 1: conta em teste vencido. PASSOU (com uma diferença do brief)

- `/pipeline`, `/painel` e `/agente`: **não abrem em modo leitura**, redirecionam para `/assinatura` (a guarda `GuardaDaTela ativa` no navegador para pipeline e painel; `requireActiveTenant` no servidor para agente). É o comportamento que a regra `billing.md` descreve; o brief dizia "modo leitura", a tela real é o redirecionamento.
- `/inbox`: abre, com a faixa "Modo leitura: Seu teste gratuito terminou..." e o botão "Regularizar" (captura `p1-inbox-modo-leitura.png`).
- `/assinatura`: abre, título "Acesso pausado", estado "Teste gratuito", teste terminou em 30 de outubro de 2026.
- `POST /api/send`: **402** `{"error":"Seu teste gratuito terminou. Escolha um plano para voltar a atender."}`.
- `processTurn` pela bancada (`POST /api/playground`): 200, `messages: []`, `diagnostics.subscriptionBlocked: true`, latência 102 ms, sem modelo. Linha em `agent_turns` id 6123: `dry_run true`, `silenced 'assinatura'`, `messages_sent 0`, `model null`.
- Efeito colateral achado: a bancada gravou `clients.onboarding_tested_at` (era null) mesmo com o turno silenciado. Ver B9.

## Passo 2: assinar pelo `/assinatura` (Essencial). PASSOU

- Tela: plano Essencial, CPF de teste gerado (válido, fictício), e-mail de cobrança trocado por `teste-cobranca-sandbox@example.com` (a tela vem preenchida com o e-mail de login do dono). "Ir para o pagamento" levou direto à fatura do sandbox (`https://sandbox.asaas.com/i/0_tajtd7wgcmywgx`).
- Sandbox: cliente `cus_000010226254` (nome "testes franck novo", `externalReference` = id da empresa), assinatura `sub_6xit5ti2iswqy77z` (R$ 197, MONTHLY, `billingType UNDEFINED`, próxima em 2027-01-02), cobrança `pay_0_tajtd7wgcmywgx` PENDING, vencimento 2026-12-02.
- Banco: `billing_provider asaas`, `billing_customer_id cus_000010226254`, `billing_subscription_id sub_6xit5ti2iswqy77z`, `billing_plan essencial`, `billing_updated_at 2026-12-02 21:52:06`. `subscription_status` continuou `trialing` e `trial_ends_at` continuou vencido, ou seja, **a conta seguiu bloqueada** (assinar não é pagar).
- Achado na fatura: o vendedor aparece como pessoa física, com o nome, o CPF, o e-mail, o celular mascarado e a cidade do Franck (é a conta do sandbox). Ver pergunta P1.

## Passo 3: pagar com cartão de teste. PASSOU (webhook pelo plano B)

- Fatura do sandbox, "Cartão de Crédito", Visa de teste `4539 6560 4839 2220` (tabela de aprovação da documentação atual do Asaas), titular fictício. Fatura ficou paga (captura `p3-fatura-paga.png`).
- Sandbox: `pay_0_tajtd7wgcmywgx` `status CONFIRMED`, `billingType CREDIT_CARD`, `confirmedDate 2026-12-02`, `creditDate 2027-01-04` (o `PAYMENT_RECEIVED` do cartão só vem ~32 dias depois, pela documentação).
- Webhook (plano B, `PAYMENT_CONFIRMED`): `200 {"received":true}`. `billing_events` id 22: `event PAYMENT_CONFIRMED`, `client_id` da empresa de teste, `processed_at 2026-12-02 21:53:48`, `error null`.
- Banco: `subscription_status active`, `trial_ends_at null`, `grace_until null`.
- Telas: `/pipeline` abre sem redirecionar e sem a faixa de modo leitura (captura `p3-pipeline-liberado.png`); `/assinatura` mostra "Assinatura ativa", "Essencial, R$ 197 por mês", "0 de 1 incluído", com Trocar de plano e Cancelar assinatura.
- `POST /api/send`: passou do gate (antes 402). Mandei corpo vazio de propósito para não disparar mensagem: `400 "cliente sem instância WhatsApp conectada"`.

## Passo 4: reenvio do mesmo evento. PASSOU

- Mesmo `id` de evento: `200 {"received":true,"duplicado":true}`. `billing_events` continuou com 1 linha; `billing_updated_at` da empresa não mudou (21:53:48.764).

## O que o sandbox fez depois do primeiro pagamento por cartão (importante para os passos seguintes)

- A assinatura `sub_6xit5ti2iswqy77z` passou de `billingType UNDEFINED` para **`CREDIT_CARD`**, com o cartão salvo (`creditCardToken`). As próximas cobranças viram cobrança automática no cartão; a fatura de janeiro só oferecia "Cartão de Crédito" e "Cartão de Débito" (sumiram Pix e boleto).
- Apareceram 3 cobranças futuras PENDING, todas criadas em 02/12: jan (`pay_0_utodrelsl8bmkr`, 2027-01-02), fev (`pay_0_hz94l5ipyz0xb7`) e mar (`pay_0_ufnzy8vmek8hee`); `nextDueDate` da assinatura foi para 2027-04-02. Eu chamei o "gerar carnê" (`GET /subscriptions/{id}/paymentBook?month=1&year=2027`) para criar a de janeiro e ele respondeu 400 "Nenhuma cobrança encontrada"; não sei afirmar se as três vieram dessa chamada ou da geração antecipada do próprio Asaas.

## Passo 5: atraso. PASSOU (evento pelo plano B)

- No sandbox não dá para vencer uma cobrança sem esperar a data. Mandei `PAYMENT_OVERDUE` com o objeto real da cobrança de janeiro (`pay_0_utodrelsl8bmkr`), trocando só `status` para `OVERDUE`.
- Resposta `200 {"received":true}`; `billing_events` id 24 processado, `error null`.
- Banco: `subscription_status past_due`, `grace_until 2026-12-07 21:55:15.9+00` (5 dias exatos depois do evento).
- Tela: faixa "Há um pagamento em atraso. Regularize em 5 dias para não perder o acesso." com "Ver assinatura" (captura `p5-carencia.png`); `/painel` e `/inbox` abrem; `/api/send` passa do gate (400 de validação, não 402).

## Passo 6: fim da carência. PASSOU

- Ajuste manual só na empresa de teste: `grace_until` de `2026-12-07 21:55:15.9+00` para `2026-12-02 20:55:37.906843+00` (uma hora no passado).
- `/pipeline` redireciona para `/assinatura`: "Acesso pausado", "Encontramos um pagamento em atraso. Regularize para voltar a usar o atendimento.", estado "Pagamento em atraso", "Acesso liberado até 02 de dezembro de 2026" (captura `p6-atrasado-bloqueado.png`).
- `POST /api/send`: **402** com a mesma frase. Bancada: 200, 0 mensagens, `subscriptionBlocked: true`.
- **Achado (B2):** a tela do atrasado não tem "pagar a fatura em atraso". O único botão que leva ao Asaas é "Trocar para este plano" com o plano atual marcado, e ele leva à fatura errada (ver passo 7).

## Passo 7: liberação. PASSOU no estado, FALHOU no caminho da tela

- Clicar o caminho da tela (`POST /api/billing/subscribe {plan: "essencial"}` com a assinatura existente) respondeu `200 {"trocaDePlano":true,"invoiceUrl":"https://sandbox.asaas.com/i/0_ufnzy8vmek8hee"}`: essa é a cobrança de **março/2027**, não a de janeiro em atraso. Ver bug B1.
- Paguei a de janeiro direto pela fatura dela (como faria quem recebeu o e-mail do Asaas), Visa de teste. Sandbox: `pay_0_utodrelsl8bmkr` `CONFIRMED`, `CREDIT_CARD`.
- Evento (plano B): `PAYMENT_RECEIVED` com o objeto real, `status` trocado para `RECEIVED` (no cartão o real agora seria `PAYMENT_CONFIRMED`; o `RECEIVED` só vem ~32 dias depois, então este reenvio prova o outro ramo do mapa). `200`, `billing_events` id 25 processado sem erro.
- Banco: `subscription_status active`, `grace_until null`. `/pipeline` abre, `/api/send` passa do gate.

## Passo 8: troca de plano e cancelamento. PASSOU no que o brief pede, com dois bugs

Troca (tela `/assinatura`, Profissional, "Trocar para este plano"):
- Sandbox: **uma assinatura só** para o cliente (`GET /subscriptions?customer=...` = 1), `sub_6xit5ti2iswqy77z` com `value 347`, descrição "Plano Profissional". Banco: `billing_plan profissional`, mesmo `billing_subscription_id`. Tela: "Profissional, R$ 347 por mês", "0 de 3 incluídos".
- **Bug B3:** as cobranças já geradas e pendentes (fev e mar) ficaram em **R$ 197, "Plano Essencial"**. O PUT não manda `updatePendingPayments: true` (campo documentado no `PUT /v3/subscriptions/{id}`). Quem sobe de plano usa o Profissional e paga Essencial nas cobranças já geradas; quem desce paga o plano maior nelas.
- **Bug B1 de novo:** depois de trocar, a tela mandou a pessoa para a fatura de **março/2027, R$ 197** (`openPayment` pega a primeira PENDING da lista, que vem da mais nova para a mais antiga).

Cancelamento (tela, "Cancelar assinatura", motivo digitado, "Confirmar cancelamento"):
- Sandbox: assinatura `deleted: true`, `status INACTIVE`; as cobranças pendentes de fev e mar foram removidas (`deleted: true`); as pagas (dez, jan) ficaram.
- Banco: `subscription_status canceled`, `billing_subscription_id null`, `billing_customer_id` mantido (reaproveitado se voltar), `billing_plan profissional` mantido.
- Motivo: `billing_events` id 26, `event CANCELAMENTO_PELO_CLIENTE`, `payload {"plano":"profissional","motivo":"teste de cancelamento no sandbox (relatorio 02/12)"}`, `processed_at` preenchido.
- O que a tela mostra para a conta cancelada: título "Acesso pausado", "Sua assinatura foi cancelada. Assine de novo para voltar a atender.", estado "Assinatura cancelada", plano "Profissional, R$ 347 por mês" (o último), lista "Escolher plano" com o Profissional marcado "atual", e de novo os campos CPF/CNPJ e e-mail com "Ir para o pagamento". O texto da confirmação avisa antes: "A cobrança para. Suas conversas e configurações continuam salvas, e a conta fica em modo leitura." O modo leitura é imediato, mesmo com janeiro já pago (pergunta P3).
- `PAYMENT_DELETED` da cobrança de fev (plano B): registrado (id 27), `error null`, estado continuou `canceled`. Correto.
- **Bug B4 (grave):** com a conta já cancelada, mandei o `PAYMENT_RECEIVED` da cobrança de dezembro, que é o evento que o Asaas manda ~32 dias depois de um pagamento por cartão (`creditDate 2027-01-04`). Resultado: `subscription_status active`, `billing_subscription_id null` (billing_events id 28). A conta cancelada voltou a ter acesso pleno, sem assinatura, e nenhum evento futuro a derruba.

## Passo 9: token errado e vitalício. PASSOU

- Token errado no `asaas-access-token`: `401 {"error":"não autorizado"}`. Sem o cabeçalho: `401`. Nenhum dos dois gravou linha.
- Empresa vitalícia, simulada com payload (sem criar assinatura para ela): `externalReference` = id da OBS, `customer` e `subscription` inventados (`*_simulado_vitalicio`). `200 {"received":true}`; `billing_events` id 29, `client_id` da OBS, `error "ignorado: cliente vitalicio"`, `processed_at` preenchido. OBS continuou `trialing`, `billing_updated_at 2026-10-17 15:17:56` (não mudou), vitalício desde 2026-12-01.

## Estado final (devolução)

- `clients` da empresa de teste, conferido pelo `returning` do UPDATE: `trialing`, `trial_ends_at 2026-10-31 00:59:08.223+00`, `grace_until`, `billing_provider`, `billing_customer_id`, `billing_subscription_id`, `billing_seats`, `billing_plan` nulos, `billing_updated_at 2026-10-24 00:59:11.403139+00`, as três marcas nulas, `onboarding_tested_at` nulo (a bancada tinha gravado). Igual ao início.
- Sandbox: assinatura `sub_6xit5ti2iswqy77z` `deleted: true`, `INACTIVE` (cancelada pela própria tela). O cliente `cus_000010226254` continua no sandbox (o brief não pede apagar; não atrapalha produção porque o banco não aponta mais para ele).
- Ficaram no banco, de propósito (regra 4 do brief):
  - `billing_events` ids 22, 24, 25, 26, 27, 28 (empresa de teste) e 29 (OBS, `ignorado: cliente vitalicio`). Os ids de evento `evt_replay_*` marcam os reenvios do teste. O id 23 não existe: foi o reenvio duplicado do passo 4, que bateu no UNIQUE e só consumiu a sequência.
  - `agent_turns` ids 6123 e 6124 (bancada, `dry_run true`, `silenced assinatura`).
- Sessão de teste encerrada ("Sair"). O link de login foi gerado pela API admin do Supabase, sem e-mail.
- Encontrado no sandbox e NÃO mexido: uma assinatura antiga `sub_mfqnbb8h3tzcpphz` (R$ 347, ACTIVE, criada em 23/09/2026, cliente "testesnovo", `externalReference` de uma empresa que não existe mais no banco). Lixo de teste antigo; dá para apagar no painel do sandbox quando quiser.

## Bugs achados, com correção proposta (nada aplicado)

**B4. Conta cancelada (ou em atraso) volta a `active` com evento de cobrança antiga. GRAVE.**
- Prova: passo 8. Conta `canceled`, sem assinatura; `PAYMENT_RECEIVED` da cobrança de dezembro (o que o Asaas manda ~32 dias depois de pagar por cartão) deixou a conta `active` para sempre.
- Causa: `app/api/billing/webhook/route.ts` acha o tenant pela assinatura, depois pelo cliente, depois pelo `externalReference`, e aplica `atualizacaoDoEvento` sem perguntar de QUAL cobrança o evento fala. O mesmo furo, por raciocínio sobre o código (não testado): conta em atraso por janeiro recebe o `RECEIVED` tardio de dezembro e vira `active` sem ter pago janeiro.
- Correção proposta: o evento vira só o gatilho, e o estado sai do Asaas. Ao receber um evento de um tenant com assinatura, ler `GET /subscriptions/{id}` e `GET /subscriptions/{id}/payments` e derivar: assinatura removida ou inexistente nunca vira `active`; existe cobrança `OVERDUE` vira `past_due` (mantendo o `grace_until` que já corria); senão `active`. Versão mínima se preferir não chamar o Asaas no webhook: só aplicar evento cujo `payment.subscription` seja igual ao `billing_subscription_id` atual do tenant, e não aplicar `CONFIRMED`/`RECEIVED` quando o tenant está `past_due` por outra cobrança. O mapa continua em `atualizacaoDoEvento` (`lib/billing.ts`); a checagem de "qual cobrança" entra como argumento puro, para ter teste.

**B1. "Ir para o pagamento" leva à cobrança errada.**
- Prova: passo 7 e passo 8. Com cobranças de jan (em atraso), fev e mar geradas, a rota devolveu a fatura de março/2027.
- Causa: `openPayment` (`lib/asaas.ts`) pega a primeira `PENDING` ou `OVERDUE` da lista, e a lista vem da mais nova para a mais antiga.
- Correção: preferir `OVERDUE`; senão a `PENDING` de menor `dueDate`. Uma linha de ordenação.

**B2. A tela do atrasado não tem "pagar a fatura em aberto".**
- Prova: passo 6. Só existe "Trocar para este plano" (com o plano atual marcado) e "Cancelar assinatura".
- Correção: em `past_due` (carência ou bloqueado), mostrar "Pagar a fatura em aberto" que chama uma rota nova só de leitura (devolve o `invoiceUrl` de `openPayment` corrigido), sem passar pelo PUT de troca de plano. O texto exato é decisão sua.

**B3. Troca de plano não muda as cobranças já geradas.**
- Prova: passo 8. Assinatura em R$ 347, cobranças pendentes de fev e mar em R$ 197 "Plano Essencial".
- Causa: `updateSubscription` não manda `updatePendingPayments: true` (campo do `PUT /v3/subscriptions/{id}` na documentação).
- Correção: mandar `updatePendingPayments: true`. Se haverá pró-rata ou cobrança da diferença é a pergunta P3.

**B5. Sem URL de retorno depois de pagar.**
- A pessoa paga e fica na página do Asaas. O Asaas aceita `callback: { successUrl, autoRedirect }` na criação e no PUT da assinatura (vale para as cobranças geradas por ela). Correção: mandar `successUrl` para uma página do Atenda (ex.: `/assinatura?pago=1`, que diz "pagamento recebido, liberando em instantes" até o webhook chegar). Exige o domínio cadastrado na conta do Asaas (ver configuração).

**B6. Erro de configuração do gateway aparece para o cliente como "dado inválido".**
- Causa (código, não testado em produção): a rota converte qualquer 4xx do Asaas em 400 com a mensagem dele. Com chave errada ou desabilitada, o dono veria "A chave de API fornecida é inválida".
- Correção: 401 e 403 do Asaas viram 502 com frase nossa ("não conseguimos falar com o meio de pagamento, tente em alguns minutos") e log no servidor.

**B7. Vencimento calculado em UTC.**
- `hojeISO` usa `toISOString()`: quem assina depois das 21h de São Paulo ganha vencimento de amanhã. Correção: `diaIsoSP` (`lib/fuso.ts`), que é a regra do projeto para datas.

**B8. Pequenos, de tela (`/assinatura`).**
- Quem cancelou e volta tem que digitar CPF/CNPJ de novo, e a rota ignora o documento porque reaproveita o cliente do Asaas: pedir só quando não há `billing_customer_id`.
- "Pix, boleto ou cartão. Você escolhe na próxima tela." aparece mesmo quando a assinatura já virou só cartão.
- Conta bloqueada em `/assinatura` não tem link para `/inbox` (só "Sair"), embora o inbox fique aberto em modo leitura; a versão ativa tem "Voltar para as conversas".
- O e-mail de cobrança vem preenchido com o e-mail de login do dono (pode ser o que você quer; só registrando).

**B9. Bancada marca "testou" com turno silenciado.**
- `app/api/playground/route.ts` grava `onboarding_tested_at` depois de qualquer `processTurn` sem erro, inclusive o silencioso por assinatura. Correção: só marcar quando o turno não foi silenciado.

Achado lateral, fora de cobrança e não investigado: o menu da empresa de teste mostrou "WhatsApp conectado" com `evolution_instance` nulo.

## O que falta para `ASAAS_ENV=producao`

### Código (branch, depois de você decidir)
1. B4 (obrigatório antes de cobrar: é acesso grátis para sempre depois de cancelar).
2. B1 e B2 (sem isso, quem atrasa não acha a fatura pelo app).
3. B3 (depois da sua resposta à P3).
4. B5 (URL de retorno).
5. B6 e B7.
6. B8 e B9 (podem ir depois).

### Configuração (você faz)
1. Conta de produção do Asaas aprovada, com os dados comerciais certos (ver P1) e o domínio do Atenda em "Configurações da conta, Informações" (exigido para a URL de retorno).
2. Chave de API de produção gerada no painel de produção. Não ligar whitelist de IP (a Vercel não tem IP fixo).
3. Webhook na conta de PRODUÇÃO (sandbox e produção são contas separadas): URL `https://atendimento.obomsobrinho.com.br/api/billing/webhook`, token de autenticação novo e forte, API v3, envio sequencial, ativo, e-mail de aviso de falha. Eventos: ver resposta (c).
4. Vercel, ambiente Production: `ASAAS_ENV=producao`, `ASAAS_API_KEY` (crua, sem a contrabarra do `.env.local`), `ASAAS_WEBHOOK_TOKEN` (igual ao do painel). Variável nova só vale em deploy novo: redeploy depois de colar.
5. Ordem segura: variáveis e deploy ANTES de ligar o webhook no painel. Webhook ligado com a rota respondendo 500 ("não configurado", como hoje) penaliza a fila no Asaas (o cadastro tem `penalizedRequestsCount` e `interrupted`).
6. Conferir as notificações padrão e as taxas delas (resposta (b)).
7. Primeira cobrança real: acompanhar a linha em `billing_events` (`processed_at` preenchido, `error` nulo). É ela que prova o que o plano B não provou (entrega real, token, `id` real do evento).
8. Sandbox, para testes futuros: o webhook "Assinatura CRM" está desligado e aponta para `https://crm-obs.vercel.app/api/billing/webhook`. Para testar a entrega de verdade falta um túnel (nenhum instalado; não instalei nada, por instrução). Lembrete da doc: chave sem uso por 3 meses é desabilitada e por 6 meses expira.

### Respostas pedidas no brief
- **(a) Voltar ao Atenda depois de pagar: SIM.** Objeto `callback` (`successUrl`, `autoRedirect`) na criação de cobrança, link de pagamento e assinatura, e no `PUT` da assinatura (doc "Redirecionamento após o pagamento" e referência do `PUT /v3/subscriptions/{id}`). Com `autoRedirect: true` o redirecionamento é automático nas formas de confirmação imediata (Pix, cartão de crédito, débito); senão aparece o botão "Ir para o site". A URL precisa ser do domínio cadastrado na conta. A doc avisa: o retorno não confirma pagamento, quem confirma é o webhook (o código já faz assim). Hoje o código não manda `callback` (B5).
- **(b) Notificações ao cliente final.** Pela doc "Notificações padrões", todo cliente novo ganha: cobrança criada (não vale para cobrança gerada por assinatura), 10 dias antes do vencimento, no vencimento, linha digitável no vencimento, cobrança recebida, cobrança vencida e 7 dias depois do vencimento, cobrança atualizada; canais padrão e-mail e SMS (vencida também por ligação de robô), WhatsApp desligado em todas. No cliente criado pelo Atenda no sandbox, `GET /customers/{id}/notifications` mostrou **só e-mail ligado** (SMS, WhatsApp e voz desligados), provavelmente porque a rota não manda telefone. Custo: a doc diz que "taxas são aplicadas no envio de notificações de cobrança" e manda ver os valores em "Minha conta, Taxas"; a doc não traz os números, então não afirmo quais canais custam nem quanto. Dá para desligar tudo de um cliente com `notificationDisabled: true` na criação, ou canal por canal.
- **(c) Eventos do webhook para o código atual:** `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED` (mudam estado) e `PAYMENT_DELETED` (só registra). São exatamente os cinco do webhook que já existe no sandbox. Outros eventos que o Asaas manda (`PAYMENT_CHARGEBACK_REQUESTED`, `PAYMENT_PARTIALLY_REFUNDED`, `PAYMENT_CREDIT_CARD_CAPTURE_REFUSED` etc.) caem no `default` e só seriam registrados; assiná-los é a pergunta P5.

## Perguntas para você (não decidi)

- **P1. Em nome de quem a fatura sai em produção?** A fatura do sandbox mostra como responsável o seu nome, o seu CPF, o seu e-mail, parte do seu celular e a sua cidade ("Esta cobrança é de responsabilidade única e exclusiva de..."). Em produção vai aparecer o titular da conta do Asaas de produção: pessoa física ou o CNPJ da OBS?
- **P2. Depois do primeiro pagamento por cartão, a assinatura vira só cartão** (cobrança automática no cartão salvo; Pix e boleto somem das próximas faturas). É o comportamento do Asaas. Fica assim?
- **P3. Troca de plano:** o valor novo vale já nas cobranças pendentes (`updatePendingPayments`) ou só na próxima gerada? Cobra diferença proporcional ao subir?
- **P4. Cancelamento:** hoje a conta vai para modo leitura na hora, mesmo com o mês pago (no teste, janeiro já estava pago). Fica assim ou o acesso vai até o fim do período pago?
- **P5. Eventos extras no webhook** (chargeback, estorno parcial, recusa de captura do cartão): assinar e tratar, ou deixar fora por enquanto?
- **P6. Notificações do Asaas ao seu cliente:** deixar o padrão (hoje sairia só e-mail), ligar SMS/WhatsApp (pagos) ou desligar e avisar pelo próprio Atenda?

## Decisões de 02/12 aplicadas (branch `claude/cobranca-correcoes`, sem push)

Commits: `56f1347` (P4), `aa46923` (P6), `a9e32e2` (P2, só textos), `ddcfc9c` (máscara). Nada aplicado em produção, nenhuma chamada ao Asaas (só a documentação, pelo MCP `asaas-docs`).

### P4. Cancelamento: acesso até o fim do período pago
- **De onde sai a data, sem inventar:** antes de remover a assinatura, a rota lê `GET /v3/subscriptions/{id}/payments` e pega a cobrança paga de maior `dueDate` (status `CONFIRMED`, `RECEIVED`, `RECEIVED_IN_CASH` ou `DUNNING_RECEIVED`, o enum da doc atual). Fim do período = esse vencimento mais um mês (a assinatura é sempre `MONTHLY`), à meia-noite de São Paulo. Dia 31 vira o último dia do mês seguinte. Regra pura: `fimDoPeriodoPago` (`lib/billing.ts`), com teste.
- **Onde fica guardado:** em `grace_until`, sem coluna nova. A coluna já quer dizer "acesso liberado até" (é o rótulo que `/assinatura` mostra no atraso), todo gate já a lê e, depois do cancelamento, o webhook não escreve mais na conta (B4: conta sem assinatura não aplica evento). Por isso **não há migração**. Se você preferir uma coluna própria (ex.: `paid_until`), a migração precisa entrar junto com a regeneração dos tipos e só funciona depois de aplicada; fica como opção, não fiz.
- **Regra:** `accessState` (fonte única) dá o tipo novo `cancelado_no_periodo` para `canceled` com `grace_until` no futuro: acesso pleno, aviso "Sua assinatura foi cancelada. O acesso continua por mais N dias." Depois da data, `cancelado` (modo leitura) como antes. Sem cobrança paga (cancelou sem pagar), bloqueia na hora. Se a leitura das cobranças falhar, nada é cancelado (502).
- Central: situação "Cancelado" com detalhe "acesso até o fim do período pago" (tom de aviso); Financeiro mostra "Cancelada, acesso pago até". O filtro "Cancelados" da lista (SQL por `subscription_status`) já pega os dois casos, sem mudança no SQL.
- Texto da confirmação: "A cobrança para. Você continua com acesso completo até o fim do período já pago; depois a conta fica em modo leitura. Suas conversas e configurações continuam salvas."
- Limites conhecidos: a lista do Asaas vem paginada (10 por página, a mais nova primeiro); a cobrança paga mais recente está na primeira página no uso normal. Estorno (`PAYMENT_REFUNDED`) depois de cancelar é ignorado pelo webhook, então o acesso vai até a data gravada.

### P6. Sem notificações do Asaas
- `createCustomer` manda `notificationDisabled: true` (campo do `POST /v3/customers`, "true para desabilitar o envio de notificações de cobrança"). Vale para clientes criados a partir de agora; quem já existe no Asaas (só sandbox hoje) fica como está. Quem cancela e volta reaproveita o cliente antigo.

### P2. Só Pix ou cartão: o que a API permite (NÃO mudei a assinatura)
- `POST /v3/subscriptions` aceita **um** `billingType`: `UNDEFINED`, `BOLETO`, `CREDIT_CARD` ou `PIX`. Não existe "Pix ou cartão". Com `UNDEFINED` (o atual) a fatura oferece Pix, boleto e cartão.
- Opções reais:
  1. **Manter `UNDEFINED`** e só não falar de boleto na tela (feito). O boleto continua aparecendo na página do Asaas.
  2. **`PIX`**: só Pix nas cobranças. Dá para combinar com Pix Automático (`pixAutomaticAuthorizationMode`: `DISABLED`, `OPTIONAL`, `REQUIRED`).
  3. **`CREDIT_CARD`**: só cartão, cobrança automática no vencimento.
  4. **Checkout do Asaas** (`POST /v3/checkouts`, `billingTypes` aceita `PIX` e `CREDIT_CARD` juntos, `chargeTypes: RECURRENT` cria a assinatura no fim). A doc de "Checkout com assinatura recorrente" só mostra o exemplo com cartão; não confirmei que `RECURRENT` aceita Pix. Muda o fluxo inteiro (a assinatura nasce depois do pagamento, eventos `CHECKOUT_PAID` e `SUBSCRIPTION_CREATED`). Só com sua decisão e um teste no sandbox.
  5. Talvez exista configuração da conta no painel que esconda o boleto da fatura; a doc da API não fala disso, não afirmo.
- Textos da tela: "Pix ou cartão. Você escolhe na próxima tela." e "Exigido para emitir a cobrança. Fica só com o meio de pagamento."

### Máscara de CPF/CNPJ
- `mascaraCpfCnpj` (`lib/format.ts`, com teste): até 11 dígitos `000.000.000-00`, de 12 a 14 `00.000.000/0000-00`; envia só os dígitos, como antes.

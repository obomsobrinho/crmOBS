// The Privacy Policy page text (/privacidade), the ONE place it lives. Markdown subset read
// by `lerDocumento` (features/legal/documento.ts). Copied verbatim from the owner's draft of
// 2026-12-02 (vault: assets/atenda/termos-privacidade-2026-12-02/politica-de-privacidade.md)
// without its draft notice. Text changes are the owner's: edit here and bump TERMOS_VERSAO
// (features/legal/versao.ts) when the change must be accepted again.
export const POLITICA_DE_PRIVACIDADE = `# Política de Privacidade do Atenda

**Última atualização:** (a confirmar, data da publicação)

O Atenda é um sistema de atendimento pelo WhatsApp, com respostas automáticas por inteligência artificial, oferecido pela **O Bom Sobrinho (OBS)**, razão social (a confirmar), CNPJ (a confirmar), endereço (a confirmar). Esta política explica quais dados pessoais o Atenda trata, para quê, com quem eles são compartilhados e quais são os seus direitos pela Lei Geral de Proteção de Dados (Lei 13.709/2018, "LGPD").

## 1. Dois papéis diferentes

O Atenda trata dados de dois grupos de pessoas, e o papel da OBS muda em cada um:

| Quem | Que dados | Papel da OBS |
|---|---|---|
| **Quem assina o Atenda** (a empresa cliente, o dono da conta e a equipe dele) | dados de cadastro, de acesso e de cobrança | **controladora**: a OBS decide como esses dados são usados |
| **Os clientes da empresa cliente** (as pessoas que conversam com ela pelo WhatsApp) | conversas, contatos, agenda, arquivos | **operadora**: a OBS trata esses dados em nome da empresa cliente, que é a controladora e responde por eles perante essas pessoas |

Se você conversou com uma empresa que usa o Atenda e quer exercer seus direitos sobre essas conversas, fale primeiro com essa empresa. A OBS ajuda a empresa a atender o seu pedido.

## 2. Dados de quem assina o Atenda

- **Cadastro:** nome da empresa e e-mail. A senha é criada por você num link enviado ao seu e-mail e nunca passa pelos servidores da OBS em texto aberto.
- **Equipe:** e-mail e papel (dono ou atendente) de quem você convida.
- **Cobrança:** nome, e-mail de cobrança e CPF ou CNPJ de quem paga. O CPF ou CNPJ vai direto ao Asaas, a empresa de pagamentos, e **não fica guardado no banco do Atenda**. Guardamos só o identificador da assinatura e os avisos de pagamento que o Asaas nos envia.
- **Segurança do cadastro:** endereço de IP e e-mail de cada tentativa de cadastro, guardados por 7 dias, para barrar abuso.
- **Opiniões que você envia pelo app:** a mensagem, a tela em que você estava e o navegador usado.
- **Uso da inteligência artificial:** quantidade de texto processada por resposta, para controlar o limite do seu plano. O conteúdo da conversa não entra nesse registro.

**Para quê:** criar e manter a sua conta, prestar o serviço contratado, cobrar, dar suporte, prevenir fraude e cumprir obrigações legais e fiscais. **Base legal:** execução do contrato (art. 7º, V), cumprimento de obrigação legal (art. 7º, II) e legítimo interesse para segurança e prevenção a fraude (art. 7º, IX).

## 3. Dados que o Atenda trata em nome da empresa cliente

- **Contatos:** telefone, nome do perfil do WhatsApp, nome de exibição, foto de perfil, e, se a empresa preencher, e-mail, data de nascimento e campos livres. O Atenda não tem campo de CPF de contato, por escolha.
- **Conversas:** o texto das mensagens recebidas e enviadas, áudios, imagens, vídeos e documentos trocados, e as anotações internas da equipe.
- **Áudios e imagens:** áudios são transcritos em texto e imagens são descritas em uma frase, para que o atendimento automático entenda o que chegou.
- **Agenda:** nome, telefone, horário, serviço e resumo de cada agendamento.
- **Resumos do atendimento:** resumo, etapa do funil, preferência de horário e pedidos de ajuda para a equipe, gerados a partir da conversa.
- **Base de conhecimento:** os documentos que a empresa cliente envia para o atendimento automático consultar.

A empresa cliente é quem decide quais dados coloca no Atenda e é responsável por ter uma base legal para tratá-los e por informar os seus próprios clientes. A OBS usa esses dados **somente** para prestar o serviço à empresa cliente, nunca para outro fim, e não os vende.

## 4. Com quem os dados são compartilhados

O Atenda depende de fornecedores para funcionar. Cada um recebe só o necessário:

| Fornecedor | Para quê | Onde |
|---|---|---|
| Supabase | banco de dados, login e armazenamento de arquivos | São Paulo, Brasil |
| Vercel | hospedagem do aplicativo | (a confirmar, região do projeto) |
| OpenAI | gerar as respostas automáticas, transcrever áudios, descrever imagens e indexar a base de conhecimento; recebe as mensagens recentes da conversa e trechos da base de conhecimento | Estados Unidos |
| Servidor próprio da OBS (Hostinger) | ligação com o WhatsApp e encaminhamento das mensagens | (a confirmar, país do servidor) |
| WhatsApp (Meta) | entrega das mensagens | conforme a política do WhatsApp |
| Asaas | cobrança da assinatura | Brasil |

Alguns desses fornecedores ficam fora do Brasil. Nesses casos a transferência internacional acontece para executar o contrato com você (art. 33, IX, da LGPD) e com fornecedores que adotam medidas de segurança compatíveis com a LGPD. (a confirmar com o advogado: cláusulas-padrão da ANPD)

Os dados também podem ser entregues a autoridades quando a lei ou uma ordem judicial exigir.

## 5. Cookies e armazenamento no navegador

O Atenda não usa cookies de publicidade nem ferramentas de análise de terceiros. Usa só o necessário para funcionar: o cookie de sessão do login, a preferência de tema claro ou escuro e rascunhos de mensagem guardados no seu próprio navegador.

## 6. Por quanto tempo os dados ficam guardados

- **Conta ativa:** enquanto a assinatura existir, os dados ficam guardados para o serviço funcionar.
- **Arquivos de mídia das conversas:** (a confirmar, D6: a regra decidida é 60 dias, ainda não está no sistema).
- **Tentativas de cadastro:** 7 dias.
- **Conta cancelada:** a conta fica em modo leitura e os dados continuam guardados por (a confirmar, D6), para o caso de você voltar. Depois disso, ou antes, a seu pedido, apagamos.
- **Exclusão da conta:** a pedido do dono da conta pelo e-mail abaixo. Antes de apagar, oferecemos uma cópia dos dados num arquivo. A exclusão remove conversas, contatos, arquivos, a conexão com o WhatsApp, os logins e a assinatura no Asaas. Ficam só os registros de pagamento, pelo prazo que a lei fiscal exige, e um registro de que a exclusão aconteceu, sem conteúdo.

## 7. Segurança

Cada empresa só enxerga os próprios dados: o isolamento é feito no próprio banco de dados, não só na tela. Os acessos passam por login com confirmação de e-mail, as integrações usam chaves secretas, e toda ação administrativa da OBS sobre uma conta fica registrada. Nenhum sistema é 100% imune a incidentes; se um incidente de segurança puder trazer risco relevante a você, avisaremos você e a ANPD como a lei manda.

## 8. Seus direitos

Pela LGPD (art. 18), você pode pedir: confirmação de que tratamos seus dados, acesso, correção, anonimização ou exclusão do que for desnecessário, portabilidade, informação sobre com quem compartilhamos, e revogação do consentimento quando ele for a base do tratamento. Também pode reclamar na ANPD.

**Como pedir:** pelo e-mail obomsobrinho@gmail.com ou pelo WhatsApp (33) 98403-3279. Respondemos em até 15 dias.

**Encarregado de dados (DPO):** (a confirmar, D2), pelo mesmo e-mail.

## 9. Mudanças nesta política

Quando esta política mudar de forma relevante, avisaremos dentro do Atenda ou por e-mail antes de a mudança valer. A data da última atualização fica no topo.
`;

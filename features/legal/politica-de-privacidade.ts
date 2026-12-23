// The Privacy Policy page text (/privacidade), the ONE place it lives. Markdown subset read by
// `lerDocumento` (features/legal/documento.ts). Starts from the owner's draft of 2026-12-02
// (vault: assets/atenda/termos-privacidade-2026-12-02/politica-de-privacidade.md, the version
// with the 7 code fixes), with the whole legal review of the same folder applied on 2026-12-03.
// Suppliers of the service are described by category and country, never by name (owner, D8).
// The only place that names providers is section 5 (cookies), as examples of each category
// (owner, 2026-12-07, measurement of the funnel). Retention says
// only what the system does today. Text changes are the owner's: edit here and bump
// TERMOS_VERSAO (features/legal/versao.ts) when the change must be accepted again.
export const POLITICA_DE_PRIVACIDADE = `# Política de Privacidade do Atenda

**Última atualização:** {{ATUALIZACAO}}

O Atenda é um sistema de atendimento pelo WhatsApp, com respostas automáticas por inteligência artificial, oferecido por **Franck Antonny Felizardo Faria**, pessoa física, CPF nº 125.075.006-70, endereço Rua dos Eucaliptos, nº 55, Jardim da Ponte, Mutum/MG, CEP 36955-000, com o nome comercial **O Bom Sobrinho (OBS)**. Nesta política, "OBS" quer dizer essa pessoa. Contato: obomsobrinho@gmail.com e WhatsApp (33) 98403-3279.

Esta política explica quais dados pessoais o Atenda trata, para quê, com quem eles são compartilhados e quais são os seus direitos pela Lei Geral de Proteção de Dados (Lei 13.709/2018, "LGPD").

## 1. Dois papéis diferentes

O Atenda trata dados de dois grupos de pessoas, e o papel da OBS muda em cada um:

| Quem | Que dados | Papel da OBS |
|---|---|---|
| **Quem assina o Atenda** (a empresa cliente, o dono da conta e a equipe dele) | dados de cadastro, de acesso e de cobrança | **controladora**: a OBS decide como esses dados são usados |
| **Os clientes da empresa cliente** (as pessoas que conversam com ela pelo WhatsApp) | conversas, contatos, agenda, arquivos | **operadora**: a OBS trata esses dados em nome da empresa cliente, que é a controladora e responde por eles perante essas pessoas |

Se você conversou com uma empresa que usa o Atenda e quer exercer seus direitos sobre essas conversas, fale primeiro com essa empresa. A OBS ajuda a empresa a atender o seu pedido.

## 2. Dados de quem assina o Atenda

- **Cadastro:** nome da empresa e e-mail, e a data, a versão destes documentos que você aceitou e o endereço de IP de onde aceitou, guardados enquanto a conta existir, como prova do aceite. A senha é criada por você num link enviado ao seu e-mail, trafega por conexão criptografada e é guardada só de forma irreversível (hash): ninguém da OBS consegue lê-la.
- **Equipe:** e-mail e papel (dono ou atendente) de quem você convida.
- **Cobrança:** nome, e-mail de cobrança e CPF ou CNPJ de quem paga. O CPF ou CNPJ passa pelo Atenda só para ser enviado à empresa de pagamentos e **não fica guardado no banco do Atenda**. Guardamos o identificador da assinatura, os avisos de pagamento que a empresa de pagamentos nos envia, como chegam, e o motivo do cancelamento, se você informar um.
- **Origem do cadastro:** de onde você chegou ao Atenda: os parâmetros do link (origem, meio, campanha, anúncio e termo), o identificador de clique do anúncio, quando houver, a página de onde você veio e a hora do cadastro. Esse registro é feito mesmo que você recuse os cookies de medição, é guardado enquanto a conta existir e é apagado junto com ela.
- **Segurança do cadastro:** endereço de IP e e-mail de cada tentativa de cadastro, guardados por cerca de 7 dias, para barrar abuso.
- **Opiniões que você envia pelo app:** a mensagem, a tela em que você estava e o navegador usado.
- **Uso da inteligência artificial:** para cada resposta automática, a quantidade de texto processada e o telefone do contato atendido, usados só para controlar o limite do seu plano e investigar falhas, e guardados enquanto a conta existir, e apagados junto com ela. O conteúdo da conversa não entra nesse registro.

**Para quê:** criar e manter a sua conta, prestar o serviço contratado, cobrar, dar suporte, prevenir fraude, saber qual canal ou anúncio trouxe cada cadastro e cumprir obrigações legais e fiscais.

**Base legal:** execução do contrato e procedimentos preliminares a ele (art. 7º, V), para os dados de quem contrata; legítimo interesse (art. 7º, IX), para os dados da equipe convidada, para segurança e prevenção a fraude e para a origem do cadastro; e cumprimento de obrigação legal (art. 7º, II), para os registros fiscais.

## 3. Dados que o Atenda trata em nome da empresa cliente

- **Contatos:** telefone, nome do perfil do WhatsApp, nome de exibição, foto de perfil, e, se a empresa preencher, e-mail, data de nascimento e campos livres. O Atenda não tem campo de CPF de contato, por escolha.
- **Conversas:** o texto das mensagens recebidas e enviadas, áudios, imagens, vídeos e documentos trocados, e as anotações internas da equipe.
- **Áudios e imagens:** áudios são transcritos em texto e imagens são descritas em uma frase, para que o atendimento automático entenda o que chegou.
- **Agenda:** nome, telefone, horário, serviço e resumo de cada agendamento.
- **Resumos do atendimento:** resumo, etapa do funil, preferência de horário e pedidos de ajuda para a equipe, gerados a partir da conversa.
- **Memória do atendimento:** a inteligência artificial mantém, para cada conversa, um resumo automático, uma lista do que ficou pendente e lembranças do que a pessoa disse (como uma preferência de horário), para não perguntar de novo o que ela já respondeu. Essas lembranças ficam na conta da empresa enquanto ela existir. Dados de saúde só são guardados se a empresa ligar essa opção; desligada, nenhum detalhe de saúde fica no resumo, nas pendências ou nas lembranças, e as lembranças de saúde já guardadas são apagadas. A pessoa pode pedir à empresa para ver ou apagar o que foi guardado sobre ela e para apagar o seu contato: o dono da conta apaga as lembranças e o contato inteiro, com as mensagens, o resumo e as pendências, e isso não tem volta. Preço ou regra nunca são guardados como lembrança: valem as informações atuais da empresa.
- **Base de conhecimento:** os documentos que a empresa cliente envia para o atendimento automático consultar.
- **Dados sensíveis:** dependendo da atividade da empresa cliente, as conversas podem conter dados de saúde ou outros dados sensíveis, ou dados de crianças e adolescentes. O Atenda trata esses dados apenas como parte da conversa, com as mesmas medidas de segurança dos demais, e cabe à empresa cliente ter a base legal específica para tratá-los.

A empresa cliente é quem decide quais dados coloca no Atenda e é responsável por ter uma base legal para tratá-los e por informar os seus próprios clientes. A OBS usa esses dados **somente** para prestar o serviço à empresa cliente, nunca para outro fim, e não os vende. O conteúdo das conversas só é acessado pela OBS para dar suporte a pedido da empresa cliente, investigar falhas ou incidentes de segurança, ou cumprir ordem judicial. Toda alteração ou exportação feita pela OBS numa conta fica registrada.

## 4. Com quem os dados são compartilhados

O Atenda depende de fornecedores para funcionar. Cada um recebe só o necessário para a sua parte:

| Categoria | Para quê | Onde |
|---|---|---|
| Hospedagem | manter o aplicativo do Atenda no ar | Brasil (São Paulo) |
| Banco de dados e login | guardar os dados, os arquivos e os logins | Brasil (São Paulo) |
| Inteligência artificial | gerar as respostas automáticas, transcrever áudios, descrever imagens e indexar a base de conhecimento; recebe as mensagens recentes da conversa, o resumo, as pendências e as lembranças dela e o conteúdo da base de conhecimento | Estados Unidos |
| Pagamentos | cobrar a assinatura | Brasil |
| Entrega das mensagens | ligar o Atenda ao WhatsApp e encaminhar as mensagens | Brasil |

As mensagens chegam às pessoas pelo próprio WhatsApp. O WhatsApp e a empresa de pagamentos tratam os dados também conforme as suas próprias políticas de privacidade, pelas quais a OBS não responde.

Um fornecedor fica fora do Brasil: o de inteligência artificial (Estados Unidos). Nesse caso, a transferência internacional acontece com base no contrato de tratamento de dados que o fornecedor publica e que se aplica ao seu serviço de API e, para os dados de quem assina o Atenda, também por ser necessária à execução do contrato (art. 33, IX, da LGPD). Os países de destino estão na tabela acima. O fornecedor de inteligência artificial recebe apenas o necessário para gerar cada resposta, não usa esses dados para treinar os seus modelos e os guarda por até 30 dias para monitorar abuso.

Os serviços de medição e publicidade que usam cookies (seção 5) não fazem parte do Atenda: só recebem dados se você aceitar os cookies, e podem tratá-los fora do Brasil, inclusive nos Estados Unidos, com base nesse consentimento (art. 33, VIII, da LGPD). A contagem de visitas sem cookies (também na seção 5) não identifica ninguém e recebe só a página, o site de origem, o país, o tipo de aparelho e o navegador.

Os dados podem ser entregues a autoridades quando a lei exigir; o conteúdo das conversas, só com ordem judicial.

## 5. Cookies e armazenamento no navegador

Cookies são pequenos arquivos que o seu navegador guarda quando você visita uma página. O Atenda usa cookies e armazenamento do navegador em três categorias.

**Necessários.** Ficam sempre ativos, porque sem eles o sistema não funciona, e por isso não pedem aceite: o cookie de sessão do login, a preferência de tema claro ou escuro, a preferência do menu recolhido, rascunhos (de mensagem e da configuração do atendimento automático) guardados no seu próprio navegador e o registro da sua escolha sobre os cookies abaixo.

**Análise e medição.** Só com o seu aceite. Mostram como as pessoas chegam e avançam pelo cadastro e pela montagem do atendimento, para sabermos em que passo desistem e melhorarmos o Atenda. Por exemplo: Google Analytics.

**Publicidade e marketing.** Só com o seu aceite. Avisam aos serviços de anúncio que um cadastro ou uma conexão do WhatsApp aconteceu depois de um anúncio, para medirmos o resultado e a publicidade ser melhor direcionada. Por exemplo: Meta Pixel (Meta) e as ferramentas de anúncio do Google.

Os nomes acima são exemplos. Se passarmos a usar outra ferramenta de uma dessas categorias, ela segue as mesmas regras: só com o seu aceite e só nas telas descritas abaixo.

**Onde funcionam.** Só nas telas de entrada, de cadastro, de recuperação de senha, nestes documentos, na montagem do atendimento e na tela de conexão do WhatsApp. Nunca nas telas com conversas, contatos ou dados dos seus clientes. Os eventos que enviamos (cadastro feito, passo da montagem alcançado, WhatsApp conectado) não levam seu nome, e-mail, telefone nem o nome da empresa.

**Como aceitar, recusar e mudar.** Na primeira visita aparece um aviso com os botões Aceitar e Recusar, e nada de medição ou publicidade carrega antes da sua escolha. Quem recusa continua usando o Atenda normalmente, e apagamos os cookies de medição que já existirem. A escolha vale por 180 dias e é a mesma no site da OBS e no Atenda (guardada num cookie próprio). Para mudar, use o link "Preferências de cookies" no rodapé das telas de entrada e de cadastro, ou apague os cookies pelo seu navegador.

A origem do cadastro (seção 2) não depende dessa escolha: é registrada no cadastro mesmo para quem recusa.

**Contagem de visitas sem cookies.** Contamos quantas pessoas visitam as telas descritas acima, sem cookies e sem identificar ninguém, com uma ferramenta como o Vercel Web Analytics. Registramos só a página visitada, o site de origem, o país, o tipo de aparelho e o navegador. Essa contagem não depende da sua escolha sobre os cookies, e nunca acontece nas telas com conversas, contatos ou dados dos seus clientes.

## 6. Por quanto tempo os dados ficam guardados

- **Conta ativa:** enquanto a assinatura existir, os dados ficam guardados para o serviço funcionar, incluindo os arquivos de mídia das conversas.
- **Tentativas de cadastro:** cerca de 7 dias.
- **Conta cancelada:** o acesso continua completo até o fim do período já pago; depois, a conta fica em modo leitura e os dados continuam guardados, para o caso de você voltar, até o dono da conta pedir a exclusão.
- **Exclusão da conta:** a pedido do dono da conta pelo e-mail abaixo. Antes de apagar, oferecemos uma cópia dos dados num arquivo. A exclusão remove conversas, contatos, arquivos, a conexão com o WhatsApp, os logins e a assinatura na empresa de pagamentos. Ficam só os registros de pagamento com o nome da empresa, pelo prazo que a lei fiscal exige (em regra, 5 anos), e um registro de que a exclusão aconteceu, com o nome da empresa e sem conteúdo das conversas. O cadastro de quem pagou (nome, e-mail e CPF ou CNPJ) continua com a empresa de pagamentos, que precisa guardá-lo pela lei fiscal.

## 7. Segurança

Cada empresa só enxerga os próprios dados: o isolamento é feito no próprio banco de dados, não só na tela. Os acessos passam por login com confirmação de e-mail, as integrações usam chaves secretas, e toda alteração ou exportação feita pela OBS numa conta fica registrada.

Nenhum sistema é 100% imune a incidentes. Se um incidente de segurança puder trazer risco ou dano relevante: (i) quanto aos dados de quem assina o Atenda, a OBS avisa as pessoas atingidas e a ANPD, como a lei manda; (ii) quanto aos dados das pessoas atendidas pelas empresas clientes, a OBS avisa a empresa cliente sem demora, para que ela, como controladora, faça as comunicações devidas.

## 8. Seus direitos

Pela LGPD (art. 18), você pode pedir: confirmação de que tratamos seus dados, acesso, correção, anonimização ou exclusão do que for desnecessário, portabilidade, informação sobre com quem compartilhamos, revogação do consentimento quando ele for a base do tratamento, e revisão de decisões tomadas unicamente com base em tratamento automatizado que afetem seus interesses (art. 20). Também pode reclamar na ANPD.

**Como pedir:** pelo e-mail obomsobrinho@gmail.com ou pelo WhatsApp (33) 98403-3279. Respondemos em até 15 dias.

**Encarregado de dados (DPO):** Franck Antonny Felizardo Faria, pelo mesmo e-mail.

## 9. Mudanças nesta política

Mudanças nesta política são publicadas nesta página, com a nova data de atualização no topo. As relevantes também são avisadas dentro do Atenda ou por e-mail antes de valer, e continuar usando o Atenda depois disso vale como aceite.
`;

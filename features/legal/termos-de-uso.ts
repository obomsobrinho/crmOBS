// The Terms of Use page text (/termos), the ONE place it lives. Markdown subset read by
// `lerDocumento` (features/legal/documento.ts). Starts from the owner's draft of 2026-12-02
// (vault: assets/atenda/termos-privacidade-2026-12-02/termos-de-uso.md), with the whole legal
// review of the same folder applied on 2026-12-03 (identification as a natural person, the data
// processing annex, the missing clauses, and wording that describes what the system does today).
// Text changes are the owner's: edit here and bump TERMOS_VERSAO (features/legal/versao.ts) when
// the change must be accepted again.
export const TERMOS_DE_USO = `# Termos de Uso do Atenda

**Última atualização:** {{ATUALIZACAO}}

Estes termos valem entre **Franck Antonny Felizardo Faria**, pessoa física, inscrito no CPF sob o nº 125.075.006-70, com endereço na Rua dos Eucaliptos, nº 55, Jardim da Ponte, Mutum/MG, CEP 36955-000, que oferece o Atenda com o nome comercial **O Bom Sobrinho (OBS)** ("OBS" ou "nós"), e a empresa ou o profissional que cria uma conta no Atenda ("você" ou "cliente"). Ao criar a conta, você declara que tem poderes para aceitar estes termos em nome da empresa.

## 1. O que é o Atenda

O Atenda é um sistema de atendimento pelo WhatsApp: recebe as mensagens dos seus clientes, responde automaticamente com inteligência artificial seguindo as instruções e os documentos que você cadastra, organiza as conversas em funil, agenda e pedidos de ajuda, e chama a sua equipe quando precisa.

## 2. Conta e equipe

- Você é responsável pelos acessos da sua conta e pelo que a sua equipe faz nela.
- O dono da conta é quem contrata, troca de plano e cancela.
- Avise a OBS na hora se suspeitar de acesso indevido.

## 3. Teste grátis, planos e pagamento

- Toda conta nova tem **7 dias de teste grátis**, sem cartão.
- Depois do teste, o uso continua com um plano pago. Os planos e os preços em vigor ficam na tela de assinatura do Atenda. Cada plano tem um número de atendentes e um limite mensal de uso da inteligência artificial; ao chegar no limite, as respostas automáticas param até o mês virar ou o plano mudar, e a sua equipe continua atendendo normalmente.
- A cobrança é mensal e feita por uma empresa de pagamentos parceira, por Pix ou cartão. Ao pagar com cartão, as próximas mensalidades passam a ser cobradas automaticamente nele.
- **Sem fidelidade:** você cancela quando quiser, pelo próprio Atenda, sem multa.
- **Atraso:** se um pagamento atrasar, a conta continua funcionando por 5 dias de carência. Depois disso, entra em **modo leitura**: você continua vendo as conversas e pode regularizar, mas as respostas automáticas e o envio de mensagens param até o pagamento ser confirmado.
- **Cancelamento:** ao cancelar, você continua com acesso completo até o fim do período já pago. Depois disso, a conta entra em modo leitura e nada mais é cobrado. Os dados continuam guardados e seguem a regra de guarda e exclusão da Política de Privacidade; você pode pedir uma cópia deles a qualquer momento.
- **Reembolso:** o valor de um período já pago não é devolvido, nem em parte, inclusive se você cancelar antes do fim dele. O teste grátis de 7 dias existe para você conhecer o Atenda antes de pagar. Esta regra não afasta o direito de arrependimento nos casos em que a lei o garantir (art. 49 do Código de Defesa do Consumidor); nesses casos, o pedido deve ser feito pelo e-mail obomsobrinho@gmail.com em até 7 dias da primeira cobrança.
- Os preços podem mudar. Avisaremos com pelo menos 30 dias de antecedência, e o novo preço só vale a partir da cobrança seguinte ao fim do aviso. Se não concordar, você pode cancelar sem multa antes dessa cobrança.

## 4. Conexão com o WhatsApp

- **A conexão do Atenda com o seu número é feita lendo um QR Code, como o WhatsApp Web. Não é a API oficial do WhatsApp, e o WhatsApp não autoriza nem garante o uso automatizado por esse meio.**
- **Por isso, existe o risco de o WhatsApp restringir ou bloquear o número conectado, por regras e decisões próprias que a OBS não controla. A OBS não tem como impedir nem reverter um bloqueio. Ao conectar o número, você declara que conhece e assume esse risco.**
- Recomendamos fortemente usar um número dedicado ao atendimento, e não o número principal ou pessoal da empresa.
- Se o número for bloqueado, a OBS ajuda você a conectar outro número ao Atenda, sem custo adicional.
- O Atenda não foi feito para envio de mensagens em massa. Você se compromete a enviar mensagens ativas só para quem tem relação com a sua empresa, a oferecer um jeito simples de a pessoa pedir para não receber mais e a respeitar esse pedido. O seu comportamento de envio é o que mais pesa no risco de bloqueio.

## 5. Atendimento automático por inteligência artificial

- As respostas automáticas seguem as instruções e os documentos que você cadastra. A inteligência artificial pode errar, interpretar mal uma mensagem ou responder algo incompleto. Revise as instruções, acompanhe as conversas e assuma quando for preciso.
- **Você é responsável pelo conteúdo que o atendimento automático envia em nome da sua empresa, incluindo preços, prazos, promessas e orientações, inclusive quando a resposta não corresponder exatamente às instruções cadastradas.** Perante os seus clientes, o que o atendimento automático disser pode obrigar a sua empresa. Por isso, mantenha as instruções e os documentos atualizados e acompanhe as conversas.
- Não use o atendimento automático para dar diagnóstico, prescrição, parecer jurídico ou qualquer orientação que a lei reserve a um profissional habilitado sem revisão humana, nem para atender casos de urgência ou emergência. Se a sua atividade tem regras de conselho profissional sobre atendimento e publicidade, cabe a você segui-las.
- **Transparência sobre o uso de inteligência artificial.** O atendimento automático do Atenda é feito por inteligência artificial. Você não pode usar o Atenda para fazer a pessoa atendida acreditar que está falando com um ser humano. Quando a pessoa perguntar se está falando com um robô ou com uma pessoa, a resposta deve ser verdadeira, e ela deve poder pedir para falar com a sua equipe. Recomendamos avisar logo no início da conversa que o primeiro atendimento é automático.

## 6. Seus dados e os dados dos seus clientes

- Os dados que você coloca no Atenda são seus. A OBS trata esses dados só para prestar o serviço, como operadora, nos termos da [Política de Privacidade](/privacidade), que faz parte destes termos.
- O **Anexo de Tratamento de Dados**, no fim destes termos, também faz parte deles e regula como a OBS trata os dados que você coloca no Atenda.
- **Você é o controlador dos dados dos seus clientes:** cabe a você ter base legal para tratá-los, informar os seus clientes de que usa um sistema de atendimento com inteligência artificial, e atender os pedidos deles pela LGPD. A OBS ajuda no que estiver ao alcance do sistema.
- Você pode pedir uma cópia dos dados da sua empresa e a exclusão da conta pelo e-mail obomsobrinho@gmail.com.

## 7. Uso proibido

Não é permitido usar o Atenda para: enviar spam ou mensagens a quem não autorizou; aplicar golpe, fraude ou se passar por outra pessoa ou empresa; tratar dados de forma ilegal; enviar conteúdo ilegal, discriminatório ou que viole direito de terceiros; tentar acessar dados de outras empresas ou burlar limites e travas do sistema.

## 8. Disponibilidade e suporte

- A OBS trabalha para manter o Atenda no ar, mas não garante funcionamento sem interrupção: o serviço depende de fornecedores, do WhatsApp e da internet.
- Manutenções programadas serão feitas, sempre que possível, fora do horário comercial.
- Suporte pelo WhatsApp (33) 98403-3279 ou pelo e-mail obomsobrinho@gmail.com.

## 9. Responsabilidade

- **O Atenda é oferecido a preço acessível para pequenas empresas e depende de serviços de terceiros que a OBS não controla, como o WhatsApp e os fornecedores de infraestrutura e de inteligência artificial. Por isso, e na máxima medida permitida pela lei, a responsabilidade total da OBS por danos ligados ao Atenda fica limitada aos danos diretos comprovados e ao valor que você pagou à OBS nos 12 meses anteriores ao fato.**
- **A OBS não responde por lucros cessantes, perda de clientes ou de negócios, nem por danos indiretos.**
- **A OBS não responde por: (i) restrição ou bloqueio do número pelo WhatsApp, conforme o item 4; (ii) conteúdo das respostas automáticas, conforme o item 5; (iii) decisões que você tomar a partir das conversas; (iv) falhas da internet ou de serviços de terceiros que a OBS não controla.**
- Estas limitações não se aplicam a danos causados por dolo ou culpa grave da OBS, nem afastam direitos que a lei não permita limitar.

## 10. Suspensão e encerramento

- Você pode cancelar a qualquer momento.
- Em violação grave destes termos (como spam, golpe ou risco à segurança de outros clientes), a OBS pode suspender a conta na hora e depois encerrá-la.
- Nas demais violações destes termos, ou por falta de pagamento depois do modo leitura, a OBS pode encerrar a conta, com aviso prévio sempre que possível.
- Se a OBS decidir encerrar o Atenda, avisará com pelo menos 60 dias de antecedência, oferecerá uma cópia dos dados e devolverá a parte proporcional de um período pago e não utilizado.
- Depois do encerramento, os dados seguem a regra de guarda e exclusão da Política de Privacidade.

## 11. Propriedade intelectual

- O Atenda, o seu software, a sua marca e os seus materiais são da OBS. Enquanto a assinatura estiver ativa, você recebe uma licença de uso pessoal, não exclusiva e intransferível, só para atender os seus clientes.
- Não é permitido copiar, revender, fazer engenharia reversa ou criar um produto concorrente a partir do Atenda.
- O conteúdo que você coloca no Atenda (instruções, documentos, contatos e conversas) continua sendo seu.

## 12. Confidencialidade

Cada parte mantém em sigilo as informações da outra que receber por causa destes termos e que não sejam públicas: da sua parte, os dados do seu negócio; da parte da OBS, as informações técnicas e comerciais do Atenda. Esse dever continua depois do fim da conta. Ele não vale para o que a lei ou uma ordem judicial obrigar a revelar.

## 13. Mudanças nestes termos

Mudanças nestes termos são publicadas nesta página, com a nova data de atualização no topo. As relevantes também são avisadas dentro do Atenda ou por e-mail com pelo menos 30 dias de antecedência. Se não concordar, você pode cancelar sem multa antes de a mudança valer. Continuar usando o Atenda depois dessa data vale como aceite. Mudanças exigidas por lei ou por ordem de autoridade podem valer em prazo menor.

## 14. Cessão

A OBS pode transferir estes termos, com os direitos e as obrigações deles, a uma empresa da qual Franck Antonny Felizardo Faria seja sócio ou titular, mediante aviso a você dentro do Atenda ou por e-mail. As condições contratadas não mudam por causa da transferência. Você não pode transferir a sua conta a terceiros sem concordância da OBS.

## 15. Disposições gerais

- **Força maior:** nenhuma das partes responde por atraso ou falha causados por caso fortuito ou força maior (art. 393 do Código Civil).
- **Notificações:** valem os avisos enviados ao e-mail cadastrado do dono da conta e os avisos dentro do Atenda.
- **Independência das cláusulas:** se uma cláusula destes termos for considerada inválida, as demais continuam valendo.

## 16. Lei e foro

Estes termos seguem a lei brasileira. Fica eleito o foro da comarca de Mutum/MG, domicílio da OBS, para resolver qualquer questão sobre eles. Se você for consumidor nos termos da lei, pode propor a ação no foro do seu domicílio.

## Anexo de Tratamento de Dados

- **1. Papéis.** Para os dados das pessoas atendidas pela sua empresa (contatos, conversas, arquivos, agenda e resumos), você é o controlador e a OBS é a operadora, nos termos da Lei 13.709/2018 (LGPD).
- **2. Instruções.** Estes termos, as configurações que você faz no Atenda e os pedidos que você envia por escrito (e-mail ou WhatsApp do suporte) são as suas instruções. A OBS trata os dados só para prestar o serviço, conforme essas instruções, e avisa você se entender que alguma instrução contraria a lei.
- **3. Acesso pela OBS.** Só o responsável pela OBS acessa o conteúdo da sua conta, e só para dar suporte a pedido seu, investigar falha ou incidente de segurança, ou cumprir ordem judicial. Toda alteração ou exportação feita pela OBS na sua conta fica registrada. Quem acessar mantém sigilo.
- **4. Suboperadores.** Você autoriza a OBS a usar os fornecedores descritos na Política de Privacidade. Antes de incluir um novo fornecedor que receba os dados das pessoas atendidas, a OBS avisa você com 15 dias de antecedência; se não concordar, você pode cancelar sem multa. A OBS exige dos fornecedores obrigações de proteção de dados compatíveis com as deste anexo.
- **5. Transferência internacional.** Um fornecedor fica fora do Brasil: o de inteligência artificial (Estados Unidos), conforme a Política de Privacidade. A transferência acontece com base no contrato de tratamento de dados que o fornecedor publica e que se aplica ao seu serviço de API, e no art. 33, IX, da LGPD.
- **6. Segurança.** A OBS mantém medidas técnicas e administrativas para proteger os dados, incluindo isolamento entre empresas no próprio banco de dados, acesso por login e registro das alterações e exportações feitas pela OBS nas contas.
- **7. Incidentes.** Se a OBS souber de um incidente de segurança que atinja os dados da sua conta, avisa você sem demora e em até 48 horas, com o que se sabe até o momento (o que aconteceu, quais dados, quais pessoas, o que foi feito), para que você possa avaliar e, se for o caso, comunicar a ANPD e as pessoas atingidas.
- **8. Pedidos das pessoas atendidas.** Se uma pessoa atendida pela sua empresa pedir à OBS acesso, correção ou exclusão dos dados dela, a OBS encaminha o pedido a você e ajuda a atendê-lo no que estiver ao alcance do sistema.
- **9. Dados sensíveis e de crianças.** Se você tratar no Atenda dados de saúde, outros dados sensíveis ou dados de crianças e adolescentes, você garante ter a base legal própria para isso (arts. 11 e 14 da LGPD) e informa as pessoas atendidas.
- **10. Fim do contrato.** Depois do encerramento, a OBS guarda e apaga os dados conforme a Política de Privacidade, e oferece uma cópia antes de apagar. Ficam só os registros que a lei mandar guardar.
- **11. Informações.** A OBS responde por escrito, em prazo razoável, a pedidos de informação sobre o cumprimento deste anexo, sem expor dados de outros clientes.
`;

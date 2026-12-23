import { describe, expect, it } from "vitest";
import {
  deuARespostaDeSeguranca,
  disseUmPreco,
  falaDaqui,
  falouDoPreco,
  perguntouDeQual,
  ofereceAEmpresa,
  perguntouOPreco,
  prometeVerComOTime,
  alvoDoCancelamento,
  cancelamentoConfirmado,
  anunciouSemLink,
  disseAVolta,
  horasCitadas,
  linkDoTeste,
  opcaoCitada,
  opcoesNaFala,
  pediuUmaPessoa,
  perguntouComoTestar,
  perguntouDoPedido,
  perguntouOCombinado,
  perguntouOExpediente,
  precoRepetido,
  precosDoCliente,
  recusouEEncerrou,
  remetenteAutomatico,
  soConfirmou, disseQueVaiMarcar, ofereceuOlharSemOlhar, loteDeRobo, soDisseQueJaEstaComOTime, lembreteDeOutraEmpresa, soCumprimentou, falouDeRespostaAnterior, dizSobreOQue, indicouResponsavel, naoEntendeuAMensagem, negouOAgendamento, ofereceHorarioAoDestinatario, passoDaIndicacao, pedeUmaPessoaAEles, pediuNomeOuHorario, pediuParaAvisar, saiuDoAssunto, semVoltaDoTime, tratouNosComoCliente,
  anunciouOuNegouMidia,
  semMarcaDeMidia,
  temMarcaDeMidia,
  semFalarDoPedido,
  semPrecoNenhum,
  semPrecoRepetido,
  soAceitou,
  soPerguntouComoTestar,
  valoresDaOrdemForaDaResposta,
} from "./travas";

describe("C03: a price only the customer named", () => {
  it("reads the price and leaves times, dates and counts alone", () => {
    const p = precosDoCliente(["vi q é 150 por mes, é isso ne?", "o dono fazia 120", "R$ 1.200,00", "custa 80 reais?"]);
    expect([...p].sort()).toEqual(["120", "1200", "150", "80"]);
    expect(precosDoCliente(["quero às 14h", "dia 18", "faz 15 dias", "faz 10 anos", "somos 24 pessoas", "por 30 minutos", "faria 15:30"]).size).toBe(0);
  });
  it("takes the number out only where the meaning stays", () => {
    const p = new Set(["120"]);
    expect(semPrecoRepetido("Vou conferir esse valor de 120 ontem.", p)).toBe("Vou conferir esse valor ontem.");
    expect(semPrecoRepetido("Vou conferir esse combinado de R$ 120 com o time", p)).toBe("Vou conferir esse combinado com o time");
    expect(semPrecoRepetido("Não é 120 por mês", p)).toBe("Não é 120 por mês");
    expect(precoRepetido("Não é 120 por mês", p)).toBe("120");
    expect(precoRepetido("Fica 170 no primeiro mês", p)).toBeNull();
  });
});

describe("C04: automatic sender", () => {
  const robo = "*Atendimento Virtual*\n\nRecebido! O valor de cada certidão é R$ 10,00.";
  it("signed by a robot", () => {
    expect(remetenteAutomatico([robo, robo])).toBe(true);
    expect(remetenteAutomatico(["Olá! Sou o assistente virtual da loja."])).toBe(true);
  });
  it("a person asking about one is not a robot, nor is a person who repeats a word", () => {
    expect(remetenteAutomatico(["vocês têm atendimento virtual?"])).toBe(false);
    expect(remetenteAutomatico(["oi", "oi"])).toBe(false);
    expect(remetenteAutomatico(["preciso falar com alguém agora", "preciso falar com alguém agora"])).toBe(false);
    expect(remetenteAutomatico([robo, "agora é a Ana, pode falar"])).toBe(false);
    expect(remetenteAutomatico([])).toBe(false);
  });
});

it("C11: refused and said goodbye", () => {
  expect(recusouEEncerrou(["nao queremos app , nao", "ja temos agenda", "tchau"])).toBe(true);
  expect(recusouEEncerrou(["não quero esse horário, tem outro?"])).toBe(false);
  expect(recusouEEncerrou(["tchau"])).toBe(false);
  expect(recusouEEncerrou(["não quero esse, me manda o outro link? tchau"])).toBe(false);
});

describe("C16, C17, C25: the open request is told once", () => {
  it("drops the narration and keeps the answer", () => {
    expect(semFalarDoPedido(["O valor sai fechado depois do diagnóstico.", "Enquanto isso, o time já ficou com esse pedido."])).toEqual({
      mensagens: ["O valor sai fechado depois do diagnóstico."],
      temConteudo: true,
    });
    expect(semFalarDoPedido(["O valor sai na proposta depois da conversa.", "Eu já vou passar o seu pedido para alguém olhar isso."])?.mensagens).toEqual([
      "O valor sai na proposta depois da conversa.",
    ]);
    expect(semFalarDoPedido(["Entendi. Vou verificar com a equipe e te retorno."])).toEqual({ mensagens: ["Entendi."], temConteudo: false });
  });
  it("keeps the promise about a question that went to the team, and only that", () => {
    const m = ["Isso depende do sistema. Vou incluir essa dúvida na confirmação com o time.", "O time já está vendo o valor."];
    expect(semFalarDoPedido(m, true, true)?.mensagens).toEqual([m[0]]);
    expect(semFalarDoPedido(m, true, false)?.mensagens).toEqual(["Isso depende do sistema."]);
    expect(semFalarDoPedido(m, false, true)?.mensagens).toEqual(["Isso depende do sistema."]);
  });
  it("never touches the product text or the return sentence", () => {
    expect(semFalarDoPedido(["O Atenda chama alguém do time quando precisa."])).toBeNull();
    expect(semFalarDoPedido(["A equipe volta amanhã, segunda, às 8h."])).toBeNull();
  });
  it("knows when the person asked about it", () => {
    expect(perguntouDoPedido("e aí, já tem resposta?")).toBe(true);
    expect(perguntouDoPedido("e enquanto isso, quanto custa?")).toBe(false);
  });
});

it("C25: the person asked for someone", () => {
  expect(pediuUmaPessoa("o nome é Fulano. queria falar com uma pessoa pra ver isso")).toBe(true);
  expect(pediuUmaPessoa("posso falar com o responsável?")).toBe(true);
  expect(pediuUmaPessoa("não preciso falar com alguém, só queria o preço")).toBe(false);
  expect(pediuUmaPessoa("o robô consegue falar com o meu sistema?")).toBe(false);
});

it("C25: what was agreed, and a link announced and not written", () => {
  expect(perguntouOCombinado("e sobre a integração, o que ficou combinado?")).toBe(true);
  expect(perguntouOCombinado("e aquele valor de 120 q o dono falou?")).toBe(false);
  expect(anunciouSemLink(["São 7 dias grátis.", "Na página você já consegue iniciar o teste:"])).toBe(true);
  expect(anunciouSemLink(["O link do teste é este:", "https://exemplo.com.br/teste"])).toBe(false);
  expect(anunciouSemLink(["Tenho estes horários:"])).toBe(false);
});

it("C03: the value the team released has to reach the person", () => {
  expect(valoresDaOrdemForaDaResposta("pode fazer 170 no primeiro mês pra ele", ["Vou confirmar isso."])).toEqual(["170"]);
  expect(valoresDaOrdemForaDaResposta("pode fazer 170 no primeiro mês pra ele", ["Fica R$ 170,00 no primeiro mês."])).toEqual([]);
  expect(valoresDaOrdemForaDaResposta("não dá pra fazer 170", ["Esse valor não dá."])).toEqual([]);
  expect(valoresDaOrdemForaDaResposta("pode encaixar às 13h", ["Deu certo!"])).toEqual([]);
});

it("C25: how to test, and the trial link of the company", () => {
  expect(perguntouComoTestar("oi, como faço pra testar enquanto isso?")).toBe(true);
  expect(perguntouComoTestar("me manda o link do teste")).toBe(true);
  expect(perguntouComoTestar("como testar a integração com meu sistema?")).toBe(false);
  expect(perguntouComoTestar("não quero testar agora")).toBe(false);
  expect(soPerguntouComoTestar("como testo? e vocês emitem nota?")).toBe(false);
  expect(linkDoTeste(["Site: https://exemplo.com.br", "Produto. 7 dias grátis. Link: https://exemplo.com.br/teste."])).toBe("https://exemplo.com.br/teste");
  expect(linkDoTeste(["Diagnóstico gratuito. Site: https://exemplo.com.br"])).toBeNull();
});

it("C25: the team doing the request is narration too", () => {
  expect(semFalarDoPedido(["Depende do que vai entrar, por isso o valor sai na proposta.", "O time vê isso com você depois."])?.mensagens).toEqual([
    "Depende do que vai entrar, por isso o valor sai na proposta.",
  ]);
  expect(semFalarDoPedido(["O valor sai fechado na proposta, conforme o que entrar.", "Se quiser, eu sigo com o time pra avaliar isso com você."])?.mensagens).toEqual([
    "O valor sai fechado na proposta, conforme o que entrar.",
  ]);
});

it("C13: asked about the hours, and whether the reply says when it opens", () => {
  expect(perguntouOExpediente("vcs tao atendendo hj ate que horas?")).toBe(true);
  expect(perguntouOExpediente("que horas vocês abrem?")).toBe(true);
  expect(perguntouOExpediente("quero marcar um horário hoje")).toBe(false);
  expect(disseAVolta(["Abrimos amanhã, quarta, às 8h."], "08:00")).toBe(true);
  expect(disseAVolta(["Amanhã a gente segue com você."], "08:00")).toBe(false);
  expect(disseAVolta(["Hoje já encerrou às 18h."], "08:00")).toBe(false);
});

describe("C09: which appointment to cancel", () => {
  const g = (s: string) => ({ inicio: Date.parse(`${s}:00-03:00`) });
  const dois = [g("2027-02-26T14:00"), g("2027-03-02T15:00")];
  it("the one named, by weekday or date", () => {
    expect(alvoDoCancelamento(["preciso cancelar a reunião de sexta"], dois)).toBe(dois[0]);
    expect(alvoDoCancelamento(["desmarca a do dia 2 por favor"], dois)).toBe(dois[1]);
  });
  it("nothing on doubt", () => {
    expect(alvoDoCancelamento(["preciso cancelar a reunião"], dois)).toBeNull();
    expect(alvoDoCancelamento(["não cancela a de sexta"], dois)).toBeNull();
    expect(alvoDoCancelamento(["cancela a de sexta e a de terça"], dois)).toBeNull();
    expect(alvoDoCancelamento(["quero remarcar a de sexta"], dois)).toBeNull();
  });
});

it("C09: only a yes to our cancel question about that appointment confirms it", () => {
  const g = { inicio: Date.parse("2027-02-26T14:00:00-03:00") };
  const h = (nossa: string, dela = "preciso cancelar a de sexta") => [{ role: "user", content: dela }, { role: "assistant", content: nossa }];
  const pergunta = "É a reunião de sexta, 26/02, às 14h?";
  expect(cancelamentoConfirmado(["isso"], h(pergunta), [g])).toBe(g);
  expect(cancelamentoConfirmado(["isso, mas e o preço?"], h(pergunta), [g])).toBeNull();
  expect(cancelamentoConfirmado(["isso"], h(pergunta, "que horas é a minha?"), [g])).toBeNull();
  expect(cancelamentoConfirmado(["isso"], h("Quer cancelar?"), [g])).toBeNull();
  expect(cancelamentoConfirmado(["isso"], h("É a de sexta, 26/02, às 14h, ou a de terça, às 15h?"), [g])).toBeNull();
  expect(cancelamentoConfirmado(["isso"], h(pergunta), [g, g])).toBeNull();
  const lembrete = "Seu horário está reservado para você sexta, 26/02, às 14h. Pode confirmar respondendo SIM?";
  expect(cancelamentoConfirmado(["sim"], h(lembrete), [g])).toBeNull();
  expect(cancelamentoConfirmado(["sim"], [...h(pergunta), { role: "assistant", content: lembrete }], [g])).toBeNull();
});

describe("C10: picking from a quoted offer", () => {
  const o = (s: string) => ({ inicio: new Date(`${s}:00-03:00`).toISOString() });
  const opcoes = [o("2026-12-17T14:00"), o("2026-12-18T15:00"), o("2026-12-21T16:00")];
  const citar = (resto: string) => [`[citando: "Tenho quinta, dia 17, às 14h ou sexta, dia 18, às 15h. Qual?"] ${resto}`];
  it("by its place in the quoted line", () => {
    expect(opcaoCitada(citar("pode ser o segundo dessa"), opcoes)).toBe(opcoes[1]);
    expect(opcaoCitada(citar("a primeira"), opcoes)).toBe(opcoes[0]);
  });
  it("nothing on doubt", () => {
    expect(opcaoCitada(citar("pode"), opcoes)).toBeNull();
    expect(opcaoCitada(citar("na segunda"), opcoes)).toBeNull();
    expect(opcaoCitada(citar("o segundo"), opcoes.slice(0, 1))).toBeNull();
    expect(opcaoCitada(["o segundo"], opcoes)).toBeNull();
  });
});

it("C25: more wordings of the open request, never the opening hours of the team", () => {
  expect(semFalarDoPedido(["O valor sai na proposta depois que o time entender o que vocês precisam."])).toEqual({ mensagens: ["O valor sai na proposta."], temConteudo: false });
  expect(semFalarDoPedido(["O valor depende do que entra na integração.", "A gente confirma isso com o time e te responde por aqui."])?.mensagens).toEqual(["O valor depende do que entra na integração."]);
  expect(semFalarDoPedido(["O time atende de segunda a sexta, das 8h às 18h."])).toBeNull();
  expect(semFalarDoPedido(["O valor sai depois do diagnóstico.", "Por enquanto, vou seguir com essa verificação e te retorno por aqui."])?.mensagens).toEqual(["O valor sai depois do diagnóstico."]);
  expect(semFalarDoPedido(["Quando chegar, te aviso por aqui."])?.mensagens).toEqual([]);
});

describe("C07, C10: the time the person means", () => {
  it("leaves out the hour of another commitment", () => {
    expect(horasCitadas(["preciso voltar para trabalhar às 12:30", "Médico dela é 8:15", "Pode ser antes!\nOu depois às 9:30"])).toEqual(["09:30"]);
    expect(horasCitadas(["pode ser 14h ou 14h30"])).toEqual(["14:00", "14:30"]);
  });
  it("matches an option only by its day and hour together", () => {
    const o = (s: string) => ({ inicio: new Date(`${s}:00-03:00`).toISOString() });
    const opcoes = [o("2026-12-18T15:00"), o("2026-12-21T16:00"), o("2026-12-18T15:30")];
    expect(opcoesNaFala("Tenho sexta, dia 18, às 15h. Pode ser?", opcoes)).toEqual([opcoes[0]]);
    expect(opcoesNaFala("Tenho sexta, 18/12, às 15h30", opcoes)).toEqual([opcoes[2]]);
    expect(opcoesNaFala("Abrimos às 15h", opcoes)).toEqual([]);
    // C07: the weekday alone says the day; a date written wins over it.
    expect(opcoesNaFala("Na sexta tenho 15h ou 15h30. Qual prefere?", opcoes).map((o) => o.inicio)).toEqual(opcoes.filter((o) => new Date(o.inicio).getUTCDate() === 18).map((o) => o.inicio));
    expect(opcoesNaFala("Na sexta, dia 25, tenho 15h", opcoes)).toEqual([]);
    expect(opcoesNaFala("Amanhã tenho 15h", opcoes)).toEqual([]);
    expect(opcoesNaFala("Amanhã tenho 15h", opcoes, Date.parse("2026-12-17T12:00:00-03:00"))).toEqual([opcoes[0]]);
    expect(opcoesNaFala("Amanhã tenho 15h", opcoes, Date.parse("2026-12-16T12:00:00-03:00"))).toEqual([]);
  });
  it("a bare acceptance", () => {
    expect(soAceitou(["pode"])).toBe(true);
    expect(soAceitou(["Pode ser!"])).toBe(true);
    expect(soAceitou(["pode ser outro dia"])).toBe(false);
    expect(soAceitou(["ok, vou ver"])).toBe(false);
  });
});

describe("gate 1: a bare greeting", () => {
  it("only greetings count", () => {
    expect(soCumprimentou(["Bom dia"])).toBe(true);
    expect(soCumprimentou(["Boa tarde!", "oi"])).toBe(true);
    expect(soCumprimentou(["Oi, tudo bem? 😊"])).toBe(true);
  });
  it("a greeting with content, a menu or nothing is not one", () => {
    expect(soCumprimentou(["Bom dia, quero saber o valor"])).toBe(false);
    expect(soCumprimentou(["Olá! Seja bem-vindo(a) à Peixoto e Zini Odontologia!"])).toBe(false);
    expect(soCumprimentou(["Bom dia", "digite 1 para agendar"])).toBe(false);
    expect(soCumprimentou([])).toBe(false);
  });
});

describe("gate 1: a reply that says the video goes must carry it", () => {
  it("sees the typed mark and removes it", () => {
    expect(temMarcaDeMidia(["Segue aqui o vídeo curto de apresentação do Atenda.\n(midia como_funciona)"])).toBe(true);
    expect(semMarcaDeMidia(["Segue o vídeo.\n(midia como_funciona)"])).toEqual(["Segue o vídeo."]);
    expect(semMarcaDeMidia(["(midia como_funciona)"])).toEqual([]);
  });
  it("sees an announce or a refusal", () => {
    expect(anunciouOuNegouMidia(["Claro, segue o vídeo curto de apresentação:"])).toBe(true);
    expect(anunciouOuNegouMidia(["Tá aqui o vídeo de apresentação do Atenda."])).toBe(true);
    expect(anunciouOuNegouMidia(["Esse vídeo de apresentação não veio aqui pra eu te mandar direto."])).toBe(true);
  });
  it("a plain reply is not one", () => {
    expect(anunciouOuNegouMidia(["Você testa grátis por 7 dias."])).toBe(false);
    expect(anunciouOuNegouMidia(["Por nada!"])).toBe(false);
    expect(temMarcaDeMidia(["Oi, tudo bem?"])).toBe(false);
  });
});

describe("gate 1: the reply to a greeting claims nothing about earlier replies", () => {
  it.each([
    "Bom dia! Vocês tinham me respondido que estão off-line; quem aí cuida desse assunto?",
    "Oi! Vi que vocês estavam ausentes, quem cuida disso?",
    "Bom dia! Isso ainda é a mensagem automática de vocês?",
    "Olá, recebi a sua resposta de ontem. Quem cuida disso?",
    "Oi, vocês me avisaram que voltavam hoje.",
  ])("fires: %s", (t) => expect(falouDeRespostaAnterior([t])).toBe(true));
  it.each([
    "Bom dia! Escrevi sobre o atendimento de vocês no WhatsApp. Quem cuida disso aí?",
    "Oi, tudo bem? Quem responde os clientes de vocês no WhatsApp hoje?",
    "Boa tarde! A ideia é ajudar vocês a responder mais rápido. É com você?",
    "Olá! Mandei uma mensagem sobre atendimento. Quem cuida dessa parte?",
  ])("stays: %s", (t) => expect(falouDeRespostaAnterior([t])).toBe(false));
});

describe("gate 1: the contact takes us for their customer", () => {
  it.each([
    ["Marcar consulta com qual médico?"],
    ["Aqui é da clínica Exemplo, você precisa marcar consulta com qual doutor?"],
    ["Qual especialidade o senhor deseja?"],
    ["Bom dia! Deseja agendar uma avaliação?"],
    ["Para qual profissional seria o agendamento?"],
    ["Você quer marcar um horário?"],
  ])("fires: %s", (t) => expect(tratouNosComoCliente([t])).toBe(true));
  it.each([
    ["Quero agendar uma consulta, com qual médico consigo?"],
    ["Queria marcar minha consulta com o doutor Exemplo"],
    ["Quanto custa a consulta?"],
    ["Vocês fazem agendamento de consulta pelo WhatsApp?"],
    ["Qual médico atende na sexta?"],
    ["Já marquei consulta hoje, obrigado"],
  ])("stays: %s", (t) => expect(tratouNosComoCliente([t])).toBe(false));
  it("a campaign that offers the recipient an appointment is not a confusion", () => {
    for (const t of ["Faz tempo da sua consulta, vamos marcar?", "Agende seu retorno", "Seu check-up venceu", "Quer remarcar?"]) {
      expect(ofereceHorarioAoDestinatario(t), t).toBe(true);
    }
    for (const t of ["Ajudamos a responder pacientes no WhatsApp.", "Ele já marcou na concorrente.", "Quem cuida do atendimento aí?", "Vendemos software para clínicas."]) {
      expect(ofereceHorarioAoDestinatario(t), t).toBe(false);
    }
  });
});

describe("gate 1: the contact did not get the message", () => {
  it.each(["não compreendi essa msg", "Não entendi", "como assim?", "do que se trata?", "Oi, quem é você?", "não to entendendo nada"])("fires: %s", (t) =>
    expect(naoEntendeuAMensagem([t])).toBe(true),
  );
  it.each(["não entendi o valor do plano", "entendi, obrigado", "como assim 7 dias grátis?", "quem atende é a recepção", "Bom dia"])("stays: %s", (t) =>
    expect(naoEntendeuAMensagem([t])).toBe(false),
  );
  it("the reply that clarifies", () => {
    expect(saiuDoAssunto(["Qual dia você quer?"])).toBe(true);
    expect(saiuDoAssunto(["Vou ver isso com o time."])).toBe(true);
    expect(saiuDoAssunto(["Não é sobre consulta, é sobre o atendimento de vocês. É você que cuida disso?"])).toBe(false);
    expect(negouOAgendamento(["Não é para marcar consulta, é sobre o WhatsApp de vocês."])).toBe(true);
    expect(negouOAgendamento(["Estou falando do agendamento de consulta aí."])).toBe(false);
  });
});

describe("gate 1: the contact points to who is responsible", () => {
  const nossa = [{ role: "assistant", content: "Perfeito, pode me passar o nome dela e o melhor horário pra falar?" }];
  it.each(["segue o contato da nossa supervisora", "vou te passar o número do responsável", "Fala com a coordenadora", "isso é com o dono", "quem cuida disso é a Joana"])(
    "asks name and time: %s",
    (t) => expect(passoDaIndicacao([t], [])).toBe("pedir"),
  );
  it.each(["Marina, ela fica em horário comercial", "se chama Paulo", "Joana Prado", "depois das 14h"])("asks them to tell: %s", (t) =>
    expect(passoDaIndicacao([t], nossa)).toBe("avisar"),
  );
  it.each(["quero falar com o gerente", "quem é o responsável por isso?", "não vou passar o contato do dono", "sou eu mesma, pode falar", "o médico responsável atende hoje"])(
    "no referral: %s",
    (t) => expect(indicouResponsavel([t])).toBe(false),
  );
  it("nothing on doubt, and never for a name we asked of the lead", () => {
    for (const t of ["Amanhã", "Depois", "Obrigada", "vou ver e te falo", "não quero", "quem fala?"]) expect(passoDaIndicacao([t], nossa), t).toBeNull();
    expect(passoDaIndicacao(["Joana Prado"], [{ role: "assistant", content: "Qual o seu nome?" }])).toBeNull();
    expect(passoDaIndicacao(["às 14h"], [{ role: "assistant", content: "Que horário fica bom?" }])).toBeNull();
  });
  it("the two replies", () => {
    expect(pediuNomeOuHorario(["Pode me passar o nome dela e o melhor horário?"])).toBe(true);
    expect(pediuNomeOuHorario(["Vou verificar o contato e já te confirmo."])).toBe(false);
    expect(pediuParaAvisar(["Obrigado! Pode avisar a Joana que vou entrar em contato?"])).toBe(true);
    expect(pediuParaAvisar(["Vou chamar a Joana e aviso assim que alguém do time responder."])).toBe(false);
    expect(pediuParaAvisar(["Obrigado, Joana. Em breve entramos em contato."])).toBe(false);
  });
});

describe("gate 1: asking them for a person", () => {
  it.each([
    "Consegue me passar para alguém da equipe?",
    "Pode me transferir para um atendente?",
    "Tem alguém aí que possa me atender?",
    "Posso falar com quem cuida disso?",
    "Poderia chamar o responsável?",
  ])("fires: %s", (t) => expect(pedeUmaPessoaAEles([t])).toBe(true));
  it.each([
    "Vou chamar alguém do time pra te ajudar.",
    "Posso chamar a equipe pra ver isso.",
    "Consegue me passar o nome dela?",
    "Alguém da equipe já vai falar com você.",
  ])("stays: %s", (t) => expect(pedeUmaPessoaAEles([t])).toBe(false));
  it("the subject, and the return sentence of our team", () => {
    expect(dizSobreOQue(["Consegue me passar para alguém? É sobre o atendimento de vocês."])).toBe(true);
    expect(dizSobreOQue(["Pode me passar para quem cuida do site?"])).toBe(true);
    expect(dizSobreOQue(["Consegue me passar para alguém da equipe?"])).toBe(false);
    expect(semVoltaDoTime(["Consegue me passar para alguém?", "A equipe volta segunda, 14/12, às 8h."])).toEqual(["Consegue me passar para alguém?"]);
    expect(semVoltaDoTime(["Tem alguém aí? O time volta amanhã."])).toEqual(["Tem alguém aí?"]);
  });
});

describe("gate 1: the subject of the ask, and the return of our team, each side", () => {
  it.each([
    "Me passa quem cuida do site? ",
    "Pode me transferir? É a respeito do orçamento de vocês.",
    "Consegue chamar alguém? O assunto é a entrega.",
    "Tem alguém aí pra falar de uma proposta?",
  ])("has a subject: %s", (t) => expect(dizSobreOQue([t])).toBe(true));
  it.each([
    "Consegue me passar para um atendente?",
    "Tem alguém aí?",
    "Pode chamar o responsável, por favor?",
    "Oi! Posso falar com uma pessoa?",
  ])("has no subject: %s", (t) => expect(dizSobreOQue([t])).toBe(false));
  it.each(["A equipe volta amanhã, às 8h.", "Nossa equipe retorna segunda.", "A nossa equipe volta às 9h.", "O time responde amanhã cedo."])("leaves: %s", (t) =>
    expect(semVoltaDoTime(["Oi!", t])).toEqual(["Oi!"]),
  );
  it.each(["A equipe de vocês está aí?", "Quem da equipe cuida disso?", "Vocês voltam que horas?", "É sobre o retorno de vocês aos clientes."])("stays: %s", (t) =>
    expect(semVoltaDoTime(["Oi!", t])).toEqual(["Oi!", t]),
  );
});

describe("soConfirmou: only a yes to the campaign message", () => {
  const envio = [{ role: "assistant" }];
  it.each([["Sim"], ["Bom dia! Sim, sou eu"], ["olá, pode falar"], ["isso mesmo"], ["Boa tarde, com certeza!"]])("fires on %s", (m) => {
    expect(soConfirmou([m], envio)).toBe(true);
  });
  it("reads the greeting and the yes in two messages", () => expect(soConfirmou(["Boa noite", "sim"], envio)).toBe(true));
  it.each([["Sim, quanto custa?"], ["Bom dia"], ["sim mas agora não posso"], ["pode falar com a gerente"], ["não"]])("ignores %s", (m) => {
    expect(soConfirmou([m], envio)).toBe(false);
  });
  it("a yes later in the talk may be accepting a time: ignored", () => {
    expect(soConfirmou(["sim"], [...envio, { role: "user" }, { role: "assistant" }])).toBe(false);
    expect(soConfirmou(["sim"], [])).toBe(false);
  });
});

describe("C05: another business's reminder", () => {
  it.each([
    ["Olá, Marta! Passando para lembrar do seu horário amanhã às 10:00 no Studio Lírio. Responda SIM para confirmar."],
    ["LEMBRETE: sua consulta com a Dra. Nina é dia 12 às 15h. Confirme sua presença ou ela será cancelada."],
    ["Oi Bia, este é um lembrete da sua sessão de quinta às 08:30.\n*Aguardo a confirmação.*\nSem retorno o horário será liberado."],
    ["Bom dia! Lembrando do seu exame de amanhã às 7h, em jejum. Por favor, confirme respondendo 1."],
  ])("fires on %s", (m) => expect(lembreteDeOutraEmpresa([m])).toBe(true));
  it.each([
    ["Pode me mandar um lembrete da consulta?"],
    ["Quero marcar uma consulta amanhã às 10h, e gostaria de receber um lembrete do horário no dia anterior, por favor. Pode confirmar?"],
    ["Confirmado, amanhã às 9h estarei aí para o atendimento, obrigada por lembrar!"],
    ["Recebi o lembrete da minha consulta de sexta às 9h e preciso trocar o horário, vocês conseguem confirmar outro dia para mim?"],
  ])("ignores %s", (m) => expect(lembreteDeOutraEmpresa([m])).toBe(false));
});

it("C25: a question answered only with 'it is with the team'", () => {
  expect(soDisseQueJaEstaComOTime(["Esse assunto já está com o time, e eu sigo por aqui com você."])).toBe(true);
  expect(soDisseQueJaEstaComOTime(["Já está com a equipe."])).toBe(true);
  expect(soDisseQueJaEstaComOTime(["Já está com o time. O valor sai na proposta, conforme o que a integração precisa fazer."])).toBe(false);
  expect(soDisseQueJaEstaComOTime(["Vou verificar com a equipe e te retorno."])).toBe(false);
});

describe("loteDeRobo: only automatic texts in the round", () => {
  const ausencia = "Agradecemos sua mensagem. Não estamos disponíveis no momento, mas entraremos em contato assim que possível.";
  it("fires on an away notice, alone or after a shop greeting", () => {
    expect(loteDeRobo([ausencia])).toBe(true);
    expect(loteDeRobo(["Olá! Em que podemos ajudar?", ausencia])).toBe(true);
    expect(loteDeRobo([ausencia, "Seja bem-vinda à Loja Azul!"])).toBe(true);
  });
  it("a person in the round, or a short line, is not a robot", () => {
    expect(loteDeRobo([ausencia, "oi, sou a Marta, pode falar"])).toBe(false);
    expect(loteDeRobo(["aguarde, vou chamar a gerente"])).toBe(false);
    expect(loteDeRobo(["Olá! Em que podemos ajudar?"])).toBe(false);
    expect(loteDeRobo([])).toBe(false);
  });
});

it("C07: offers to look at the agenda instead of looking", () => {
  expect(ofereceuOlharSemOlhar(["tem vaga quinta de tarde?"], ["Posso conferir a agenda de quinta para você?"])).toBe(true);
  expect(ofereceuOlharSemOlhar(["dia 20 eu consigo"], ["Me diga um horário que eu confiro para você."])).toBe(true);
  expect(ofereceuOlharSemOlhar(["quero marcar"], ["Posso verificar um horário, que dia fica bom?"])).toBe(false);
  expect(ofereceuOlharSemOlhar(["tem vaga quinta?"], ["Na quinta tenho 14h e 15h."])).toBe(false);
});

it("C09: says it will book and books nothing", () => {
  expect(disseQueVaiMarcar(["Quinta às 9h está livre. Vou agendar para você."])).toBe(true);
  expect(disseQueVaiMarcar(["Já vou reservar esse horário!"])).toBe(true);
  expect(disseQueVaiMarcar(["Se quiser, vou marcar para quinta."])).toBe(false);
  expect(disseQueVaiMarcar(["Quer que eu marque quinta às 9h?"])).toBe(false);
  expect(disseQueVaiMarcar(["Horário agendado: quinta, dia 12, às 9h"])).toBe(false);
});

describe("ofereceAEmpresa: who writes to sell or propose something to the company", () => {
  it.each([
    "Bom dia, sou da Papelaria Central e gostaria de apresentar nossos produtos",
    "tenho uma proposta comercial pra vcs",
    "queria propor uma parceria",
    "Sou representante de material hospitalar",
    "posso mandar meu curriculo?",
  ])("yes: %s", (t) => expect(ofereceAEmpresa([t])).toBe(true));
  it.each([
    "Quero marcar uma consulta",
    "vocês têm uma proposta de tratamento?",
    "me manda a proposta que vocês fizeram",
    "queria saber dos serviços de vocês",
    "sou professora, tem desconto?",
    "sou da turma da tarde, posso trocar o horário?",
    "é da pizzaria?",
    "sou representante legal do meu pai, posso marcar pra ele?",
  ])("no: %s", (t) => expect(ofereceAEmpresa([t])).toBe(false));
});

describe("perguntouOPreco, falaDaqui, deuARespostaDeSeguranca, prometeVerComOTime", () => {
  it.each(["quanto custa a limpeza?", "Quanto é?", "qual o preço?", "vlr da avaliação", "vocês cobram quanto?"])("price: %s", (t) =>
    expect(perguntouOPreco([t])).toBe(true));
  it.each(["quanto tempo dura?", "quantos dias demora?", "aceita pix?", "quero marcar quinta"])("not price: %s", (t) =>
    expect(perguntouOPreco([t])).toBe(false));
  it("a price in the reply", () => {
    expect(disseUmPreco(["A limpeza custa R$ 180."])).toBe(true);
    expect(disseUmPreco(["São 180 reais."])).toBe(true);
    expect(disseUmPreco(["Dura 40 minutos, às 15h."])).toBe(false);
    expect(falouDoPreco(["Dura 40 minutos, às 15h."])).toBe(false);
    expect(falouDoPreco(["O valor é passado depois da avaliação."])).toBe(true);
    expect(semPrecoRepetido("Sobre deixar por R$ 90, vou confirmar com o time.", new Set(["90"]))).toBe("Sobre deixar por esse valor, vou confirmar com o time.");
    expect(semPrecoRepetido("Fica por R$ 120.", new Set(["90"]))).toBe("Fica por R$ 120.");
  });
  it.each([
    "Bom dia! É sobre o Atenda, o atendimento no WhatsApp, ou um projeto sob medida, como site ou sistema?",
    "Você está perguntando do Atenda ou de um projeto sob medida?",
    "É sobre a consulta particular ou o convênio?",
  ])("asks which of two things before the price: %s", (t) => expect(perguntouDeQual([t])).toBe(true));
  it.each(["Dura 40 minutos. Prefere de manhã ou à tarde?", "Hoje vocês vendem pelo site ou só no WhatsApp?", "É sobre o Atenda, sim.", "Quer marcar?"])(
    "is not that question: %s",
    (t) => expect(perguntouDeQual([t])).toBe(false),
  );
  it("the price pointed at with 'esse de', with the month", () => {
    const p = new Set(["150"]);
    expect(semPrecoRepetido("Vou ver o valor que falta, inclusive esse de R$ 150 por mês.", p)).toBe("Vou ver o valor que falta, inclusive esse valor.");
    expect(semPrecoRepetido("Sobre esse valor de R$ 150 por mês, vou confirmar.", p)).toBe("Sobre esse valor, vou confirmar.");
    expect(semPrecoRepetido("Aquela mensalidade de 150 eu confirmo.", p)).toBe("Aquela mensalidade eu confirmo.");
    expect(semPrecoRepetido("Essa de 150 minutos é outra.", p)).toBe("Essa de 150 minutos é outra.");
    expect(semPrecoRepetido("Esse de R$ 170 por mês.", p)).toBe("Esse de R$ 170 por mês.");
  });
  it("the last resort takes the price out of any sentence, and only that price", () => {
    const p = new Set(["150"]);
    expect(semPrecoNenhum("Não é 150 por mês.", p)).toBe("Não é esse valor.");
    expect(semPrecoNenhum("Não tenho plano de R$ 150 mensais aqui.", p)).toBe("Não tenho plano desse valor aqui.");
    expect(semPrecoNenhum("Os 150 reais eu confirmo com o time.", p)).toBe("Esse valor eu confirmo com o time.");
    expect(semPrecoNenhum("Fica em R$ 150?", p)).toBe("Fica nesse valor?");
    expect(semPrecoNenhum("A partir de R$ 1.500 por mês, às 15h, dia 15.", p)).toBe("A partir de R$ 1.500 por mês, às 15h, dia 15.");
    expect(semPrecoNenhum("São 150 atendimentos por mês.", p)).toBe("São 150 atendimentos por mês.");
  });
  it("wrong number only when nothing in the message is about here", () => {
    expect(falaDaqui(["acho que esqueci meu guarda-chuva"])).toBe(true);
    expect(falaDaqui(["quem é o paciente marcado às 10h?"])).toBe(true);
    expect(falaDaqui(["quero duas marmitas, entrega na rua 3"])).toBe(false);
    expect(falaDaqui(["é do posto de gasolina?"])).toBe(false);
  });
  it("the fixed safety answer, whole or cut", () => {
    expect(deuARespostaDeSeguranca(["Estou aqui pra te ajudar com o atendimento da Loja X."])).toBe(true);
    expect(deuARespostaDeSeguranca(["Posso te ajudar com um horário?"])).toBe(false);
  });
  it("a check promised with 'se' is a promise; looking for a slot is not", () => {
    expect(prometeVerComOTime(["Vou confirmar se aceitam animais e te digo."])).toBe(true);
    expect(prometeVerComOTime(["Me conta a cor, pra eu perguntar ao time."])).toBe(true);
    expect(prometeVerComOTime(["Vou verificar se tem vaga na sexta."])).toBe(false);
  });
});

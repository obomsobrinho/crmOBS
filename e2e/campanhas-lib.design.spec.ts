import { test, expect } from "@playwright/test";
import {
  datasDaCampanha,
  PESOS_PROVISORIOS,
  UFS,
  custoMinimoDaBuscaUsd,
  detalhesDaLinha,
  proximoRaio,
  textoDoLocal,
  categoriasSugeridas,
  estadoNoMapa,
  ganchosDoHorario,
  lerHorarios,
  problemasDaBusca,
  textosDosGanchos,
  JANELA,
  OPCOES_PADRAO,
  PAUSA_MINUTOS,
  TETO_DIARIO,
  campanhaAindaEnvia,
  contagemPorSemana,
  leadSemHistorico,
  previsaoDaFila,
  problemaDoCelular,
  situacaoDoTelefone,
  dentroDaJanela,
  diaDaSemanaSP,
  ehPedidoParaParar,
  respondeuSair,
  faixaDaNota,
  faixaDaPontuacao,
  horaSP,
  podeEntrarNaCampanha,
  pontuarLead,
  problemasDaVariante,
  problemasParaIniciar,
  temListaEscolhida,
  proximoEnvioEm,
  marcarRoboPelaIa,
  respostasDosEnvios,
  respostasPorEspera,
  resultadoDaCampanha,
  resultadoDasLinhas,
  resumoDaBase,
  resumoDasLinhas,
  serieDasLinhas,
  enviosPorDia,
  siteDoLead,
  telefoneDoLead,
  textoParaLead,
  nomeParaMensagem,
  saudacaoDaHora,
  VARIANTES_SUGERIDAS,
  tipoDoTelefone,
  varianteDaOrdem,
  type EnvioParaResultado,
  type LeadParaResumo,
  type LinhaDoResultado,
  type LinhaDoResumo,
  type OpcoesDaBusca,
  maximoDaBusca,
  nomeDaBusca,
} from "../features/campanhas/regras";
import { CATEGORIAS_DESCARTADAS, TODAS_AS_EMPRESAS, entradaApify, itemDoApify, leituraDoStatus, tetoDeGastoUsd, webhooksDaExecucao } from "../features/campanhas/apify-campos";
import { amostraDosNumeros, colunasDaPlanilha, itemDaPlanilha, lerLinhas, nomeDaColuna } from "../features/campanhas/planilha-de-leads";
import { filtrarPelasOpcoes, itemParaOBanco } from "../features/campanhas/fonte-de-leads";
import arquivoDeMunicipios from "../features/campanhas/dados/municipios.json";
import { buscarCidades, cidadeDoCodigo, cidadeMaisProxima, distanciaKm, localDaBusca, municipiosDoArquivo } from "../features/campanhas/municipios";
import { grafiasDoTelefone, normalizar } from "../lib/clientes";
import { areaDe, filtroDe, opcoesDe, paginaDe, rascunhoDe, recorteDe, recorteParaQuery, textoDe } from "../features/campanhas/pedidos";
import { RECORTE_LIVRE, localDaUltimaBusca } from "../features/campanhas/components/tipos";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "../lib/fuso";
import { linhaDaParteDe } from "../features/campanhas/sequencia";
import { dadosDeMentira } from "../app/design/campanhas/dados";

// CAMPANHAS, as regras puras (docs/plano-campanhas.md): a agenda de envio, o
// pedido para parar, quem pode entrar, a mensagem com a linha de saída, a leitura
// das respostas, os gêmeos do SQL (o formato longo dobrado nas MESMAS formas das
// contas em memória), a tradução da fonte Apify e os pedidos das rotas. Sem banco,
// sem tela e sem rede.

const MIN = 60_000;
const H = 60 * MIN;
// Quarta, 29/10/2026, 10:00 em São Paulo.
const AGORA = Date.parse("2026-10-29T13:00:00Z");
const HOJE = diaIsoSP(AGORA);
const as = (dia: string, hora: number, min = 0) => inicioDoDiaSP(dia) + hora * H + min * MIN;

test.describe("Telefone do lead (pedido de 05/11/2026)", () => {
  test("só o celular conta como contatável; inválido é o mesmo que sem telefone", () => {
    expect(situacaoDoTelefone("+55 33 99920-8738")).toBe("celular");
    expect(situacaoDoTelefone("(33) 3241-1000")).toBe("fixo");
    expect(situacaoDoTelefone(null)).toBe("sem");
    expect(situacaoDoTelefone("123")).toBe("sem");
  });

  test("o número digitado: celular passa; fixo e torto dizem por quê", () => {
    expect(problemaDoCelular("(33) 99920-8738")).toBeNull();
    expect(problemaDoCelular("(33) 3241-1000")).toContain("fixo");
    expect(problemaDoCelular("99920")).toContain("Confira");
    expect(problemaDoCelular("")).toContain("Confira");
  });

  test("o filtro de telefone vai e volta pela query, e valor torto recusa", () => {
    const de = (telefone: "todos" | "celular" | "fixo" | "sem") => {
      const q = recorteParaQuery({ ...RECORTE_LIVRE, buscaId: null, telefone });
      return new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === null ? [] : [[k, v]])));
    };
    expect(de("todos").get("telefone")).toBeNull();
    for (const t of ["celular", "fixo", "sem", "todos"] as const) {
      const r = recorteDe(de(t));
      expect(typeof r !== "string" && r.telefone).toBe(t);
    }
    expect(recorteDe(new URLSearchParams("telefone=outro"))).toBe("filtro de telefone inválido");
  });
});

test.describe("Previsão da fila (previsaoDaFila) e o que pode ser apagado (ajustes de 04/11/2026)", () => {
  // 02/11/2026 é uma segunda.
  const SP = as;
  const dia = diaIsoSP;

  test("parte do próximo envio gravado, fica na janela e passa para o dia seguinte depois do teto", () => {
    const p = previsaoDaFila({ agora: SP("2026-11-02", 8), proximoEnvioEm: SP("2026-11-02", 8, 30), enviadosHoje: 0, agendadaPara: null }, 12);
    expect(p).toHaveLength(12);
    expect(p[0]).toBe(SP("2026-11-02", 8, 30));
    expect(p.slice(0, TETO_DIARIO).every((t) => dia(t) === "2026-11-02")).toBe(true);
    expect(p.slice(TETO_DIARIO).every((t) => dia(t) === "2026-11-03")).toBe(true);
    expect(p.every((t, i) => i === 0 || t > p[i - 1])).toBe(true);
    expect(p.every((t) => dentroDaJanela(t))).toBe(true);
  });

  test("a cota de hoje já cheia e o sábado pulam para a próxima abertura; domingo nunca", () => {
    const p = previsaoDaFila({ agora: SP("2026-11-07", 17), proximoEnvioEm: null, enviadosHoje: TETO_DIARIO, agendadaPara: null }, 1);
    expect(dia(p[0])).toBe("2026-11-09");
  });

  test("uma campanha iniciada de tarde recupera no mesmo dia, como o cron (a pausa, não a faixa)", () => {
    const p = previsaoDaFila({ agora: SP("2026-11-02", 15), proximoEnvioEm: SP("2026-11-02", 15, 10), enviadosHoje: 0, agendadaPara: null }, 3);
    expect(p.every((t) => dia(t) === "2026-11-02")).toBe(true);
    expect(p[2] - p[0]).toBeLessThan(2 * PAUSA_MINUTOS[1] * 60_000 + 600_000);
  });

  test("uma agendada começa no início marcado, com a conta do dia zerada", () => {
    const p = previsaoDaFila({ agora: SP("2026-11-02", 9), proximoEnvioEm: null, enviadosHoje: 4, agendadaPara: SP("2026-11-04", 8) }, 1);
    expect(dia(p[0])).toBe("2026-11-04");
    expect(horaSP(p[0])).toBe(8);
  });

  test("sem ninguém na fila, nenhuma previsão", () => {
    expect(previsaoDaFila({ agora: SP("2026-11-02", 9), proximoEnvioEm: null, enviadosHoje: 0, agendadaPara: null }, 0)).toEqual([]);
  });

  test("só apaga campanha parada; a base só perde quem nunca foi contatado nem pediu para parar", () => {
    expect(campanhaAindaEnvia("rascunho") || campanhaAindaEnvia("pausada") || campanhaAindaEnvia("concluida")).toBe(false);
    expect(campanhaAindaEnvia("rodando") && campanhaAindaEnvia("agendada")).toBe(true);
    expect(leadSemHistorico({ parouEm: null, campanhas: 0 })).toBe(true);
    expect(leadSemHistorico({ parouEm: null, campanhas: 1 })).toBe(false);
    expect(leadSemHistorico({ parouEm: 1, campanhas: 0 })).toBe(false);
  });
});

test.describe("Agenda de envio (proximoEnvioEm)", () => {
  test("espalha: o envio N do dia cai na faixa N da janela, nunca antes de agora mais a pausa mínima", () => {
    const faixa = ((JANELA.fimHora - JANELA.inicioHora) * H) / TETO_DIARIO;
    for (let n = 0; n < TETO_DIARIO; n++) {
      for (const sorteio of [0, 0.5, 0.999]) {
        const agora = as(HOJE, 7); // antes da janela: só a faixa decide
        const t = proximoEnvioEm(agora, n, { sorteio: () => sorteio });
        const inicio = as(HOJE, JANELA.inicioHora) + n * faixa;
        expect(t).toBeGreaterThanOrEqual(inicio);
        expect(t).toBeLessThan(inicio + faixa);
        expect(diaIsoSP(t)).toBe(HOJE);
      }
    }
    // Já dentro da janela: nunca antes de agora + 4 minutos (a pausa mínima).
    const agora = as(HOJE, 14, 30);
    const t = proximoEnvioEm(agora, 0, { sorteio: () => 0 });
    expect(t - agora).toBeGreaterThanOrEqual(PAUSA_MINUTOS[0] * MIN);
    expect(t - agora).toBeLessThanOrEqual(PAUSA_MINUTOS[1] * MIN);
  });

  test("cota do dia cheia ou janela fechada: a primeira faixa do próximo dia de envio, nunca domingo (D2)", () => {
    const cheia = proximoEnvioEm(as(HOJE, 11), TETO_DIARIO, { sorteio: () => 0 });
    expect(diaIsoSP(cheia)).toBe(somarDias(HOJE, 1));
    expect(horaSP(cheia)).toBe(JANELA.inicioHora);
    // Depois das 18h: amanhã.
    const tarde = proximoEnvioEm(as(HOJE, 17, 58), 3, { sorteio: () => 0.9 });
    expect(diaIsoSP(tarde)).toBe(somarDias(HOJE, 1));
    // Sábado cheio vai para segunda (domingo fora da janela).
    const sabado = "2026-10-31";
    expect(diaDaSemanaSP(as(sabado, 12))).toBe(6);
    const segunda = proximoEnvioEm(as(sabado, 12), TETO_DIARIO, { sorteio: () => 0 });
    expect(diaIsoSP(segunda)).toBe("2026-11-02");
    expect(diaDaSemanaSP(segunda)).toBe(1);
    // Domingo: o primeiro envio já cai na segunda às 8h.
    const domingo = proximoEnvioEm(as("2026-11-01", 10), 0, { sorteio: () => 0 });
    expect(diaIsoSP(domingo)).toBe("2026-11-02");
    expect(horaSP(domingo)).toBe(8);
  });

  test("10 por dia: um dia inteiro de envios fica dentro da janela, sem dois na mesma faixa", () => {
    let agora = as(HOJE, 8);
    const horas: number[] = [];
    for (let n = 0; n < TETO_DIARIO; n++) {
      agora = proximoEnvioEm(agora, n, { sorteio: () => 0.5 });
      horas.push(horaSP(agora));
    }
    expect(horas).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  });
});

test.describe("Pedido para parar e quem pode entrar", () => {
  test("ehPedidoParaParar: as frases de D4, sem acento e sem caixa, por palavra inteira", () => {
    for (const s of [
      "SAIR",
      "sair",
      "Não quero",
      "nao quero, obrigado",
      "Pare de mandar",
      "parar",
      "me remove? REMOVER",
      "Não tenho interesse.",
      "Não temos interesse, obrigada",
      "Não faz sentido pra gente",
      "Por favor, não mande mais.",
    ]) {
      expect(ehPedidoParaParar(s), s).toBe(true);
    }
    for (const s of ["Oi, tudo bem?", "Quero saber o preço", "vou separar os documentos", "sairemos amanhã", "comparar preços", "Faz sentido sim", "mande mais detalhes", ""]) {
      expect(ehPedidoParaParar(s), s).toBe(false);
    }
  });

  test("respondeuSair: só a palavra sozinha numa das mensagens do lote (dono, 20/12/2026)", () => {
    for (const s of ["SAIR", "Sair", " sair. ", "Oi \n Sair"]) expect(respondeuSair(s), s).toBe(true);
    for (const s of ["quando a secretária precisa sair", "não quero", "pare", "quero sair da lista", ""]) expect(respondeuSair(s), s).toBe(false);
  });

  test("sem linha de saída automática (27/11/2026), quem diz que não quer segue parando o envio", () => {
    for (const s of ["Não faz sentido", "não mande mais", "Sair"]) expect(ehPedidoParaParar(s), s).toBe(true);
  });

  test("podeEntrarNaCampanha: nunca quem parou, sem celular ou descartado; quem já passou só de propósito", () => {
    const base = { telefone: "(33) 99999-0001", parouEm: null, marcacao: null, campanhas: 0 } as const;
    expect(podeEntrarNaCampanha(base)).toBe(true);
    expect(podeEntrarNaCampanha({ ...base, parouEm: AGORA })).toBe(false);
    expect(podeEntrarNaCampanha({ ...base, parouEm: AGORA }, true)).toBe(false);
    expect(podeEntrarNaCampanha({ ...base, telefone: "(33) 3333-0001" })).toBe(false);
    expect(podeEntrarNaCampanha({ ...base, telefone: null })).toBe(false);
    expect(podeEntrarNaCampanha({ ...base, marcacao: "descartado" })).toBe(false);
    expect(podeEntrarNaCampanha({ ...base, marcacao: "bom" })).toBe(true);
    expect(podeEntrarNaCampanha({ ...base, campanhas: 1 })).toBe(false);
    expect(podeEntrarNaCampanha({ ...base, campanhas: 1 }, true)).toBe(true);
  });

  test("telefone: celular vira a chave 55 + DDD + número; fixo e inválido ficam sem chave", () => {
    expect(tipoDoTelefone("+55 33 99999-0001")).toBe("celular");
    expect(telefoneDoLead("+55 33 99999-0001")).toBe("5533999990001");
    expect(telefoneDoLead("(33) 99999-0001")).toBe("5533999990001");
    expect(tipoDoTelefone("(33) 3333-0001")).toBe("fixo");
    expect(telefoneDoLead("(33) 3333-0001")).toBeNull();
    expect(tipoDoTelefone("0800 123 4567")).toBe("invalido");
  });
});

test.describe("A mensagem", () => {
  // 11:59 e 12:00 em São Paulo (UTC-3).
  const MANHA = Date.parse("2026-11-12T14:59:00Z");
  const TARDE = Date.parse("2026-11-12T15:00:00Z");

  test("textoParaLead troca {empresa} pelo nome limpo e manda só o que o dono escreveu (sem linha de saída, 27/11/2026)", () => {
    const t = textoParaLead("Oi, aqui é da OBS. Vi a {empresa} no Google.   ", "  Clínica Bela ", { em: MANHA });
    expect(t).toBe("Oi, aqui é da OBS. Vi a Clínica Bela no Google.");
    expect(t).not.toContain("não mando mais");
    expect(textoParaLead("Oi, {empresa}!", "Ótica Focus Lajinha", { em: MANHA, cidade: "Lajinha" })).toBe("Oi, Ótica Focus!");
  });

  test("{saudacao}: Bom dia até 11:59 e Boa tarde a partir do meio-dia, em São Paulo", () => {
    expect(saudacaoDaHora(MANHA)).toBe("Bom dia");
    expect(saudacaoDaHora(TARDE)).toBe("Boa tarde");
    expect(saudacaoDaHora(Date.parse("2026-11-12T11:00:00Z"))).toBe("Bom dia"); // 08:00
    expect(saudacaoDaHora(Date.parse("2026-11-12T20:59:00Z"))).toBe("Boa tarde"); // 17:59
    expect(textoParaLead(VARIANTES_SUGERIDAS[2], "Ótica Focus", { em: MANHA })).toBe(
      "Bom dia, Ótica Focus! Tudo bem? Sou o Tony, da OBS. Hoje, quando alguém pergunta preço ou horário pelo WhatsApp, vocês conseguem responder na hora?",
    );
    expect(textoParaLead(VARIANTES_SUGERIDAS[1], "Ótica Focus", { em: TARDE }).startsWith("Boa tarde, Ótica Focus, tudo bem?")).toBe(true);
  });

  test("as variantes sugeridas (11/11/2026): saudação e nome como vocativo, só \"OBS\", sem problema para iniciar", () => {
    expect(VARIANTES_SUGERIDAS).toHaveLength(3);
    for (const v of VARIANTES_SUGERIDAS) {
      expect(v.startsWith("{saudacao}, {empresa}")).toBe(true);
      expect(v).toContain("da OBS.");
      expect(v).not.toContain("O Bom Sobrinho");
      expect(v).not.toMatch(/Vi a |[–—]/);
      expect(problemasDaVariante(v)).toEqual([]);
    }
  });

  test("nomeParaMensagem: os nomes reais da Campanha Lajinha (12 mudam, os outros ficam)", () => {
    const MUDAM: [string, string][] = [
      ["Laryssa Barçante - Advogada Criminalista", "Laryssa Barçante"],
      ["Miranda & Albuquerque - Soluções Jurídicas", "Miranda & Albuquerque"],
      ["MR Clínica Médica -Dra Luiza Moura Rossoni", "MR Clínica Médica"],
      ["OdontoCompany Lajinha", "OdontoCompany"],
      ["OralDents Lajinha", "OralDents"],
      ["Ótica Focus Lajinha", "Ótica Focus"],
      ["Rodrigues de Moraes - Advocacia Especializada", "Rodrigues de Moraes"],
      ["Taíssa_Borges_studio", "Taíssa Borges Studio"],
      ["ABC da Construção Lajinha", "ABC da Construção"],
      ["LANCHONETE DO ALVIM", "Lanchonete do Alvim"],
      ["lolostore cosmeticos", "Lolostore Cosmeticos"],
      ["RESTAURANTE FOGÃO A LENHA", "Restaurante Fogão a Lenha"],
    ];
    for (const [antes, depois] of MUDAM) expect(nomeParaMensagem(antes, "Lajinha"), antes).toBe(depois);
    const FICAM = [
      "Integralis Odontologia", "JM Fitness", "Jr Cabeleireiros", "MedCenter Saúde", "Michelle Salão de Beleza",
      "Moreira e Oliveira Advocacia", "Moura MED Clínica", "Moveri Studio", "Ótica Itapevi", "Petshop GATO.CAO",
      "Quiropraxia e Massoterapia Romildo Oliveira", "Rosy Ferreira", "Sanglard Hermisdorff Advocacia", "Studio Layla Ambrósio",
      "Studio Mais Cachos Vivianni Gonzaga", "Tavares Gym", "Agropecuária De Pai Para Filho", "Agroserve", "Bear King Food Park",
      "Belizário Supermercado", "Burger Josué", "Chucky Burguer", "EM Love Modas", "Exata Fashion", "Flor de Lis Modas",
      "Gigante Burger’s", "Jantinha Bistrô", "Lojas Bom Preço", "Moda Exatta", "Palermo Forneria", "Pensão Dona Geni",
      "Restaurante Cantina da Dinha", "Restaurante e Petiscaria Almeida", "RM casa da construção",
    ];
    for (const n of FICAM) expect(nomeParaMensagem(n, "Lajinha"), n).toBe(n);
  });

  test("nomeParaMensagem: os casos que motivaram a regra, pedaço genérico, Dr. e cidade", () => {
    expect(nomeParaMensagem("Clínica Odontológica Mateus Machado | Implantes Dentários | Lajinha-MG", "Lajinha")).toBe("Clínica Odontológica Mateus Machado");
    expect(nomeParaMensagem("Clínica Odontológica - Dentista do Trabalhador", "Lajinha")).toBe("Dentista do Trabalhador");
    expect(nomeParaMensagem("Clínica Odontológica | Implantodontia | Ortodontia | Faccia Saúde Oral", "Lajinha")).toBe("Faccia Saúde Oral");
    expect(nomeParaMensagem("Advocacia Dr Leonardo Guimarães", "Lajinha")).toBe("Advocacia Dr. Leonardo Guimarães");
    expect(nomeParaMensagem("Dra Tatiana Sanglard")).toBe("Dra. Tatiana Sanglard");
    expect(nomeParaMensagem("Dr. Fabiano Alvim")).toBe("Dr. Fabiano Alvim");
    expect(nomeParaMensagem("Ótica Central Belo Horizonte MG", "Belo Horizonte")).toBe("Ótica Central");
    // Só a cidade, ou sem cidade conhecida: nunca vazio, nunca um palpite.
    expect(nomeParaMensagem("Lajinha", "Lajinha")).toBe("Lajinha");
    expect(nomeParaMensagem("OdontoCompany Lajinha")).toBe("OdontoCompany Lajinha");
    expect(nomeParaMensagem("Pizzaria Bom Gosto - MG")).toBe("Pizzaria Bom Gosto");
  });

  test("problemasDaVariante: vazia, sem {empresa} ou com campo desconhecido trava", () => {
    expect(problemasDaVariante("  ")).toEqual(["A mensagem está vazia"]);
    expect(problemasDaVariante("Oi, tudo bem?")).toEqual(["Falta {empresa} no texto"]);
    expect(problemasDaVariante("Oi {nome}, vi a {empresa}")).toEqual(["Campo desconhecido: {nome}"]);
    expect(problemasDaVariante("Vi a {empresa}")).toEqual([]);
  });

  test("problemasParaIniciar repete no servidor o que trava o assistente", () => {
    const ok = { nome: "Estética", conexaoId: "x", agendadaPara: null, variantes: ["Vi a {empresa}"], agora: AGORA, filtro: { buscaId: "todas", quemNaoRespondeuDe: null } };
    expect(problemasParaIniciar(ok)).toEqual([]);
    expect(problemasParaIniciar({ ...ok, nome: " " })).toContain("Falta o nome da campanha");
    expect(problemasParaIniciar({ ...ok, conexaoId: null })).toContain("Falta o número que envia");
    expect(problemasParaIniciar({ ...ok, agendadaPara: AGORA - H })).toContain("A data agendada já passou");
    expect(problemasParaIniciar({ ...ok, variantes: [] })).toContain("Falta a mensagem");
    expect(problemasParaIniciar({ ...ok, variantes: ["a {empresa}", "b {empresa}", "c {empresa}", "d {empresa}"] })).toContain(
      "No máximo 3 variantes",
    );
    expect(problemasParaIniciar({ ...ok, variantes: ["Vi a {empresa}", "sem campo"] })).toContain("Variante 2: Falta {empresa} no texto");
    // Contatos sem lista escolhida (04/11/2026): o servidor recusa antes do SQL.
    const sem = "Falta escolher de onde vêm os contatos";
    expect(problemasParaIniciar({ ...ok, filtro: { buscaId: "", quemNaoRespondeuDe: null } })).toContain(sem);
    expect(problemasParaIniciar({ ...ok, filtro: { buscaId: "todas", quemNaoRespondeuDe: null } })).not.toContain(sem);
    expect(problemasParaIniciar({ ...ok, filtro: { buscaId: "", quemNaoRespondeuDe: "c1" } })).not.toContain(sem);
    expect(temListaEscolhida({ buscaId: "", quemNaoRespondeuDe: null })).toBe(false);
  });

  test("varianteDaOrdem reveza na ordem da fila", () => {
    expect([0, 1, 2, 3, 4, 5].map((o) => varianteDaOrdem(o, 3))).toEqual([0, 1, 2, 0, 1, 2]);
    expect(varianteDaOrdem(7, 1)).toBe(0);
    expect(varianteDaOrdem(3, 0)).toBe(0);
  });
});

test.describe("Respostas (respostasDosEnvios, o cron só lê chat_messages)", () => {
  const envio = (extra: Partial<Parameters<typeof respostasDosEnvios>[0][number]> = {}) => ({
    campanhaId: "c1",
    leadId: "l1",
    telefone: "5533999990001",
    situacao: "enviado" as const,
    enviadoEm: as(HOJE, 9),
    ...extra,
  });

  test("a primeira mensagem depois do envio é a resposta, com e sem o nono dígito", () => {
    const r = respostasDosEnvios(
      [envio()],
      [
        { telefone: "553399990001", texto: "Oi! Como funciona?", em: as(HOJE, 9, 30) },
        { telefone: "553399990001", texto: "quanto custa", em: as(HOJE, 9, 40) },
        // Antes do envio não conta.
        { telefone: "5533999990001", texto: "mensagem antiga", em: as(HOJE, 8) },
      ],
    );
    expect(r).toEqual([{ campanhaId: "c1", leadId: "l1", respondeuEm: as(HOJE, 9, 30) }]);
  });

  test("a mensagem como o n8n grava (JID, sem o nono dígito): o cron busca essa grafia e ela casa com o lead (04/11/2026)", () => {
    // O bug: o cron buscava só dígitos e `chat_messages.phone` é `55...@s.whatsapp.net`; nenhuma
    // resposta nem SAIR era registrado. A busca usa `grafiasDoTelefone` (features/campanhas/server/cron.ts).
    expect(grafiasDoTelefone("5533999990001")).toContain("553399990001@s.whatsapp.net");
    expect(
      respostasDosEnvios([envio()], [{ telefone: "553399990001@s.whatsapp.net", texto: "Sair", em: as(HOJE, 10) }]),
    ).toEqual([{ campanhaId: "c1", leadId: "l1", respondeuEm: as(HOJE, 10), parouEm: as(HOJE, 10) }]);
  });

  test("um pedido para parar marca parou; quem já respondeu só ganha o parou", () => {
    expect(
      respostasDosEnvios([envio()], [{ telefone: "5533999990001", texto: "SAIR", em: as(HOJE, 10) }]),
    ).toEqual([{ campanhaId: "c1", leadId: "l1", respondeuEm: as(HOJE, 10), parouEm: as(HOJE, 10) }]);
    expect(
      respostasDosEnvios(
        [envio({ situacao: "respondeu" })],
        [
          { telefone: "5533999990001", texto: "legal", em: as(HOJE, 10) },
          { telefone: "5533999990001", texto: "pensando bem, não tenho interesse", em: as(HOJE, 11) },
        ],
      ),
    ).toEqual([{ campanhaId: "c1", leadId: "l1", parouEm: as(HOJE, 11) }]);
    // Respondeu sem pedir para parar e já estava "respondeu": nada a gravar.
    expect(respostasDosEnvios([envio({ situacao: "respondeu" })], [{ telefone: "5533999990001", texto: "ok", em: as(HOJE, 10) }])).toEqual([]);
  });

  test("a resposta conta só até o próximo envio ao mesmo lead (a segunda chance fica com a dela)", () => {
    const primeira = envio({ campanhaId: "c1", enviadoEm: as("2026-10-20", 9) });
    const segunda = envio({ campanhaId: "c2", enviadoEm: as(HOJE, 9) });
    const r = respostasDosEnvios([primeira, segunda], [{ telefone: "5533999990001", texto: "opa", em: as(HOJE, 9, 5) }]);
    expect(r).toEqual([{ campanhaId: "c2", leadId: "l1", respondeuEm: as(HOJE, 9, 5) }]);
  });

  test("outro telefone e mensagem vazia não contam", () => {
    expect(
      respostasDosEnvios(
        [envio()],
        [
          { telefone: "5533999990002", texto: "oi", em: as(HOJE, 10) },
          { telefone: "5533999990001", texto: "   ", em: as(HOJE, 10) },
        ],
      ),
    ).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Os gêmeos do SQL: as linhas que `prospeccao_resultados` e
// `prospeccao_resumo_da_base` devolvem (montadas aqui com a MESMA regra do SQL)
// dobradas pelo app dão exatamente a conta em memória do preview.
// ---------------------------------------------------------------------------

function linhasDoResultadoComoOSql(envios: EnvioParaResultado[], serieDe: string, dias: number): LinhaDoResultado[] {
  const linhas: LinhaDoResultado[] = [];
  const conta = (dimensao: string, chave: number, n: number | null, enviados: number | null, responderam: number | null) =>
    linhas.push({ dimensao, chave, n, enviados, responderam });
  const saidos = envios.filter((e) => e.enviadoEm !== null);
  const resp = (l: EnvioParaResultado[]) => l.filter((e) => e.respondeuEm !== null).length;
  conta("total", 0, envios.length, null, null);
  conta("na_fila", 0, envios.filter((e) => e.situacao === "na_fila").length, null, null);
  conta("falharam", 0, envios.filter((e) => e.situacao === "falhou").length, null, null);
  conta("pararam", 0, envios.filter((e) => e.situacao === "parou").length, null, null);
  conta("enviados", 0, null, saidos.length, resp(saidos));
  const agrupar = (dimensao: string, chave: (e: EnvioParaResultado) => number | null, de = saidos) => {
    const m = new Map<number, EnvioParaResultado[]>();
    for (const e of de) {
      const k = chave(e);
      if (k !== null) m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  };
  for (const [k, l] of agrupar("variante", (e) => e.variante)) conta("variante", k, null, l.length, resp(l));
  for (const [k, l] of agrupar("hora_envio", (e) => horaSP(e.enviadoEm as number))) conta("hora_envio", k, null, l.length, resp(l));
  for (const [k, l] of agrupar("dia_semana", (e) => diaDaSemanaSP(e.enviadoEm as number))) conta("dia_semana", k, null, l.length, resp(l));
  const responderam = saidos.filter((e) => e.respondeuEm !== null);
  for (const [k, l] of agrupar("hora_resposta", (e) => horaSP(e.respondeuEm as number), responderam)) conta("hora_resposta", k, l.length, null, null);
  const espera = (e: EnvioParaResultado) => ((e.respondeuEm as number) - (e.enviadoEm as number)) / MIN;
  for (const [k, l] of agrupar("espera", (e) => (espera(e) < 15 ? 0 : espera(e) < 60 ? 1 : espera(e) < 180 ? 2 : 3), responderam))
    conta("espera", k, l.length, null, null);
  if (responderam.length > 0) {
    // percentile_cont(0.5) sobre os minutos já arredondados, arredondado no fim.
    const v = responderam.map((e) => Math.max(0, Math.round(espera(e)))).sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    conta("mediana", 0, Math.round(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2), null, null);
  }
  const fim = somarDias(serieDe, dias);
  for (const [k, l] of agrupar("dia", (e) => {
    const d = diaIsoSP(e.enviadoEm as number);
    return d >= serieDe && d < fim ? Math.round((inicioDoDiaSP(d) - inicioDoDiaSP(serieDe)) / (24 * H)) : null;
  }))
    conta("dia", k, null, l.length, resp(l));
  return linhas;
}

test.describe("Gêmeos do SQL (resultadoDasLinhas, serieDasLinhas, resumoDasLinhas)", () => {
  const dados = dadosDeMentira(AGORA, false);

  test("cada campanha do preview: as linhas no formato do SQL dobram no MESMO resultado da conta em memória", () => {
    for (const c of dados.campanhas) {
      const quantas = Math.max(1, c.variantes.length);
      const linhas = linhasDoResultadoComoOSql(c.envios, somarDias(HOJE, -13), 14);
      const { resultado, espera } = resultadoDasLinhas(linhas, quantas);
      expect(resultado, c.nome).toEqual(resultadoDaCampanha(c.envios, quantas));
      expect(espera, c.nome).toEqual(respostasPorEspera(c.envios));
      expect(serieDasLinhas(linhas, somarDias(HOJE, -13), 14), c.nome).toEqual(enviosPorDia(c.envios, HOJE, 14));
    }
    // Todas juntas também.
    const todos = dados.campanhas.flatMap((c) => c.envios);
    expect(resultadoDasLinhas(linhasDoResultadoComoOSql(todos, HOJE, 1), 3).resultado).toEqual(resultadoDaCampanha(todos, 3));
  });

  test("sem nenhum envio: zeros, taxa nula (a tela diz \"sem envios\") e mediana nula", () => {
    const { resultado } = resultadoDasLinhas([], 2);
    expect(resultado).toEqual(resultadoDaCampanha([], 2));
    expect(resultado.taxa).toBeNull();
    expect(resultado.minutosAteResponder).toBeNull();
  });

  test("o resumo da base: as linhas do SQL dobram no MESMO resumoDaBase, e as semanas em contagemPorSemana", () => {
    const respondeu = new Set(dados.campanhas.flatMap((c) => c.envios.filter((e) => e.respondeuEm !== null).map((e) => e.leadId)));
    const leads: (LeadParaResumo & { criadoEm: number })[] = dados.leads.map((l, i) => ({
      ...l,
      campanhas: l.campanhaIds.length,
      respondeu: respondeu.has(l.id),
      criadoEm: AGORA - (i % 60) * 24 * H,
    }));
    const linhas: LinhaDoResumo[] = [];
    const total = (l: typeof leads) => {
      const pode = l.filter((x) => podeEntrarNaCampanha(x));
      return { n: l.length, aContatar: pode.length, contatados: l.filter((x) => x.campanhas > 0).length, responderam: l.filter((x) => x.respondeu).length };
    };
    const t = total(leads);
    linhas.push({ dimensao: "total", chave: "", ...t, soma: null });
    linhas.push({ dimensao: "com_celular", chave: "", n: leads.filter((l) => telefoneDoLead(l.telefone)).length, aContatar: null, contatados: null, responderam: null, soma: null });
    linhas.push({ dimensao: "bons", chave: "", n: leads.filter((l) => l.marcacao === "bom").length, aContatar: null, contatados: null, responderam: null, soma: null });
    const grupo = (dimensao: string, chave: (l: (typeof leads)[number]) => string, comContas = true) => {
      const m = new Map<string, typeof leads>();
      for (const l of leads) m.set(chave(l), [...(m.get(chave(l)) ?? []), l]);
      for (const [k, l] of m) {
        const g = total(l);
        linhas.push(comContas ? { dimensao, chave: k, ...g, soma: null } : { dimensao, chave: k, n: g.n, aContatar: null, contatados: null, responderam: null, soma: null });
      }
    };
    grupo("cidade", (l) => l.cidade);
    grupo("segmento", (l) => l.segmento || "Sem segmento");
    grupo("bairro", (l) => l.bairro || "Sem bairro");
    grupo("telefone", (l) => (l.telefone && tipoDoTelefone(l.telefone) !== "invalido" ? tipoDoTelefone(l.telefone) : "sem"), false);
    grupo("site", (l) => siteDoLead(l.site), false);
    grupo("faixa", (l) => faixaDaPontuacao(pontuarLead(l).pontos), false);
    grupo("nota", (l) => faixaDaNota(l.nota), false);
    const notas = leads.filter((l) => l.nota !== null);
    linhas.push({ dimensao: "nota_media", chave: "", n: notas.length, aContatar: null, contatados: null, responderam: null, soma: notas.reduce((a, l) => a + (l.nota as number), 0) });
    // As semanas pela fórmula do SQL: semanas - 1 - floor((hoje - dia) / 7).
    for (const l of leads) {
      const dias = Math.round((inicioDoDiaSP(HOJE) - inicioDoDiaSP(diaIsoSP(l.criadoEm))) / (24 * H));
      const i = 8 - 1 - Math.floor(dias / 7);
      if (i < 0) continue;
      const linha = linhas.find((x) => x.dimensao === "novos_semana" && x.chave === String(i));
      if (linha) linha.n++;
      else linhas.push({ dimensao: "novos_semana", chave: String(i), n: 1, aContatar: null, contatados: null, responderam: null, soma: null });
    }
    const dobrado = resumoDasLinhas(linhas, HOJE, 8, 14);
    expect(dobrado.resumo).toEqual(resumoDaBase(leads));
    expect(dobrado.novosPorSemana).toEqual(contagemPorSemana(leads.map((l) => l.criadoEm), AGORA, 8));
    expect(dobrado.respostasPorDia).toHaveLength(14);
    expect(dobrado.respostasPorDia[13].dia).toBe(HOJE);
  });
});

test.describe("Fonte Apify (features/campanhas/apify-campos.ts) e o filtro do nosso lado", () => {
  const opcoes: OpcoesDaBusca = { ...OPCOES_PADRAO, termos: ["clínica de estética", " estética "], cidade: "Mutum", uf: "MG", notaMinima: 4.5, site: "sem_site" };

  test("a entrada do actor: termos aparados, \"Cidade, UF, Brasil\", teto por termo; nota, site e avaliações ficam de fora", () => {
    expect(entradaApify(opcoes)).toEqual({
      searchStringsArray: ["clínica de estética", "estética"],
      locationQuery: "Mutum, MG, Brasil",
      maxCrawledPlacesPerSearch: 50,
      language: "pt-BR",
      skipClosedPlaces: true,
      scrapeContacts: false,
    });
    // Nota, site e avaliações custam US$ 0,001 por empresa na fonte: são filtrados do nosso lado.
    const entrada = entradaApify({ ...opcoes, minAvaliacoes: 30 });
    for (const pago of ["placeMinimumStars", "website", "categoryFilterWords"]) expect(entrada).not.toHaveProperty(pago);
  });

  test("\"Só desta categoria\" marcada vai à fonte como categoryFilterWords (pago) e entra no custo; sem ela, nada", () => {
    expect(entradaApify({ ...opcoes, categorias: ["Clínica de estética", "Spa"] }).categoryFilterWords).toEqual(["Clínica de estética", "Spa"]);
    expect(entradaApify({ ...opcoes, categorias: [] })).not.toHaveProperty("categoryFilterWords");
    // 2 termos x 50 = 100 lugares a US$ 0,004 (plano grátis), mais US$ 0,001 por lugar para cada filtro pago
    // (pular fechadas, e a categoria quando marcada).
    expect(custoMinimoDaBuscaUsd({ ...opcoes, categorias: [] })).toBeCloseTo(0.5, 6);
    expect(custoMinimoDaBuscaUsd({ ...opcoes, categorias: ["Spa"] })).toBeCloseTo(0.6, 6);
    expect(custoMinimoDaBuscaUsd({ ...opcoes, categorias: [], ignorarFechados: false })).toBeCloseTo(0.4, 6);
  });

  test("sem termo (02/11/2026): todas as empresas da área até o teto, só as fechadas puladas na fonte, e o teto de gasto da execução", () => {
    const toda = { ...OPCOES_PADRAO, cidade: "Mutum", uf: "MG", cidadeIbge: 3144003, area: { lat: -19.82, lng: -41.44, raioKm: 5 } };
    const entrada = entradaApify(toda);
    expect(entrada.allPlacesNoSearchAction).toBe(TODAS_AS_EMPRESAS);
    expect(entrada).not.toHaveProperty("searchStringsArray");
    expect(entrada.maxCrawledPlacesPerSearch).toBe(50);
    expect(entrada.skipClosedPlaces).toBe(true);
    for (const pago of ["placeMinimumStars", "website", "categoryFilterWords"]) expect(entrada).not.toHaveProperty(pago);
    expect(maximoDaBusca(toda)).toBe(50);
    // 500 x US$ 0,005 = US$ 2,50; 50 x 0,005 = 0,25 sobe para o mínimo do actor (US$ 0,50).
    expect(tetoDeGastoUsd({ ...toda, porTermo: 500 })).toBeCloseTo(2.5, 6);
    expect(tetoDeGastoUsd(toda)).toBe(0.5);
    expect(problemasDaBusca(toda)).toEqual([]);
    expect(nomeDaBusca(toda)).toBe("Busca em Mutum");
    expect(nomeDaBusca({ ...toda, nome: "  clinicas e supermercados dezembro " })).toBe("clinicas e supermercados dezembro");
    // Sem termo, o lugar sem categoria fica sem segmento (nunca o nome da busca).
    expect(itemDoApify({ title: "Loja", placeId: "p1" }, "").segmento).toBeNull();
  });

  test("o webhook da execução: vai em base64 na query, com o segredo num header e nunca na URL", () => {
    const b64 = webhooksDaExecucao("https://exemplo.test/api/prospeccao/apify?busca=abc", "segredo-de-teste");
    const def = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    expect(def).toHaveLength(1);
    expect(def[0].requestUrl).toBe("https://exemplo.test/api/prospeccao/apify?busca=abc");
    expect(def[0].requestUrl).not.toContain("segredo");
    expect(JSON.parse(def[0].headersTemplate)).toEqual({ "x-apify-secret": "segredo-de-teste" });
    expect(def[0].eventTypes).toContain("ACTOR.RUN.SUCCEEDED");
    expect(def[0].eventTypes).toContain("ACTOR.RUN.FAILED");
  });

  test("um lugar do dataset vira lead: telefone, site, nota, pontos e fechado", () => {
    const item = itemDoApify(
      {
        title: "Clínica Bela",
        categoryName: "Clínica de estética",
        address: "Rua A, 10, Centro, Mutum - MG",
        neighborhood: "Centro",
        city: "Mutum",
        phone: "(33) 99999-0001",
        phoneUnformatted: "+5533999990001",
        website: "https://instagram.com/clinicabela",
        totalScore: 4.86,
        reviewsCount: 212,
        placeId: "ChIJ-teste",
        permanentlyClosed: false,
      },
      "estética",
    );
    expect(item).toMatchObject({
      telefone: "5533999990001",
      telefone_original: "+5533999990001",
      tipo_telefone: "celular",
      fonte_id: "ChIJ-teste",
      nome: "Clínica Bela",
      segmento: "Clínica de estética",
      bairro: "Centro",
      cidade: "Mutum",
      site_classe: "so_rede_social",
      nota: 4.9,
      avaliacoes: 212,
      fechado: false,
    });
    // Sem site próprio, segmento, avaliações e nota: tudo menos perfil e horário (que este lugar não trouxe).
    expect(item.pontuacao).toBe(100 - PESOS_PROVISORIOS.perfilNaoReivindicado - PESOS_PROVISORIOS.horario);
    // Lixo não quebra: vira um lead sem nada, que nunca entra em campanha.
    expect(itemDoApify(null, "barbearia")).toMatchObject({ nome: "Sem nome", segmento: "barbearia", telefone: null, nota: null });
    expect(itemDoApify({ title: "X", totalScore: 0, phone: "(33) 3333-0001" }, "x")).toMatchObject({ nota: null, telefone: null, tipo_telefone: "fixo" });
    // O que vai ao banco não leva o campo "fechado".
    expect(itemParaOBanco(item)).not.toHaveProperty("fechado");
  });

  test("os detalhes vão ao banco nas 8 colunas novas e voltam iguais (o jsonb ida e volta)", () => {
    const item = itemDoApify(
      {
        title: "Padaria Teste",
        categoryName: "Padaria",
        categories: ["Padaria", "Confeitaria"],
        address: "Rua Exemplo, 1, Centro",
        phone: "+5533999990021",
        location: { lat: -19.8121, lng: -41.4407 },
        claimThisBusiness: true,
        openingHours: [{ day: "segunda-feira", hours: "07:30 to 12:30, 13:30 to 19:00" }],
        reviewsDistribution: { oneStar: 0, twoStar: 1, threeStar: 0, fourStar: 3, fiveStar: 20 },
        imagesCount: 7,
        instagrams: ["https://instagram.com/padariateste"],
      },
      "padaria",
    );
    const banco = itemParaOBanco(item);
    expect(banco).toMatchObject({
      lat: -19.8121,
      lng: -41.4407,
      reivindicado: false,
      distribuicao_notas: { 1: 0, 2: 1, 3: 0, 4: 3, 5: 20 },
      fotos: 7,
      categorias: ["Padaria", "Confeitaria"],
      instagram: "@padariateste",
    });
    // O que o SQL devolve: jsonb como veio, numeric às vezes como texto.
    const linha = JSON.parse(JSON.stringify(banco));
    expect(detalhesDaLinha({ ...linha, lat: String(linha.lat), endereco: "Rua Exemplo, 1, Centro" })).toEqual(item.detalhes);
  });

  test("detalhesDaLinha: um lead de antes (tudo null) e jsonb torto não quebram", () => {
    const vazio = { lat: null, lng: null, reivindicado: null, horarios: null, distribuicao_notas: null, fotos: null, categorias: null, instagram: null, endereco: null };
    expect(detalhesDaLinha(vazio)).toEqual({ lat: null, lng: null, reivindicado: null, horarios: null, distribuicao: null, fotos: null, categorias: [], endereco: null, instagram: null });
    const torto = detalhesDaLinha({ ...vazio, lat: "x", horarios: [{ dow: 9, faixas: [] }, { dow: 1, faixas: [[480, "y"], [600, 720]] }, "z"], distribuicao_notas: [1, 2] });
    expect(torto.lat).toBeNull();
    expect(torto.horarios).toEqual([{ dow: 1, faixas: [[600, 720]] }]);
    expect(torto.distribuicao).toBeNull();
  });

  test("a busca nova descarta as categorias da lista pela categoria principal, nunca pela secundária", () => {
    const livre = { ...opcoes, notaMinima: null, site: "todos" as const };
    const itens = [
      ...CATEGORIAS_DESCARTADAS.map((c, i) => itemDoApify({ title: c, categoryName: c, phone: `+55339999900${20 + i}`, placeId: `d${i}` }, "")),
      itemDoApify({ title: "Com outra grafia", categoryName: "PONTO DE ONIBUS", phone: "+5533999990040", placeId: "d18" }, ""),
      itemDoApify({ title: "Lanchonete do Mirante", categoryName: "Lanchonete", categories: ["Lanchonete", "Marco histórico"], phone: "+5533999990041", placeId: "d19" }, ""),
      itemDoApify({ title: "Sem categoria", phone: "+5533999990042", placeId: "d20" }, ""),
      // Fora da lista por decisão do dono: podem ser cliente bom.
      ...["Jardim", "Escola de educação geral", "Pré-escola", "Apartamentos", "Complexo habitacional"].map((c, i) =>
        itemDoApify({ title: c, categoryName: c, phone: `+55339999900${50 + i}`, placeId: `f${i}` }, ""),
      ),
    ];
    expect(CATEGORIAS_DESCARTADAS).toHaveLength(10);
    expect(filtrarPelasOpcoes(itens, livre).map((i) => i.nome)).toEqual([
      "Lanchonete do Mirante",
      "Sem categoria",
      "Jardim",
      "Escola de educação geral",
      "Pré-escola",
      "Apartamentos",
      "Complexo habitacional",
    ]);
  });

  test("filtrarPelasOpcoes aplica nota, site e fechadas do nosso lado e tira os repetidos", () => {
    const base = itemDoApify({ title: "A", phone: "+5533999990001", totalScore: 4.8, placeId: "p1" }, "x");
    const itens = [
      base,
      { ...base, fonte_id: "p2" }, // mesmo celular
      { ...itemDoApify({ title: "B", phone: "+5533999990002", totalScore: 4.1, placeId: "p3" }, "x") }, // nota baixa
      { ...itemDoApify({ title: "C", phone: "+5533999990003", totalScore: 4.9, placeId: "p4", website: "c.com.br" }, "x") }, // tem site
      { ...itemDoApify({ title: "D", phone: "+5533999990004", totalScore: 4.9, placeId: "p5", permanentlyClosed: true }, "x") }, // fechado
    ];
    expect(filtrarPelasOpcoes(itens, opcoes).map((i) => i.nome)).toEqual(["A"]);
    expect(filtrarPelasOpcoes(itens, { ...opcoes, notaMinima: null, site: "todos", ignorarFechados: false }).map((i) => i.nome)).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
  });

  test("mínimo de avaliações e \"Só desta categoria\" do nosso lado (o dentista da busca de estética sai)", () => {
    const livre = { ...opcoes, notaMinima: null, site: "todos" as const };
    const itens = [
      itemDoApify({ title: "Estética A", categoryName: "Clínica de estética", reviewsCount: 50, phone: "+5533999990011", placeId: "q1" }, "estética"),
      itemDoApify({ title: "Odonto B", categoryName: "Dentista", reviewsCount: 80, phone: "+5533999990012", placeId: "q2" }, "estética"),
      itemDoApify({ title: "Spa C", categoryName: "Spa", categories: ["Spa", "Clínica de Estética"], reviewsCount: 5, phone: "+5533999990013", placeId: "q3" }, "estética"),
    ];
    expect(filtrarPelasOpcoes(itens, { ...livre, categorias: ["clinica de estetica"] }).map((i) => i.nome)).toEqual(["Estética A", "Spa C"]);
    expect(filtrarPelasOpcoes(itens, { ...livre, minAvaliacoes: 30 }).map((i) => i.nome)).toEqual(["Estética A", "Odonto B"]);
    expect(filtrarPelasOpcoes(itens, livre)).toHaveLength(3);
  });

  test("os detalhes grátis da fonte: coordenadas, perfil não reivindicado, horário, notas, fotos, categorias e o @", () => {
    const item = itemDoApify(
      {
        title: "Clínica Bela",
        categoryName: "Clínica de estética",
        categories: ["Clínica de estética", "Spa"],
        phone: "+5533999990001",
        location: { lat: -19.81, lng: -41.44 },
        claimThisBusiness: true,
        openingHours: [
          { day: "segunda-feira", hours: "08:00–12:00, 14:00–18:00" },
          { day: "terça-feira", hours: "08:00–12:00, 14:00–18:00" },
          { day: "sábado", hours: "Fechado" },
        ],
        reviewsDistribution: { oneStar: 1, twoStar: 0, threeStar: 2, fourStar: 10, fiveStar: 60 },
        imagesCount: 42,
        instagrams: ["https://www.instagram.com/p/Cx9abc/", "https://instagram.com/clinicabela"],
      },
      "estética",
    );
    expect(item.detalhes).toMatchObject({
      lat: -19.81,
      lng: -41.44,
      reivindicado: false,
      distribuicao: { 1: 1, 2: 0, 3: 2, 4: 10, 5: 60 },
      fotos: 42,
      categorias: ["Clínica de estética", "Spa"],
      instagram: "@clinicabela",
    });
    expect(item.detalhes.horarios?.find((h) => h.dow === 1)?.faixas).toEqual([
      [480, 720],
      [840, 1080],
    ]);
    // Sem nada disso, os detalhes ficam vazios e nada quebra.
    expect(itemDoApify({ title: "X" }, "x").detalhes).toMatchObject({ lat: null, reivindicado: null, horarios: null, distribuicao: null, categorias: [] });
  });

  test("leituraDoStatus: rodando espera, terminado bem lê o dataset, o resto falha com uma frase", () => {
    expect(leituraDoStatus("RUNNING")).toEqual({ situacao: "rodando" });
    expect(leituraDoStatus("READY")).toEqual({ situacao: "rodando" });
    expect(leituraDoStatus("SUCCEEDED")).toBeNull();
    expect(leituraDoStatus("TIMED-OUT")).toMatchObject({ situacao: "falhou" });
    expect(leituraDoStatus("FAILED")).toMatchObject({ situacao: "falhou" });
    expect(leituraDoStatus(undefined)).toMatchObject({ situacao: "falhou" });
  });
});

test.describe("Pedidos das rotas (features/campanhas/pedidos.ts): o que não confere é 400", () => {
  test("página, texto e opções da busca", () => {
    expect(paginaDe(null)).toBe(1);
    expect(paginaDe("3")).toBe(3);
    expect(paginaDe("0")).toBeNull();
    expect(paginaDe("1.5")).toBeNull();
    expect(paginaDe("abc")).toBeNull();
    expect(textoDe("  x ".repeat(80)).length).toBeLessThanOrEqual(100);
    const ok = { ...OPCOES_PADRAO, termos: ["dentista"], cidade: "Manhuaçu", uf: "MG" };
    expect(opcoesDe(ok)).toEqual(ok);
    // Sem termo é o padrão desde 02/11/2026; o nome é livre (aparado, com teto).
    expect(opcoesDe({ ...ok, termos: [] })).toEqual({ ...ok, termos: [] });
    expect(opcoesDe({ ...ok, nome: "  dezembro " })?.nome).toBe("dezembro");
    expect(opcoesDe({ ...ok, nome: 3 })).toBeNull();
    expect(opcoesDe({ ...ok, uf: "XX" })).toBeNull();
    expect(opcoesDe({ ...ok, porTermo: 5000 })).toBeNull();
    expect(opcoesDe({ ...ok, notaMinima: 2 })).toBeNull();
    expect(opcoesDe("nada")).toBeNull();
  });

  test("o recorte e o rascunho: ids uuid, passo de 1 a 4, no máximo 3 variantes", () => {
    const id = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
    expect(filtroDe({ buscaId: "todas" })).toEqual({
      buscaId: "todas",
      soMarcadosComoBons: false,
      soSemSiteProprio: false,
      quemNaoRespondeuDe: null,
      incluirJaContatados: false,
    });
    expect(filtroDe({ buscaId: "todas", incluirJaContatados: true })?.incluirJaContatados).toBe(true);
    expect(filtroDe({ buscaId: id, quemNaoRespondeuDe: id, soMarcadosComoBons: true })).toMatchObject({ buscaId: id, quemNaoRespondeuDe: id, soMarcadosComoBons: true });
    expect(filtroDe({ buscaId: "" })?.buscaId).toBe("");
    expect(filtroDe({ buscaId: "b1" })).toBeNull();
    expect(filtroDe({ buscaId: "todas", quemNaoRespondeuDe: "c2" })).toBeNull();
    const r = { nome: "Estética", conexaoId: id, agendadaPara: null, filtro: { buscaId: "todas" }, passo: 2, variantes: ["Vi a {empresa}"] };
    expect(rascunhoDe(id, r)).toMatchObject({ id, nome: "Estética", passo: 2 });
    expect(rascunhoDe(id, { ...r, passo: 5 })).toBeNull();
    expect(rascunhoDe(id, { ...r, variantes: ["a", "b", "c", "d"] })).toBeNull();
    expect(rascunhoDe(id, { ...r, conexaoId: "obs" })).toBeNull();
    expect(rascunhoDe(id, { ...r, agendadaPara: "amanhã" })).toBeNull();
  });
});

test.describe("Horário, pontuação nova e o mapa (revisão de 30/10/2026)", () => {
  test("o formato real da fonte com language pt-BR (busca de 30/10/2026): \"07:30 to 12:30, 13:30 to 19:00\" e \"Fechado\"", () => {
    const dias = lerHorarios([
      { day: "segunda-feira", hours: "07:30 to 12:30, 13:30 to 19:00" },
      { day: "terça-feira", hours: "07:30 to 12:30, 13:30 to 19:00" },
      { day: "quarta-feira", hours: "07:30 to 12:30, 13:30 to 19:00" },
      { day: "quinta-feira", hours: "07:30 to 12:30, 13:30 to 19:00" },
      { day: "sexta-feira", hours: "07:30 to 12:30, 13:30 to 17:00" },
      { day: "sábado", hours: "Fechado" },
      { day: "domingo", hours: "Fechado" },
    ]);
    expect(dias).toHaveLength(7);
    expect(dias?.[0]).toEqual({ dow: 1, faixas: [[450, 750], [810, 1140]] });
    expect(dias?.find((d) => d.dow === 6)?.faixas).toEqual([]);
    expect(ganchosDoHorario(dias)).toEqual({ fechaCedo: true, naoAbreSabado: true, fechaNoAlmoco: true });
    // Com o horário real, o gancho do Atenda pontua.
    const p = pontuarLead({ telefone: null, segmento: "padaria", site: "https://padaria.exemplo", nota: null, avaliacoes: null, horarios: dias });
    expect(p.pontos).toBe(PESOS_PROVISORIOS.horario);
  });

  test("lerHorarios entende português e inglês, fechado e 24 horas; dia que não entende fica de fora", () => {
    const h = lerHorarios([
      { day: "Monday", hours: "8 AM to 6 PM" },
      { day: "terça-feira", hours: "08:30–17:30" },
      { day: "quarta-feira", hours: "08:00 às 12:00, 14:00 às 18:00" },
      { day: "domingo", hours: "Fechado" },
      { day: "sábado", hours: "Aberto 24 horas" },
      { day: "feriado", hours: "08:00–12:00" },
      { day: "quinta-feira", hours: "consulte" },
    ]);
    expect(h).toEqual([
      { dow: 1, faixas: [[480, 1080]] },
      { dow: 2, faixas: [[510, 1050]] },
      { dow: 3, faixas: [[480, 720], [840, 1080]] },
      { dow: 6, faixas: [[0, 1440]] },
      { dow: 0, faixas: [] },
    ]);
    expect(lerHorarios(null)).toBeNull();
    expect(lerHorarios([{ day: "x", hours: "y" }])).toBeNull();
  });

  test("os ganchos do horário: fecha cedo, não abre sábado, fecha no almoço", () => {
    const uteis = (faixas: [number, number][]) => [1, 2, 3, 4, 5].map((dow) => ({ dow, faixas }));
    expect(ganchosDoHorario([...uteis([[480, 1080]]), { dow: 6, faixas: [[480, 720]] }])).toEqual({
      fechaCedo: false,
      naoAbreSabado: false,
      fechaNoAlmoco: false,
    });
    expect(ganchosDoHorario([...uteis([[540, 1050]]), { dow: 6, faixas: [] }])).toEqual({ fechaCedo: true, naoAbreSabado: true, fechaNoAlmoco: false });
    expect(ganchosDoHorario(uteis([[480, 720], [840, 1080]]))).toEqual({ fechaCedo: false, naoAbreSabado: true, fechaNoAlmoco: true });
    expect(ganchosDoHorario(null)).toBeNull();
    expect(textosDosGanchos({ fechaCedo: true, naoAbreSabado: true, fechaNoAlmoco: false })).toEqual(["Fecha antes das 18h", "Não abre no sábado"]);
  });

  test("pontuarLead: perfil não reivindicado e horário curto entram, com o motivo; os pesos somam 100", () => {
    expect(Object.values(PESOS_PROVISORIOS).reduce((a, b) => a + b, 0)).toBe(100);
    const base = { telefone: "(33) 99999-0001", segmento: "padaria", site: "padaria.com.br", nota: 4, avaliacoes: 10 };
    expect(pontuarLead(base)).toEqual({ pontos: 0, motivos: [] });
    const p = pontuarLead({ ...base, reivindicado: false, horarios: [1, 2, 3, 4, 5].map((dow) => ({ dow, faixas: [[480, 1020]] as [number, number][] })) });
    expect(p.pontos).toBe(PESOS_PROVISORIOS.perfilNaoReivindicado + PESOS_PROVISORIOS.horario);
    expect(p.motivos).toEqual(["Perfil do Google não reivindicado pelo dono", "Fecha antes das 18h, Não abre no sábado: perde cliente fora do horário"]);
    // Não saber (null) não pontua.
    expect(pontuarLead({ ...base, reivindicado: null, horarios: null }).pontos).toBe(0);
  });

  test("estadoNoMapa: respondeu ganha de contatado, que ganha da marcação do dono", () => {
    expect(estadoNoMapa({ respondeu: true, campanhas: 1, marcacao: "descartado" })).toBe("respondeu");
    expect(estadoNoMapa({ respondeu: false, campanhas: 2, marcacao: "bom" })).toBe("contatado");
    expect(estadoNoMapa({ respondeu: false, campanhas: 0, marcacao: "descartado" })).toBe("descartado");
    expect(estadoNoMapa({ respondeu: false, campanhas: 0, marcacao: "bom" })).toBe("bom");
    expect(estadoNoMapa({ respondeu: false, campanhas: 0, marcacao: null })).toBe("nao_contatado");
  });

  test("as cidades: a lista do IBGE, busca sem acento e sem caixa, só da UF, \"Cidade, UF, Brasil\"", () => {
    const porUf = municipiosDoArquivo(arquivoDeMunicipios);
    expect(Object.keys(porUf).sort()).toEqual([...UFS].sort());
    const total = Object.values(porUf).reduce((a, l) => a + l.length, 0);
    expect(total).toBeGreaterThanOrEqual(5570);
    const mg = porUf.MG;
    for (const digitado of ["mutum", "Mutúm", "MUTUM", " mutu"]) expect(buscarCidades(mg, digitado)[0]?.nome, digitado).toBe("Mutum");
    // Só as da UF: "Mutum" não existe no ES.
    expect(buscarCidades(porUf.ES, "mutum")).toEqual([]);
    // Quem começa com o texto vem antes de quem só o contém.
    const sao = buscarCidades(mg, "sao j").map((c) => c.nome);
    expect(sao.every((n) => normalizar(n).includes("sao j"))).toBe(true);
    expect(normalizar(sao[0]).startsWith("sao j")).toBe(true);
    const mutum = cidadeDoCodigo(porUf, "MG", 3144003);
    expect(mutum?.nome).toBe("Mutum");
    expect(cidadeDoCodigo(porUf, "ES", 3144003)).toBeNull();
    expect(localDaBusca({ cidade: "Mutum", uf: "MG" })).toBe("Mutum, MG, Brasil");
  });

  test("a busca exige a cidade DA LISTA; as categorias sugeridas saem do segmento", () => {
    const o = { ...OPCOES_PADRAO, termos: ["clínica de estética"], cidade: "Mutum", uf: "MG" };
    expect(problemasDaBusca({ ...o, cidadeIbge: null })).toEqual(["Escolha a cidade na lista"]);
    expect(problemasDaBusca({ ...o, cidadeIbge: 3144003 })).toEqual([]);
    expect(problemasDaBusca({ ...o, uf: "", cidadeIbge: null })).toEqual(["Falta o estado"]);
    const sugestoes = categoriasSugeridas(["clínica de estética"]);
    expect(sugestoes).toContain("Clínica de estética");
    expect(sugestoes).toContain("Esteticista");
    expect(new Set(sugestoes.map(normalizar)).size).toBe(sugestoes.length);
    expect(categoriasSugeridas(["padaria"])).toEqual(["Padaria"]);
  });
});

test.describe("Área da busca no mapa (revisão de 30/10/2026, formato confirmado no run Rfb0VfmDckdMIbiwT)", () => {
  const base = { ...OPCOES_PADRAO, termos: ["padaria"], cidade: "Mutum", uf: "MG", cidadeIbge: 3144003 };

  test("com área: customGeolocation com LONGITUDE primeiro e sem locationQuery; sem área: só a cidade", () => {
    const comArea = entradaApify({ ...base, area: { lat: -19.8121, lng: -41.4407, raioKm: 2 } });
    expect(comArea.customGeolocation).toEqual({ type: "Point", coordinates: [-41.4407, -19.8121], radiusKm: 2 });
    expect(comArea).not.toHaveProperty("locationQuery");
    const semArea = entradaApify({ ...base, area: null });
    expect(semArea.locationQuery).toBe("Mutum, MG, Brasil");
    expect(semArea).not.toHaveProperty("customGeolocation");
  });

  test("o raio anda pela lista e não sai dela; o texto do local mostra o raio", () => {
    expect(proximoRaio(5, 1)).toBe(8);
    expect(proximoRaio(5, -1)).toBe(3);
    expect(proximoRaio(1, -1)).toBe(1);
    expect(proximoRaio(50, 1)).toBe(50);
    expect(proximoRaio(4, 1)).toBe(8);
    expect(textoDoLocal({ cidade: "Mutum", uf: "MG", area: null })).toBe("Mutum, MG");
    expect(textoDoLocal({ cidade: "Mutum", uf: "MG", area: { lat: 0, lng: 0, raioKm: 5 } })).toBe("Mutum, MG · raio de 5 km");
  });

  test("a cidade mais próxima pela sede: Mutum no centro dela, outra cidade longe, em qualquer UF", () => {
    const porUf = municipiosDoArquivo(arquivoDeMunicipios);
    const mutum = cidadeDoCodigo(porUf, "MG", 3144003);
    if (!mutum?.lat || !mutum.lng) throw new Error("Mutum sem coordenadas");
    expect(cidadeMaisProxima(porUf, { lat: mutum.lat, lng: mutum.lng })?.nome).toBe("Mutum");
    // 25 km a leste de Mutum já é a sede de outra cidade.
    const longe = cidadeMaisProxima(porUf, { lat: mutum.lat, lng: mutum.lng + 0.24 });
    expect(longe?.ibge).not.toBe(3144003);
    // Vitória (ES) no ponto dela, mesmo partindo de uma busca em MG.
    expect(cidadeMaisProxima(porUf, { lat: -20.3155, lng: -40.3128 })?.uf).toBe("ES");
    expect(Math.round(distanciaKm({ lat: -19.8121, lng: -41.4407 }, { lat: -19.8121, lng: -41.4407 }))).toBe(0);
    expect(Math.round(distanciaKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }))).toBe(111);
  });

  test("o servidor confere a área: raio da lista, centro no Brasil; sem área é a cidade inteira", () => {
    expect(areaDe(null)).toBeNull();
    expect(areaDe({ lat: -19.8, lng: -41.4, raioKm: 5 })).toEqual({ lat: -19.8, lng: -41.4, raioKm: 5 });
    expect(areaDe({ lat: -19.8, lng: -41.4, raioKm: 7 })).toBeUndefined();
    expect(areaDe({ lat: 40.7, lng: -74, raioKm: 5 })).toBeUndefined();
    expect(areaDe("x")).toBeUndefined();
    expect(opcoesDe({ ...base, area: { lat: -19.8, lng: -41.4, raioKm: 2 } })?.area).toEqual({ lat: -19.8, lng: -41.4, raioKm: 2 });
    expect(opcoesDe({ ...base, area: { lat: -19.8, lng: -41.4, raioKm: 999 } })).toBeNull();
  });

  test("o recorte da tabela na query: busca uuid, filtros da lista (com \"Perfil não reivindicado\"), cidade e texto com teto", () => {
    const id = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
    expect(recorteDe(new URLSearchParams({ busca: id, filtros: "nao_reivindicado,bons", cidade: "Mutum", texto: "  bela " }))).toEqual({
      ...RECORTE_LIVRE,
      buscaId: id,
      texto: "bela",
      cidade: "Mutum",
      filtros: ["nao_reivindicado", "bons"],
    });
    expect(recorteDe(new URLSearchParams())).toEqual({ ...RECORTE_LIVRE, buscaId: null });
    // Os filtros que saíram da busca (02/11/2026): ida e volta pela query, e o torto é 400.
    const cheio = { ...RECORTE_LIVRE, buscaId: id, site: "com_site" as const, notaMinima: 4 as const, minAvaliacoes: 30 as const, categorias: ["Clínica médica", "Padaria"] };
    const query = new URLSearchParams(Object.entries(recorteParaQuery(cheio)).filter((e): e is [string, string] => e[1] !== null));
    expect(recorteDe(query)).toEqual(cheio);
    expect(recorteDe(new URLSearchParams({ site: "talvez" }))).toBe("filtro de site inválido");
    expect(recorteDe(new URLSearchParams({ nota: "2" }))).toBe("nota inválida");
    expect(recorteDe(new URLSearchParams({ avaliacoes: "7" }))).toBe("mínimo de avaliações inválido");
    expect(recorteDe(new URLSearchParams({ categorias: "{" }))).toBe("categorias inválidas");
    expect(recorteDe(new URLSearchParams({ categorias: "[1]" }))).toBe("categorias inválidas");
    expect(recorteDe(new URLSearchParams({ filtros: "nota" }))).toBe("filtro inválido");
    expect(recorteDe(new URLSearchParams({ busca: "x" }))).toBe("busca inválida");
    expect(recorteDe(new URLSearchParams({ filtros: "nao_reivindicado,todos" }))).toBe("filtro inválido");
  });

  test("a Nova busca abre na cidade da última busca com cidade da lista; sem nenhuma, null (a cidade da OBS)", () => {
    const busca = (cidadeIbge: number | null, uf: string) => ({
      id: "b",
      termo: "x",
      cidade: "c",
      criadaEm: 0,
      situacao: "pronta" as const,
      total: 0,
      erro: null,
      opcoes: { ...base, uf, cidadeIbge },
    });
    expect(localDaUltimaBusca([busca(null, "MG"), busca(3112406, "MG"), busca(3144003, "MG")])).toEqual({ uf: "MG", ibge: 3112406 });
    expect(localDaUltimaBusca([busca(null, "MG")])).toBeNull();
    expect(localDaUltimaBusca([])).toBeNull();
  });
});

test.describe("Planilha de leads (features/campanhas/planilha-de-leads.ts, 02/11/2026)", () => {
  test("o modelo para baixar (04/11/2026) tem só o cabeçalho, e a leitura acha as quatro colunas nele", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile("public/modelos/modelo-contatos.xlsx");
    const aba = wb.worksheets[0];
    expect(aba.rowCount).toBe(1);
    const cabecalho = (aba.getRow(1).values as unknown[]).slice(1).map(String);
    expect(cabecalho).toEqual(["Telefone", "Empresa", "Cidade", "Segmento"]);
    expect(colunasDaPlanilha([cabecalho])).toEqual({ colunas: { telefone: 0, nome: 1, cidade: 2, segmento: 3 }, temCabecalho: true });
  });

  test("planilha sem a coluna Cidade (o caso de 03/11/2026): lê telefone e empresa, cidade fica vazia", () => {
    const linhas = [
      ["Telefone", "Nome"],
      ["(35) 98477-0001", "Empresa A"],
    ];
    const { colunas, temCabecalho } = colunasDaPlanilha(linhas);
    expect(colunas).toEqual({ telefone: 0, nome: 1 });
    const leitura = lerLinhas(linhas.slice(1), colunas, temCabecalho ? 2 : 1);
    expect(leitura.validas).toHaveLength(1);
    expect(leitura.validas[0].cidade).toBeNull();
  });

  test("acha as colunas pelo cabeçalho, só celular entra, repetido e vazio saem, e a amostra mostra como ficou", () => {
    const linhas = [
      ["Empresa", "Cidade", "WhatsApp"],
      ["Padaria A", "Mutum", "(33) 90000-0001"],
      ["Mercado B", "Mutum", "33 3300-0000"],
      ["Padaria A de novo", "Mutum", "5533900000001"],
      ["Sem número", "Mutum", ""],
      ["Clínica C", "", "+55 33 90000-0002"],
    ];
    const { colunas, temCabecalho } = colunasDaPlanilha(linhas);
    expect(temCabecalho).toBe(true);
    expect(colunas).toEqual({ telefone: 2, nome: 0, cidade: 1 });
    const r = lerLinhas(linhas.slice(1), colunas, 2);
    expect(r.validas.map((v) => v.telefone)).toEqual(["5533900000001", "5533900000002"]);
    expect(r.validas[1]).toMatchObject({ nome: "Clínica C", cidade: null });
    expect(r.invalidas).toEqual([{ linha: 3, valor: "33 3300-0000" }]);
    expect(r.repetidas).toBe(1);
    expect(r.vazias).toBe(1);
    expect(amostraDosNumeros(r.validas)).toEqual([
      { original: "(33) 90000-0001", comoFica: "+55 (33) 90000-0001" },
      { original: "+55 33 90000-0002", comoFica: "+55 (33) 90000-0002" },
    ]);
    const item = itemDaPlanilha(r.validas[0]);
    expect(item).toMatchObject({ telefone: "5533900000001", tipo_telefone: "celular", nome: "Padaria A", fonte_id: null, site_classe: "nao" });
  });

  test("sem cabeçalho de telefone: a coluna em que a maioria é telefone; sem nenhuma, nada", () => {
    const sem = [
      ["Padaria A", "33900000001"],
      ["Mercado B", "33900000003"],
    ];
    expect(colunasDaPlanilha(sem)).toEqual({ colunas: { telefone: 1 }, temCabecalho: false });
    expect(colunasDaPlanilha([["Nome", "Cidade"], ["A", "Mutum"]]).colunas.telefone).toBeUndefined();
    expect(nomeDaColuna(["Nome", "Cel"], false, 1)).toBe("Coluna B");
    expect(nomeDaColuna(["Nome", "Cel"], true, 1)).toBe("Cel");
  });
});

// O robô que só a IA reconheceu (01/12/2026): o turno marcou `agent_turns.robo` e o cron não conta "respondeu".
test("respostasDosEnvios: mensagem cujo turno julgou robô não conta; a pessoa depois do pedido conta", () => {
  const ENVIO = Date.parse("2026-12-01T12:00:00Z");
  const fone = "5531999990000";
  const envios = [{ campanhaId: "c1", leadId: "l1", telefone: fone, situacao: "enviado" as const, enviadoEm: ENVIO }];
  // Texto que a trava de código não pega (sem menu, sem frase de automação), 10 min depois.
  const robo = { telefone: `${fone}@s.whatsapp.net`, texto: "Olá, tudo bem com você hoje?", em: ENVIO + 10 * 60_000 };
  const pessoa = { telefone: `${fone}@s.whatsapp.net`, texto: "Oi, sou a Ana, pode falar", em: ENVIO + 30 * 60_000 };
  const turnos = [
    { telefone: `${fone}@s.whatsapp.net`, em: robo.em + 20_000, robo: true },
    { telefone: `${fone}@s.whatsapp.net`, em: pessoa.em + 20_000, robo: false },
  ];
  // Só o robô: o lead fica "robo" (três estados, 01/12/2026), nunca "respondeu".
  expect(respostasDosEnvios(envios, marcarRoboPelaIa([robo], turnos))).toEqual([{ campanhaId: "c1", leadId: "l1", roboEm: robo.em }]);
  expect(respostasDosEnvios(envios, marcarRoboPelaIa([robo, pessoa], turnos))).toEqual([{ campanhaId: "c1", leadId: "l1", respondeuEm: pessoa.em }]);
  // Sem o turno do agente (ainda não rodou), a regra de antes vale.
  expect(respostasDosEnvios(envios, marcarRoboPelaIa([robo], []))).toEqual([{ campanhaId: "c1", leadId: "l1", respondeuEm: robo.em }]);
});

// Três estados por lead (dono, 01/12/2026): sem resposta, só robô, respondeu; o estado só sobe.
test("respostasDosEnvios: só robô vira \"robo\"; a pessoa depois sobe para \"respondeu\"; quem já respondeu não desce", () => {
  const ENVIO = Date.parse("2026-12-01T12:00:00Z");
  const fone = "5531999990001";
  const jid = `${fone}@s.whatsapp.net`;
  const envio = (situacao: "enviado" | "robo" | "respondeu") => [{ campanhaId: "c1", leadId: "l1", telefone: fone, situacao, enviadoEm: ENVIO }];
  const menu = { telefone: jid, texto: "Olá! Digite 1 para orçamento ou 2 para financeiro.", em: ENVIO + 20_000 };
  const pessoa = { telefone: jid, texto: "Oi, sou a Ana, pode falar", em: ENVIO + 30 * 60_000 };
  expect(respostasDosEnvios(envio("enviado"), [menu])).toEqual([{ campanhaId: "c1", leadId: "l1", roboEm: menu.em }]);
  expect(respostasDosEnvios(envio("robo"), [menu, pessoa])).toEqual([{ campanhaId: "c1", leadId: "l1", respondeuEm: pessoa.em }]);
  expect(respostasDosEnvios(envio("robo"), [menu])).toEqual([]);
  expect(respostasDosEnvios(envio("respondeu"), [menu, pessoa])).toEqual([]);
});

// ── Entrega 3, parte de tela (01/12/2026): o rascunho leva quem atende e a sequência ──
test.describe("Rascunho com sequência", () => {
  const base = {
    nome: "Chalés",
    conexaoId: "11111111-1111-4111-8111-111111111111",
    agendadaPara: null,
    variantes: ["Oi, {empresa}"],
    agora: Date.parse("2026-12-01T12:00:00Z"),
    filtro: { buscaId: "todas", quemNaoRespondeuDe: null },
  };
  const texto = (variante: number, ordem: number, t: string) => ({ tipo: "texto" as const, texto: t, variante, ordem });

  test("problemasParaIniciar confere a sequência por variante, com as frases do editor", () => {
    expect(problemasParaIniciar({ ...base, partes: [texto(0, 0, "Oi, {empresa}")] })).toEqual([]);
    expect(problemasParaIniciar({ ...base, partes: [texto(0, 0, "Oi")] })).toContain("Variante A: Use {empresa} ou um campo da lista em algum texto");
    // Um campo da lista personaliza tanto quanto {empresa} (a sequência aprovada em 27/11/2026 usa {destaque}).
    expect(problemasParaIniciar({ ...base, partes: [texto(0, 0, "Oi! {destaque}")], camposDaLista: ["destaque"] })).toEqual([]);
    expect(
      problemasParaIniciar({ ...base, partes: [texto(0, 0, "Oi, {empresa}"), { tipo: "documento", variante: 1, ordem: 0, origem: "link", link: "" }] }),
    ).toContain("Variante B: Use {empresa} ou um campo da lista em algum texto");
    // Campo desconhecido só com os campos da lista na mão (o servidor ao iniciar passa null).
    const comCampo = [texto(0, 0, "Oi, {empresa}! {destaque}")];
    expect(problemasParaIniciar({ ...base, partes: comCampo, camposDaLista: ["cidade"] })).toContain("Variante A: Campo desconhecido: {destaque}");
    expect(problemasParaIniciar({ ...base, partes: comCampo, camposDaLista: null })).toEqual([]);
  });

  test("rascunhoDe aceita quem atende e as partes, e recusa a parte malformada", () => {
    const corpo = { ...base, passo: 3, filtro: { buscaId: "todas", soMarcadosComoBons: false, soSemSiteProprio: false, quemNaoRespondeuDe: null, incluirJaContatados: false } };
    const agenteId = "22222222-2222-4222-8222-222222222222";
    const r = rascunhoDe("33333333-3333-4333-8333-333333333333", { ...corpo, agenteId, partes: [texto(0, 0, "Oi, {empresa}")] });
    expect(r?.agenteId).toBe(agenteId);
    expect(r?.partes).toHaveLength(1);
    // Campanha antiga (sem os campos novos): o padrão e só texto.
    const antiga = rascunhoDe("33333333-3333-4333-8333-333333333333", corpo);
    expect(antiga?.agenteId).toBeNull();
    expect(antiga?.partes).toEqual([]);
    expect(rascunhoDe("33333333-3333-4333-8333-333333333333", { ...corpo, partes: [{ tipo: "planilha", variante: 0, ordem: 0 }] })).toBeNull();
    expect(rascunhoDe("33333333-3333-4333-8333-333333333333", { ...corpo, partes: [texto(0, 6, "fora do teto")] })).toBeNull();
    expect(rascunhoDe("33333333-3333-4333-8333-333333333333", { ...corpo, agenteId: "nao-e-id" })).toBeNull();
    expect(linhaDaParteDe({ tipo: "imagem", variante: 2, ordem: 5, origem: "arquivo", arquivo_path: "c/x" })).toMatchObject({ tipo: "imagem", origem: "arquivo" });
  });
});

test.describe("datas do Confirmar (02/12/2026)", () => {
  test("dentro da janela começa já; depois das 18h e no domingo, no próximo dia de envio às 8h; o fim conta só dias de envio", () => {
    const quarta10h = Date.parse("2026-12-02T10:00:00-03:00");
    expect(datasDaCampanha(quarta10h, null, 5)).toEqual({ inicio: quarta10h, imediato: true, ultimoDia: "2026-12-02" });
    const sexta20h = Date.parse("2026-12-04T20:00:00-03:00");
    const d = datasDaCampanha(sexta20h, null, 25);
    expect(d.imediato).toBe(false);
    expect(d.inicio).toBe(Date.parse("2026-12-05T08:00:00-03:00"));
    // 25 leads, 10 por dia: sábado, segunda (domingo não envia) e terça.
    expect(d.ultimoDia).toBe("2026-12-08");
    const agendada = Date.parse("2026-12-10T08:00:00-03:00");
    expect(datasDaCampanha(quarta10h, agendada, 0)).toEqual({ inicio: agendada, imediato: false, ultimoDia: null });
  });
});

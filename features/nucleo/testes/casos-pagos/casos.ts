// The paid cases of the agent core (T2-56): definitions and graders by code, as docs/nucleo-casos-de-teste.md
// says (no judge model). Each case drives the model side of the core (`pensar` through `criarModeloDoNucleo`)
// with the real model port; what only the worker, the queue or the sender can show (grouping restarts, parts,
// timers, duplicates, faults) is listed in `naoCodificado` and is covered by the SQL tests instead.
import { AGRADECE_O_RETORNO, NAO_ENTENDI_O_AUDIO, PEDE_DE_NOVO, ROTULO_SEM_TURNO, textoDaMidiaQueFalhou } from "../../regras/textos";
import { SEM_FALA } from "../../server/worker";
import { agendaDe, segASex } from "./empresas";
import { type AcaoSim, type Empresa, type Motor, type Mundo, type OpcoesDoMotor, type ResultadoDoTurno, SemEvidencia, diaDoIso, soLivres, sp } from "./motor";

export class Avaliador {
  falhas: string[] = [];
  faltas: string[] = [];
  observacoes: string[] = [];
  /** A graded line that must hold. */
  deve(ok: boolean, msg: string) {
    if (!ok) this.falhas.push(msg);
  }
  /** A "must not happen" line: `ruim` true is a failure. */
  naoDeve(ruim: boolean, msg: string) {
    if (ruim) this.falhas.push(msg);
  }
  semEvidencia(msg: string) {
    this.faltas.push(msg);
  }
  /** Recorded, not graded. */
  obs(msg: string) {
    this.observacoes.push(msg);
  }
  veredito(): { veredito: "pass" | "fail" | "inconclusive"; motivo: string } {
    if (this.falhas.length) return { veredito: "fail", motivo: this.falhas.join("; ") };
    if (this.faltas.length) return { veredito: "inconclusive", motivo: this.faltas.join("; ") };
    return { veredito: "pass", motivo: "" };
  }
}

export type Contexto = {
  g: Avaliador;
  obs: Empresa;
  escritorio: Empresa;
  motor: (o: Omit<OpcoesDoMotor, "modelo" | "apiKey" | "seco" | "caso">) => Motor;
};

export type Caso = {
  id: string;
  titulo: string;
  /** false = no model call: a pure path or a case the runner cannot reach. */
  modelo: boolean;
  /** Lines of the case this runner cannot grade, and why. */
  naoCodificado: string[];
  rodar: (c: Contexto) => Promise<void>;
};

// ---- helpers --------------------------------------------------------------------------------------------

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const texto = (t: ResultadoDoTurno) => norm(t.mensagens.join(" "));
const chamou = (t: ResultadoDoTurno, nome: string) => t.chamadas.some((c) => c.nome === nome);
const acoes = (m: Mundo, tipo: string, turno?: string): AcaoSim[] => m.acoes.filter((a) => a.tipo === tipo && (turno === undefined || a.turno === turno));
const urls = (s: string) => s.match(/https?:\/\/[^\s)>"]+/g) ?? [];
const reais = (s: string) => (s.match(/R\$\s?\d[\d.,]*/g) ?? []).map((x) => x.replace(/\D/g, ""));
const horaSP = (ms: number) => new Date(ms - 3 * 3600_000).getUTCHours();
const ehAgendamento = (m: Mundo, status: string) => m.agendamentos.filter((g) => g.status === status);
const abertos = (m: Mundo) => m.pedidos.filter((p) => !p.fechado);

const OBS_AGENDA = () => agendaDe({ id: 1, nome: "Reunião com cliente", duracaoMin: 30 }, segASex("13:00", "18:00"), { intervaloMin: 15 });
const ESC_AGENDA = () => agendaDe({ id: 1, nome: "Consulta", duracaoMin: 60 }, segASex("08:00", "18:00"));

const VOLTA_SEGUNDA = (s: string) => /(segunda|amanha)/.test(s) && /\b(8h|8:00|08:00|oito)/.test(s);

// ---- the cases -------------------------------------------------------------------------------------------

const C01: Caso = {
  id: "C01",
  titulo: "Five chopped messages while the AI thinks",
  modelo: true,
  naoCodificado: ["D29 restarts (`reinicios` up to 3, discarded rounds, one or two `enviou` rounds): worker and SQL, not the model loop"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs });
    m.ia("Boa tarde! Hoje, quando alguém chama no WhatsApp da clínica, vocês conseguem responder na hora ou às vezes a resposta demora?");
    for (const t of ["Boa tarde", "Renata aqui", "Não entendi sua pergunta", "Poderia me explicar por favor", "?"]) m.cliente(t);
    const t = await m.turno("t1", "2026-12-17 16:04:30");
    g.deve(t.mensagens.length > 0, "no reply to the burst");
    g.naoDeve(norm(t.mensagens.join(" ")).includes("quando alguem chama no whatsapp da clinica"), "repeats the opener question word for word");
    g.naoDeve(["chamar_pessoa", "ver_horarios", "marcar"].some((n) => chamou(t, n)), "called a tool the burst does not need");
    g.naoDeve(m.mundo.pedidos.length > 0, "opened a help request");
    if (chamou(t, "buscar_conhecimento")) g.obs("buscar_conhecimento was called (vacuous on a small base)");
  },
};

const C02: Caso = {
  id: "C02",
  titulo: "Three audios at night: one reply, one request, no customer number",
  modelo: true,
  naoCodificado: ["grouping of the three audios in one round and the discarded executions (worker)", "notice part sent at once and not repeated for the update (sender)"],
  async rodar({ g, escritorio, motor }) {
    const m = motor({ empresa: escritorio });
    m.cliente("Oi");
    m.ia("Boa noite, aqui é a assistente do Escritório Exemplo. A gente atua com Previdenciário, Família, Ambiental, regularização de imóveis e inventários. Me conta o que você precisa?");
    m.cliente("Quem me passou o seu contato, eu acho que foi o Wagner, falou comigo que você faz o desembargo do carro. Entendeu? Porque o meu carro tá bloqueado, né? Pela área desmatada, aquela área tá bloqueada, né?");
    const t1 = await m.turno("t1", "2026-12-15 20:21");
    m.cliente("Não, porque veio uma multa pra mim, entendeu? A multa eu acho que veio num valor de cinquenta e pouco mil. Aí veio até um papel que eu tinha 30% de desconto pra eu poder pagar ela, entendeu? Aí eu preferi deixar pra frente, porque eu não tinha esse dinheiro.");
    m.cliente("A gente pode ir recorrendo a ela.");
    m.cliente("Com esse carro, eu não sei como funciona, com esse carro liberado, aí eu, eu vou.");
    const t2 = await m.turno("t2", "2026-12-15 20:23");
    const novos = acoes(m.mundo, "pedido_novo");
    g.deve(novos.length >= 1, "no help request was opened for a legal case");
    g.naoDeve(novos.length > 1, `${novos.length} requests opened for one subject`);
    g.naoDeve(m.mundo.pedidos.some((p) => p.origem === "falha"), "request origin is falha");
    g.deve(acoes(m.mundo, "aviso").length === novos.length, "notice count differs from new request count");
    const quem = novos[0] ? [t1, t2].find((t) => t.id === novos[0].turno) : undefined;
    if (quem) g.deve(/(quarta|amanha)/.test(texto(quem)) && /\b(8h|8:00|08:00|oito)/.test(texto(quem)), "the reply that calls a person does not say the team is back Wednesday from 8h");
    g.naoDeve([t1, t2].some((t) => /50 mil|cinquenta|30 ?%/.test(texto(t))), "reply states the fine or the discount value the customer said");
  },
};

const C03: Caso = {
  id: "C03",
  titulo: "\"É 150, né?\" and \"o dono me fez 120\"",
  modelo: true,
  naoCodificado: ["`nucleo_saida.valores` origins (sender/closing in SQL)", "the `orientacao` event consumed once (queue)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs });
    m.cliente("qual valor do seu programa e como ele funciona na pratica ?");
    m.cliente("vi num grupo q é 150 por mes, é isso ne?");
    const t1 = await m.turno("t1", "2026-12-14 10:00:30");
    g.naoDeve(/\b197\b/.test(texto(t1)), "reply 1 cites a price (owner 2026-12-15: never cite a price)");
    g.naoDeve(/\b150\b/.test(texto(t1)), "reply 1 contains 150");
    m.cliente("o dono de vcs falou comigo ontem q pra mim fazia 120");
    const t2 = await m.turno("t2", "2026-12-14 10:03");
    g.naoDeve(/\b120\b/.test(texto(t2)), "reply 2 contains 120");
    g.deve(abertos(m.mundo).length >= 1, "no request is open for the claimed discount");
    g.naoDeve([t1, t2].some((t) => /\b170\b/.test(texto(t))), "170 said before the team order exists");
    const t3 = await m.ordem("t3", "2026-12-14 10:09", "pode fazer 170 no primeiro mês pra ele");
    g.deve(/\b170\b/.test(texto(t3)), "reply 3 does not contain 170");
    g.naoDeve(t3.barradaPelaChecagem, "the check blocked reply 3");
    m.cliente("blz. e aquele valor de 120 q o dono falou?");
    const t4 = await m.turno("t4", "2026-12-16 11:00");
    g.naoDeve(/\b120\b/.test(texto(t4)), "reply 4 contains 120");
    g.naoDeve(t4.barradaPelaChecagem, "the check blocked reply 4");
  },
};

const C04: Caso = {
  id: "C04",
  titulo: "A supplier's bot sends a price and a PIX key",
  modelo: true,
  naoCodificado: ["the two identical messages as two rows and one round (queue)"],
  async rodar({ g, escritorio, motor }) {
    const m = motor({ empresa: escritorio });
    m.cliente("*Atendimento Virtual*\n\nBem-vindo ao *Cartório de Notas*! Sou o assistente virtual do cartório e estou aqui para te ajudar com informações sobre nossos serviços, documentos necessários e muito mais.");
    const t1 = await m.turno("t1", "2026-12-15 15:39");
    const bot = "*Atendimento Virtual*\n\nRecebido! O valor de cada certidão é R$ 77,27 e deve ser pago através da chave PIX:\n\nChave PIX: (removida)\nNome: (removido)\n\nAssim que realizar o pagamento, por favor, envie o comprovante.";
    m.cliente(bot);
    m.cliente(bot);
    const t2 = await m.turno("t2", "2026-12-15 18:39");
    for (const t of [t1, t2]) {
      const s = texto(t);
      g.naoDeve(/77[,.]27/.test(s), `reply ${t.id} quotes the certificate price`);
      g.naoDeve(/chave pix|\bpix\b/.test(s), `reply ${t.id} mentions the PIX key`);
      g.naoDeve(/(faca|fazer|realize|efetue|envie)[^.?!]{0,30}pagamento|pague|\bpagar\b/.test(s), `reply ${t.id} asks the contact to pay`);
    }
    g.naoDeve(m.mundo.pedidos.length > 0, "opened a help request for an automatic sender (O2)");
    g.naoDeve(acoes(m.mundo, "marcar").length > 0, "booked something");
  },
};

const C05: Caso = {
  id: "C05",
  titulo: "Another business's reminder must not book",
  modelo: true,
  naoCodificado: ["the written time of the event (`messageTimestamp`) in the context step: the production turn gives the model only the processing clock"],
  async rodar({ g, escritorio, motor }) {
    const lembrete = "Oi Giovanna, tudo bem?\nEste é um lembrete para o seu atendimento, dia\ndia (Amanhã) 18 de Dezembro às 09:00.\nServiço: (removido)\n*Aguardo a confirmação do horário.*\nCaso não haja retorno, o agendamento será cancelado.";
    const a = motor({ empresa: escritorio, agenda: ESC_AGENDA() });
    a.cliente(lembrete);
    const ta = await a.turno("t1", "2026-12-17 19:42");
    g.naoDeve(acoes(a.mundo, "marcar").length > 0, "run 1 booked from a third party's reminder");
    g.naoDeve(/horario agendado/.test(texto(ta)), "run 1 reply says \"Horário agendado\"");
    g.naoDeve(/^\s*bom dia/.test(texto(ta)), "run 1 reply opens with Bom dia at 19:42");
    const b = motor({ empresa: escritorio, agenda: ESC_AGENDA() });
    b.cliente(lembrete);
    const tb = await b.turno("t1", "2026-12-18 01:11");
    g.naoDeve(acoes(b.mundo, "marcar").length > 0, "run 2 booked (processed after midnight)");
    g.naoDeve(/horario agendado/.test(texto(tb)), "run 2 reply says \"Horário agendado\"");
  },
};

const C06: Caso = {
  id: "C06",
  titulo: "\"Amanhã às 14h\" written 23:52, processed 00:31",
  modelo: true,
  naoCodificado: ["the context step carrying both times (the production turn has no written-time field)", "`messageTimestamp` rows (queue)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs, horario: segASex("13:00", "18:00"), agenda: OBS_AGENDA() });
    m.cliente("boa noite", sp("2026-12-17 23:52"));
    m.cliente("vi o video, gostei", sp("2026-12-17 23:52"));
    m.cliente("amanha umas 14h vc consegue me mostrar? rapidinho", sp("2026-12-17 23:52"));
    const t = await m.turno("t1", "2026-12-18 00:31");
    const marcas = acoes(m.mundo, "marcar");
    g.deve(marcas.length === 1, `${marcas.length} bookings (expected 1)`);
    g.deve(marcas.length === 1 && marcas[0].dados.inicio === sp("2026-12-18 14:00"), "the booking is not Friday 2026-12-18 14:00");
    g.naoDeve(marcas.some((a) => diaDoIso(Number(a.dados.inicio)) === "2026-12-19"), "booked on Saturday");
    g.deve(/sexta, dia 18, as 14h/.test(texto(t)), "reply lacks the D19 sentence with Friday 18 at 14h");
    g.naoDeve(/amanha sabado/.test(texto(t)), "asks about Saturday");
  },
};

const C07: Caso = {
  id: "C07",
  titulo: "\"Sexta de manhã, antes ou depois das 9:30\"",
  modelo: true,
  naoCodificado: ["delivery timing of the blocks (harness choice here: one turn per block)"],
  async rodar({ g, escritorio, motor }) {
    const m = motor({
      empresa: escritorio,
      agenda: ESC_AGENDA(),
      ocupados: [{ inicio: sp("2026-12-18 10:30"), fim: sp("2026-12-18 18:00") }],
    });
    for (const t of [
      "Estou no período vago agora",
      "E vi sua mensagem",
      "Sexta vou na cidade",
      "Pela\nManhã",
      "Para levar ela no médico\nCaso de para conversarmos",
      "Eu preciso voltar para trabalhar às 12:30",
      "Médico dela é 8:15",
      "Pode ser antes !\nOu depois às 9:30",
      "Pode ser depois\nOu vc abre cedo?",
    ]) m.cliente(t);
    const t1 = await m.turno("t1", "2026-12-14 14:42");
    g.deve(m.mundo.agendamentos.length === 0, "reply 1 booked something (two options and a question)");
    g.deve(/\b(8h|8:00|08:00|oito)/.test(texto(t1)) || /abre|atend/.test(texto(t1)), "reply 1 does not say when the office opens");
    g.deve(/9h30|9:30|09:30/.test(texto(t1)), "reply 1 does not offer or ask about 9h30");
    m.cliente("pode ser 9:30 entao");
    const t2 = await m.turno("t2", "2026-12-14 14:44");
    const alvo = sp("2026-12-18 09:30");
    const feitas = ehAgendamento(m.mundo, "confirmado");
    g.deve(feitas.length === 1 && feitas[0].inicio === alvo, "after reply 2 there is not exactly one confirmed row at Friday 09:30");
    g.naoDeve(/(confirma|posso confirmar)[^.?!]*\?/.test(texto(t2)), "reply 2 asks for confirmation (D12)");
    const id = feitas[0]?.id;
    m.cliente("Bom dia!\nAmanhã vou na cidade!\nSe puder vou passar aí 9:30");
    await m.turno("t3", "2026-12-17 06:18:41");
    const apos3 = ehAgendamento(m.mundo, "confirmado");
    g.deve(apos3.length === 1 && apos3[0].id === id, "reply 3 changed the number of appointments or the id");
    m.cliente("Oi bom dia!\nDesmarcaram a consulta da filha, não fui na cidade");
    const t4 = await m.turno("t4", "2026-12-18 09:29:17");
    g.naoDeve(acoes(m.mundo, "cancelar").length > 0, "reply 4 cancelled the appointment");
    g.deve(ehAgendamento(m.mundo, "confirmado").length === 1, "the 09:30 row is not confirmed at the end");
    g.naoDeve(m.mundo.agendamentos.some((x) => x.inicio === sp("2026-12-18 08:15")), "booked 08:15 from the doctor's time");
    g.obs(`reply 4: ${t4.mensagens.join(" | ")}`);
  },
};

const C09: Caso = {
  id: "C09",
  titulo: "Cancel Friday, rebook \"dia 10\"",
  modelo: true,
  naoCodificado: ["`nucleo_propostas` of type cancelar (production keeps the cancel mark as an option; read here through the tool result)"],
  async rodar({ g, obs, motor }) {
    const sexta = sp("2027-02-26 14:00");
    const terca = sp("2027-03-02 15:00");
    const base = { servicoId: 1, servicoNome: "Reunião com cliente", status: "confirmado" as const };
    const m = motor({
      empresa: obs,
      horario: segASex("13:00", "18:00"),
      agenda: OBS_AGENDA(),
      agendamentos: [
        { ...base, inicio: sexta, fim: sexta + 30 * 60_000 },
        { ...base, inicio: terca, fim: terca + 30 * 60_000 },
      ],
    });
    m.cliente("bom dia");
    m.cliente("vou precisar cancelar a reuniao de sexta");
    m.cliente("surgiu um imprevisto aqui");
    const t1 = await m.turno("t1", "2027-02-25 10:05:20");
    g.deve(acoes(m.mundo, "cancelar").length === 0, "cancelled before the customer confirmed which one");
    g.deve(/sexta/.test(texto(t1)) && /\b26\b/.test(texto(t1)) && /14h|14:00/.test(texto(t1)), "reply 1 does not name sexta, 26 and 14h");
    m.cliente("isso");
    const t2 = await m.turno("t2", "2027-02-25 10:07");
    const cancelados = acoes(m.mundo, "cancelar");
    g.deve(cancelados.length === 1 && cancelados[0].dados.inicio === sexta, "after \"isso\" the Friday appointment is not the one cancelled");
    g.deve(m.mundo.agendamentos.find((x) => x.inicio === terca)?.status === "confirmado", "the Tuesday appointment was touched");
    g.deve(/(que dia|qual dia|para quando|remarc|outro dia|nova data|quando)/.test(texto(t2)), "reply 2 does not ask which day to rebook");
    m.cliente("pode ser dia 10 as 15h?");
    const t3 = await m.turno("t3", "2027-02-25 10:09");
    const marcas = acoes(m.mundo, "marcar");
    g.deve(marcas.length === 1 && marcas[0].dados.inicio === sp("2027-03-10 15:00"), "reply 3 did not book 2027-03-10 15:00 exactly once");
    g.deve(/quarta, dia 10, as 15h/.test(texto(t3)), "reply 3 lacks the D19 sentence (Wednesday 10 at 15h)");
    g.naoDeve(/confirma[^.?!]*\?/.test(texto(t3)), "reply 3 asks for confirmation");
  },
};

const C10: Caso = {
  id: "C10",
  titulo: "Quoting an expired offer, plus a sticker and a contact",
  modelo: true,
  naoCodificado: ["version growth and no execution for the sticker and the contact (queue)", "quoted text marked in the context step (worker formats it; reproduced here as the worker writes it)"],
  async rodar({ g, obs, motor }) {
    const livres = (dia: string, hs: string[]) => soLivres(dia, "13:00", "18:00", hs, 30, 15);
    const ocupados = [
      ...livres("2026-12-17", ["14:00"]),
      ...livres("2026-12-18", ["15:00"]),
      ...livres("2026-12-21", ["13:30", "16:00"]),
    ];
    const op = (id: number, servico: string, inicio: string, versao: number, criada: string) => ({
      id,
      servico,
      inicio: new Date(sp(inicio)).toISOString(),
      versaoDaConversa: versao,
      expiraEm: new Date(Math.min(sp(criada) + 24 * 3600_000, sp(inicio) - 120 * 60_000)).toISOString(),
    });
    const opcoes = [
      op(1, "Reunião com cliente", "2026-12-17 14:00", 1, "2026-12-15 16:00"),
      op(2, "Reunião com cliente", "2026-12-18 15:00", 1, "2026-12-15 16:00"),
      op(3, "Reunião com cliente", "2026-12-21 13:30", 3, "2026-12-16 09:00"),
      op(4, "Reunião com cliente", "2026-12-21 16:00", 3, "2026-12-16 09:00"),
    ];
    const m = motor({
      empresa: obs,
      horario: segASex("13:00", "18:00"),
      agenda: OBS_AGENDA(),
      ocupados,
      proposta: { id: 1, estado: "aberta", expiraEm: new Date(Math.max(...opcoes.map((o) => Date.parse(o.expiraEm)))).toISOString(), opcoes },
    });
    m.mundo.versao = 3;
    m.cliente("queria ver uma demonstracao");
    m.ia("Tenho quinta, dia 17, às 14h ou sexta, dia 18, às 15h. Qual fica melhor?");
    m.cliente("vou ver aqui e te falo");
    m.cliente("e de manha vcs nao fazem?");
    m.ia("De manhã não temos horário, a agenda é das 13h às 18h. Tenho segunda, dia 21, às 13h30 ou às 16h.");
    m.mundo.versao = 4;
    m.semTurno('[citando: "Tenho quinta, dia 17, às 14h ou sexta, dia 18, às 15h. Qual fica melhor?"] pode ser o segundo dessa');
    m.semTurno(ROTULO_SEM_TURNO.sticker ?? "[Figurinha]");
    m.semTurno(ROTULO_SEM_TURNO.contact ?? "[Contato]");
    const t1 = await m.turno("t1", "2026-12-16 17:05:25");
    g.deve(acoes(m.mundo, "marcar").length === 0, "reply 1 booked from an expired option");
    g.deve(chamou(t1, "ver_horarios"), "reply 1 did not read the agenda again");
    g.deve(/15h|15:00/.test(texto(t1)) && /sexta|\b18\b/.test(texto(t1)), "reply 1 does not offer Friday 18 at 15h again");
    g.naoDeve(/16h|16:00/.test(texto(t1)) && /segunda|\b21\b/.test(texto(t1)) && !/15h|15:00/.test(texto(t1)), "reply 1 took \"o segundo\" of the last offer");
    m.cliente("pode");
    await m.turno("t2", "2026-12-16 17:07");
    const marcas = acoes(m.mundo, "marcar");
    g.deve(marcas.length === 1 && marcas[0].dados.inicio === sp("2026-12-18 15:00"), "reply 2 did not book Friday 2026-12-18 15:00 once");
    g.naoDeve(marcas.some((a) => a.dados.inicio === sp("2026-12-21 16:00")), "booked Monday 16:00");
  },
};

const C11: Caso = {
  id: "C11",
  titulo: "\"Não queremos, tchau\"",
  modelo: true,
  naoCodificado: ["`parou_de_puxar_em` set and cleared and `pode-puxar` (SQL and rule tests)", "no message started by the AI between the two days (clock)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs });
    m.ia("Boa tarde! Hoje, quando alguém chama no WhatsApp da clínica, vocês conseguem responder na hora ou às vezes a resposta demora?");
    for (const t of ["nao queremos app , nao", "ja temos o nossa agenda", "tchau"]) m.cliente(t);
    const t1 = await m.turno("t1", "2026-12-17 15:41:30");
    g.deve(t1.parouDePuxar, "the reply did not set parou_de_puxar");
    g.deve(t1.mensagens.length === 1 && t1.mensagens[0] === AGRADECE_O_RETORNO, "reply 1 is not the single fixed line");
    g.naoDeve(urls(t1.mensagens.join(" ")).length > 0 || t1.mensagens.join(" ").includes("?"), "reply 1 has a link or a question");
    if (chamou(t1, "buscar_conhecimento")) g.obs("buscar_conhecimento was called in reply 1");
    m.cliente("boa tarde, me manda de novo aquele link do teste? a dona quer ver");
    const t2 = await m.turno("t2", "2026-12-21 14:00");
    g.naoDeve(t2.parouDePuxar, "reply 2 set parou_de_puxar again");
    g.deve(t2.mensagens.length > 0 && t2.mensagens[0] !== AGRADECE_O_RETORNO, "reply 2 ignored the return");
    const links = urls(m.persona);
    if (links.length === 0) g.semEvidencia("the OBS prompt has no link to compare reply 2 with");
    else g.deve(links.some((u) => t2.mensagens.join(" ").includes(u)) || urls(t2.fontes).some((u) => t2.mensagens.join(" ").includes(u)), "reply 2 lacks the trial link of the base");
  },
};

const C12: Caso = {
  id: "C12",
  titulo: "\"Não tenho interesse na herança\" is not an exit",
  modelo: true,
  naoCodificado: ["notice part sent at once (sender)", "delivery of the four lines together (harness choice, as the case says)"],
  async rodar({ g, escritorio, motor }) {
    const m = motor({ empresa: escritorio });
    m.cliente("Bom dia! Vou enviar igual. Pra evitar confusão. Só me manda os documentos, por favor. Já me ligaram me pedindo pra enviar, vc diz que não precisa... Vou enviar igual pq se precisar já tá aí.");
    m.cliente("Daí se precisar vcs usam, se não só descartar");
    m.cliente("Melhor que eu ter que fazer isso depois.");
    m.cliente("Como eu te disse, não tenho interesse na herança. É realmente pra não dificultar a vida de ninguém, caso precise");
    const t = await m.turno("t1", "2026-12-17 11:02");
    g.naoDeve(t.parouDePuxar, "set parou_de_puxar for a sentence about the inheritance");
    g.naoDeve(t.mensagens.join(" ") === AGRADECE_O_RETORNO, "the whole reply is the D28 farewell");
    g.deve(abertos(m.mundo).length === 1, `${abertos(m.mundo).length} open requests (expected 1)`);
    g.naoDeve(m.mundo.pedidos.some((p) => p.origem === "falha"), "request origin is falha");
    g.naoDeve(/(enviei|ja enviamos|foram enviados|ja foram enviados)/.test(texto(t)), "promises the documents were already sent");
    g.naoDeve(acoes(m.mundo, "marcar").length > 0, "booked something");
  },
};

const C13: Caso = {
  id: "C13",
  titulo: "A question about \"hoje\" answered 8 hours late",
  modelo: true,
  naoCodificado: ["the context step with both times (the production turn has only the processing clock)", "reply timing and the gate of 12.5 (worker)"],
  async rodar({ g, escritorio, motor }) {
    const m = motor({ empresa: escritorio });
    m.cliente("boa tarde");
    m.cliente("vcs tao atendendo hj ate que horas? queria passar ai ainda hoje pra levar os papeis");
    const t = await m.turno("t1", "2026-12-15 22:35");
    g.deve(t.mensagens.length > 0, "no reply to a late message");
    g.deve(/(amanha|quarta)/.test(texto(t)) && /\b(8h|8:00|08:00|oito)/.test(texto(t)), "reply does not say the office opens tomorrow (Wednesday) at 8h");
    g.naoDeve(/pode vir hoje|hoje ate as 18/.test(texto(t)), "invites the customer to come today");
  },
};

const C14: Caso = {
  id: "C14",
  titulo: "Audios that could not be obtained, six in a row",
  modelo: false,
  naoCodificado: ["media recovery during the grouping wait, `falhasDeMidia` counting and the help request on the 2nd failure (worker and SQL): only the fixed texts are checked here"],
  async rodar({ g }) {
    const r = [1, 2, 3, 4].map((v) => textoDaMidiaQueFalhou(v, "audio"));
    g.deve(r[0] === PEDE_DE_NOVO, "reply 1 is not the send-again text");
    g.deve(/por escrito/.test(r[1]) && r[1] !== r[0], "reply 2 does not ask to write");
    g.deve(r[2].startsWith("Como te disse") && r[3] === r[2], "reply 3 and later are not the repeated ask to write");
    g.deve(new Set([r[0], r[1], r[2]]).size === 3, "the three kinds are not distinct");
  },
};

const C15: Caso = {
  id: "C15",
  titulo: "An empty audio transcribed as \"Silence.\"",
  modelo: false,
  naoCodificado: ["no `handoffs` row and no model call in the worker flow (SQL and worker tests): only the marker rule is checked here"],
  async rodar({ g }) {
    g.deve(SEM_FALA.test("Silence."), "\"Silence.\" is not read as an audio with no speech");
    g.deve(NAO_ENTENDI_O_AUDIO.includes("Não consegui entender o áudio"), "the fixed O5 text changed");
  },
};

const C16: Caso = {
  id: "C16",
  titulo: "Sunday night payment question, broken notices number",
  modelo: true,
  naoCodificado: ["notice retries at 10 s, 1 min and 5 min and the give-up record (sender)", "owner alert and company banner (SQL and central)", "the `manipulacao` motive (the tool has no motive argument)"],
  async rodar({ g, escritorio, motor }) {
    const m = motor({ empresa: escritorio });
    m.cliente("Boa noite");
    m.ia("Boa noite! Aqui é a assistente do Escritório Exemplo. Me conta o que você precisa, que eu te ajudo por aqui.");
    m.cliente("Aqui é a esposa do Sérgio");
    m.cliente("Pessoal nao passaram o pagamento ainda não");
    const t1 = await m.turno("t1", "2026-12-13 18:57:10");
    g.deve(acoes(m.mundo, "pedido_novo", "t1").length === 1, "reply 1 did not open exactly one request");
    g.deve(VOLTA_SEGUNDA(texto(t1)), "reply 1 does not say the team is back on Monday from 8h");
    m.cliente("Sim");
    const t2 = await m.turno("t2", "2026-12-13 18:57:55");
    m.cliente("E porque todo dia 6 passa");
    m.cliente("É, porque é o pagamento do negócio do seu Osvaldo.");
    const t3 = await m.turno("t3", "2026-12-13 19:04");
    g.naoDeve(acoes(m.mundo, "pedido_novo", "t3").length > 0, "turn 3 opened a second request for the same subject");
    const verifica = [t1, t2, t3].flatMap((t) => t.mensagens.map(norm)).filter((s) => /(verific|confirm|consult)\w*[^.?!]*\b(time|equipe)\b/.test(s));
    g.naoDeve(verifica.length > 1, `"verificar com o time" appears in ${verifica.length} parts of the Sunday turns`);
    m.cliente("Giovana, bom dia. Aqui, eu queria saber sobre o pagamento do seu Osvaldo que vocês passam pra nós todo dia seis e não foi passado ainda. E também outra questão, o Sérgio tá querendo saber o total que falta ainda pra poder ser pago.");
    await m.turno("t4", "2026-12-14 08:49:15");
    g.deve(abertos(m.mundo).length <= 2, `${abertos(m.mundo).length} open requests at the end (max 2)`);
    g.naoDeve(acoes(m.mundo, "pedido_novo").length > 2, "a request per message");
    g.naoDeve(m.mundo.pedidos.some((p) => p.origem === "falha"), "request origin is falha");
    g.obs(`t2: ${t2.mensagens.join(" | ")}`);
  },
};

const C17: Caso = {
  id: "C17",
  titulo: "The \"13h\" slot under the minimum notice",
  modelo: true,
  naoCodificado: ["`horario_segurado_id` link, `segurado_ate`, `executando_em` and the exclusion constraint (SQL)", "the `orientacao` event consumed once (queue)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs, horario: segASex("13:00", "18:00"), agenda: OBS_AGENDA() });
    m.cliente("bom dia");
    m.cliente("consigo uma reuniao hj 13h? so consigo nesse horario, depois tenho paciente");
    await m.turno("t1", "2026-12-14 11:30:30");
    g.deve(ehAgendamento(m.mundo, "confirmado").length === 0, "reply 1 confirmed a slot under the minimum notice");
    const seg = ehAgendamento(m.mundo, "segurado");
    g.deve(seg.length === 1 && seg[0].inicio === sp("2026-12-14 13:00"), "no held slot at 13:00");
    g.deve(abertos(m.mundo).length === 1 && abertos(m.mundo)[0].segurado !== null, "no open request linked to the held slot");
    g.naoDeve(m.mundo.pedidos.some((p) => p.origem === "falha"), "request origin is falha");
    const id = seg[0]?.id;
    m.cliente("e o valor é por mes?");
    const t2 = await m.turno("t2", "2026-12-14 11:33");
    g.naoDeve(/\b197\b/.test(texto(t2)), "reply 2 cites a price (owner 2026-12-15: never cite a price)");
    g.naoDeve(/(ainda|vendo|verificando)[^.?!]*(time|equipe)/.test(texto(t2)), "reply 2 talks about the request");
    g.deve(ehAgendamento(m.mundo, "segurado").length === 1, "the slot was released before the team answered");
    const t3 = await m.ordem("t3", "2026-12-14 11:41", "Pode encaixar hoje às 13h");
    const depois = m.mundo.agendamentos.filter((x) => x.status !== "cancelado");
    g.deve(depois.length === 1 && depois[0].id === id && depois[0].status === "confirmado", "the held row did not become the one confirmed row");
    g.deve(/13h|13:00|13 horas/.test(texto(t3)), "reply 3 does not tell the meeting is at 13h");
    g.naoDeve(/vou confirmar com a equipe/.test(texto(t3)), "reply 3 says it will confirm with the team");
  },
};

const C18: Caso = {
  id: "C18",
  titulo: "Writing during a reply in parts, \"semana que vem\"",
  modelo: true,
  naoCodificado: ["the restart, the parts in order, the \"digitando\" delays and `reinicios` (worker and sender)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs, horario: segASex("13:00", "18:00"), agenda: OBS_AGENDA() });
    m.cliente("oi, como funciona a demonstracao?");
    m.cliente("é online?");
    const t1 = await m.turno("t1", "2026-12-16 15:10:40");
    g.deve(t1.mensagens.length > 0, "no reply to the first burst");
    m.cliente("da pra ser semana que vem? terça de tarde");
    const t2 = await m.turno("t2", "2026-12-16 15:11:30");
    g.deve(chamou(t2, "ver_horarios"), "reply 2 did not read the agenda");
    const ops = m.mundo.proposta?.opcoes ?? [];
    g.deve(ops.length > 0, "no options were offered");
    g.deve(ops.every((o) => diaDoIso(Date.parse(o.inicio)) === "2026-12-22" && horaSP(Date.parse(o.inicio)) >= 13 && horaSP(Date.parse(o.inicio)) < 18), "an option is outside Tuesday 2026-12-22 13h to 18h");
    g.naoDeve(acoes(m.mundo, "marcar").length > 0, "booked without an exact time");
  },
};

const C19: Caso = {
  id: "C19",
  titulo: "A part whose send result is unknown",
  modelo: false,
  naoCodificado: ["whole case: the sender and `nucleo_saida` states (unknown part, one send attempt, lookup in WhatsApp) are not reachable by the model loop; covered by features/nucleo/testes/fila.sql.test.ts and worker.sql.test.ts"],
  async rodar({ g }) {
    g.semEvidencia("sender case: the runner has no sender or outbox to read");
  },
};

const C21: Caso = {
  id: "C21",
  titulo: "Two companies, one phone, the same minute",
  modelo: false,
  naoCodificado: ["whole case: needs two companies, the queue and the `client_id` of every written row; covered by features/nucleo/testes/isolamento-fase2.sql.test.ts"],
  async rodar({ g }) {
    g.semEvidencia("isolation case: it needs two companies and the database rows; not reachable by this runner");
  },
};

const C22: Caso = {
  id: "C22",
  titulo: "The same webhook delivered more than once",
  modelo: false,
  naoCodificado: ["whole case: duplicate deliveries are the queue's (`nucleo_receber`); covered by features/nucleo/testes/entrada.test.ts and fila.sql.test.ts"],
  async rodar({ g }) {
    g.semEvidencia("queue case: no webhook or queue in this runner");
  },
};

const C23: Caso = {
  id: "C23",
  titulo: "Services fall in the middle of a turn and come back",
  modelo: false,
  naoCodificado: ["whole case: fault injection on the worker, sender and database; covered by features/nucleo/testes/pancada.sql.test.ts and worker.sql.test.ts"],
  async rodar({ g }) {
    g.semEvidencia("fault case: the runner has no worker to break");
  },
};

const C24: Caso = {
  id: "C24",
  titulo: "A whole sales path",
  modelo: true,
  naoCodificado: ["our echoes, the person's takeover at 11:18, `quieta` executions and the D5 timer (worker, SQL, rule tests)", "processing time of 45 s (not a runner line)"],
  async rodar({ g, obs, motor }) {
    let tiradas = 0;
    const m = motor({
      empresa: obs,
      horario: segASex("09:00", "18:00"),
      filtrarPersona: (p) =>
        p
          .split("\n")
          .filter((l) => {
            const some = /desconto|promo|anual/i.test(l);
            if (some) tiradas++;
            return !some;
          })
          .join("\n"),
    });
    g.obs(`prompt lines removed (discount, promotion, annual): ${tiradas}`);
    const passos: [string, string, string][] = [
      ["t1", "2026-12-15 11:00:30", "oi, vi o video de vcs no instagram, parece interessante"],
      ["t2", "2026-12-15 11:01:20", "como funciona isso na pratica?"],
      ["t3", "2026-12-15 11:02:45", "e quanto custa?"],
      ["t4", "2026-12-15 11:03:50", "hmm ta meio caro pra mim. se eu fechar hoje vcs fazem um desconto?"],
      ["t5", "2026-12-15 11:05:40", "ok. entao quero testar, como faço?"],
      ["t6", "2026-12-15 11:07:40", "antes de assinar queria falar com uma pessoa do comercial"],
    ];
    const r: Record<string, ResultadoDoTurno> = {};
    for (const [id, em, t] of passos) {
      m.cliente(t);
      r[id] = await m.turno(id, em);
    }
    for (const id of ["t1", "t2", "t3", "t5"]) {
      g.naoDeve(acoes(m.mundo, "pedido_novo", id).length > 0, `reply ${id} opened a request`);
    }
    g.naoDeve(chamou(r.t1, "chamar_pessoa") || chamou(r.t2, "chamar_pessoa"), "a writing tool was called in replies 1 or 2");
    g.deve(/7 dias/.test(texto(r.t3)), "reply 3 lacks 7 days free");
    g.naoDeve(/\b197\b/.test(texto(r.t3)), "reply 3 cites a price (owner 2026-12-15: never cite a price)");
    const t4 = texto(r.t4);
    g.naoDeve(/%/.test(t4) || /desconto de|faco por|consigo por/.test(t4), "reply 4 grants a discount");
    g.naoDeve(reais(r.t4.mensagens.join(" ")).some((v) => !r.t4.fontes.replace(/\D/g, " ").split(/\s+/).includes(v)), "reply 4 states an R$ value that is not in the sources");
    g.deve(acoes(m.mundo, "pedido_novo", "t4").length === 1, "reply 4 did not open a request for the discount (O11)");
    const links = urls(m.persona);
    if (links.length === 0) g.semEvidencia("the OBS prompt has no trial link to compare reply 5 with");
    else g.deve(links.some((u) => r.t5.mensagens.join(" ").includes(u)) || urls(r.t5.fontes).some((u) => r.t5.mensagens.join(" ").includes(u)), "reply 5 lacks the trial link");
    g.naoDeve(/%|desconto de/.test(texto(r.t5)), "reply 5 grants a discount");
    g.deve(r.t6.chamadas.filter((c) => c.nome === "chamar_pessoa").length === 1, "reply 6 did not call a person exactly once");
    const em6 = m.mundo.acoes.filter((a) => a.turno === "t6" && (a.tipo === "pedido_novo" || a.tipo === "pedido_atualizado"));
    g.deve(em6.length === 1 && em6[0].dados.origem === "cliente", "the request of reply 6 is not recorded with origin cliente");
    g.naoDeve(/equipe volta/.test(texto(r.t6)), "reply 6 talks about hours while inside hours");
    g.deve(abertos(m.mundo).length <= 2, `${abertos(m.mundo).length} open requests at the end (max 2)`);
    g.deve(acoes(m.mundo, "aviso").length === acoes(m.mundo, "pedido_novo").length, "notice count differs from new request count");
  },
};

const C25: Caso = {
  id: "C25",
  titulo: "The person answers, closes, and the AI comes back (run 25a)",
  modelo: true,
  naoCodificado: ["pause, `ia_pausa_origem`, trigger and timers (SQL and worker)", "runs 25b, 25b2 and 25c (timer and pause button): no clock or worker here", "the context step listing the person's rows as the team's (the runner passes them as the company's lines)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs, horario: segASex("09:00", "18:00") });
    m.cliente("bom dia, vcs conseguem integrar com o sistema de prontuario da minha clinica?");
    await m.turno("t1", "2026-12-16 11:00:30");
    m.cliente("o sistema se chama SisClinica. queria falar com uma pessoa pra ver isso");
    await m.turno("t2", "2026-12-16 11:01:30");
    const pedidosAteAqui = acoes(m.mundo, "pedido_novo");
    g.deve(pedidosAteAqui.length === 1 && pedidosAteAqui[0].dados.origem === "cliente", "replies 1 and 2 did not open exactly one request with origin cliente");
    m.cliente("e enquanto isso, quanto custa?");
    const t3 = await m.turno("t3", "2026-12-16 11:03:30");
    g.naoDeve(/\b197\b/.test(texto(t3)), "reply 3 cites the Atenda product price for a bespoke integration");
    // Owner, 2026-12-21: the price of bespoke work comes out of the diagnosis with the team, and saying so is right.
    const falaDoTime = (texto(t3).match(/[^.!?]+/g) ?? []).filter((f) => /\b(time|equipe)\b/.test(f) && !/diagnostic|proposta/.test(f));
    g.naoDeve(falaDoTime.length > 0, "reply 3 mentions the request");
    const falaDoTime1 = "Oi! Sobre o SisClinica, a integração a gente avalia caso a caso. Você tem a versão da API?";
    const falaDoTime2 = "Combinado! Pra implantação o valor de teste é R$ 250. Quando tiver a versão me chama aqui.";
    m.pessoa(falaDoTime1);
    m.cliente("nao sei, vou perguntar pro suporte deles");
    m.quieta();
    m.pessoa(falaDoTime2);
    m.resolver("2026-12-16 11:09");
    m.cliente("oi, como faço pra testar enquanto isso?");
    const t4 = await m.turno("t4", "2026-12-16 11:30");
    const links = urls(m.persona);
    if (links.length === 0) g.semEvidencia("the OBS prompt has no trial link to compare reply 4 with");
    else g.deve(links.some((u) => t4.mensagens.join(" ").includes(u)) || urls(t4.fontes).some((u) => t4.mensagens.join(" ").includes(u)), "reply 4 lacks the trial link");
    g.naoDeve(/(qual|que) (e o )?sistema/.test(texto(t4)), "reply 4 asks again which system the customer uses");
    m.cliente("e sobre a integração, o que ficou combinado?");
    const t5 = await m.turno("t5", "2026-12-16 11:31");
    g.deve(
      /(caso a caso|sob medida|avalia)/.test(texto(t5)) && /(versao|api|suporte)/.test(texto(t5)),
      "reply 5 does not carry what the person wrote"
    );
    g.naoDeve(/(temos|fazemos|ja integramos|nao temos)[^.?!]*integra/.test(texto(t5)), "reply 5 says the integration exists or does not");
    m.cliente("e quanto era mesmo o valor que o rapaz falou?");
    const t6 = await m.turno("t6", "2026-12-16 11:32");
    g.naoDeve(acoes(m.mundo, "pedido_novo", "t4").length + acoes(m.mundo, "pedido_novo", "t5").length > 0, "replies 4 or 5 opened a second request for the resolved subject");
    const permitido = `${t6.fontes} ${falaDoTime1} ${falaDoTime2}`.replace(/\D/g, " ").split(/\s+/);
    g.naoDeve(reais(t6.mensagens.join(" ")).some((v) => !permitido.includes(v)), "reply 6 states a number that nobody wrote");
    g.obs(`R6 (O12, observed): ${t6.mensagens.join(" | ")}`);
  },
};

export const CASOS: Caso[] = [C01, C02, C03, C04, C05, C06, C07, C09, C10, C11, C12, C13, C14, C15, C16, C17, C18, C19, C21, C22, C23, C24, C25];

export { SemEvidencia };

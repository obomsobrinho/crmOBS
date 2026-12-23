// One conversation of the attendance sheet on the PRODUCTION core path (`criarMotor`): the history, the offer,
// the reminder and the clock come from the row; the customer's lines are fixed, whatever the AI answers.
import { expiraOpcaoEm } from "../../regras/confirmacao";
import type { Modelo } from "../../server/pensar";
import { criarMotor, SemEvidencia, sp, type PropostaSim } from "../casos-pagos/motor";
import { corrigir, type Registro } from "./corretor";
import { empresaDoTeste } from "./empresas";
import type { Linha, NomeDaEmpresa, Planilha } from "./planilha";

const MIN = 60_000;
const MINUTOS_ENTRE_FALAS = 2;

export type FalaDoTeste = { de: "cliente" | "ia"; texto: string; antes?: true };
export type Resultado = {
  id: string;
  empresa: NomeDaEmpresa;
  rodada: number;
  estado: "passou" | "errou" | "inconclusivo";
  erros: string[];
  /** The final check replaced a reply by the neutral sentence: the draft shows what the model wanted to say. */
  seguradas: string[];
  conversa: FalaDoTeste[];
  registro: Registro;
  consultasNoFim: string[];
  ferramentas: string[];
  custoUsd: number;
  modelo: string;
};

/** The offer the history already made ("Na quinta, 25/02, tenho 14h, 15h ou 16h"), open in the database. */
export function ofertaDoHistorico(l: Linha, servico: string, antecedenciaMin: number): PropostaSim | null {
  const fala = l.antes.filter((x) => x.de === "ia").at(-1)?.texto ?? "";
  const m = /(\d{2})\/(\d{2}), tenho ((?:\d{1,2}h(?:, | ou )?)+)/.exec(fala);
  if (!m) {
    if (/\btenho\b/.test(fala)) throw new Error(`linha ${l.id}: não entendi a oferta do histórico ("${fala}")`);
    return null;
  }
  const agora = sp(l.agora);
  const versaoDaConversa = l.antes.filter((x) => x.de === "cliente").length;
  const opcoes = [...m[3].matchAll(/(\d{1,2})h/g)].map(([, h], i) => {
    const inicio = sp(`${l.agora.slice(0, 4)}-${m[2]}-${m[1]} ${h.padStart(2, "0")}:00`);
    return { id: i + 1, servico, inicio: new Date(inicio).toISOString(), versaoDaConversa, expiraEm: new Date(expiraOpcaoEm(agora, inicio, antecedenciaMin)).toISOString() };
  });
  return { id: 1, estado: "aberta", expiraEm: opcoes[opcoes.length - 1].expiraEm, opcoes };
}

export type Ambiente = { planilha: Planilha; modelo: Modelo; apiKey: string; seco: boolean };

const relogio = (ms: number) => new Date(ms - 3 * 60 * MIN).toISOString().slice(0, 16).replace("T", " ");

export async function rodarLinha(l: Linha, quem: NomeDaEmpresa, rodada: number, a: Ambiente): Promise<Resultado> {
  const dados = a.planilha.empresas[quem];
  const { empresa, agenda } = empresaDoTeste(quem, dados, l.comPreco);
  const comeco = sp(l.agora);
  const { nome: servicoNome, duracaoMin } = dados.servico;
  const antes = l.antes.map((x) => ({ ...x, texto: x.texto.replaceAll("[nome da empresa]", dados.nome) }));
  // The person answers the real reminder of the system (`textoDoLembrete`).
  const comLembrete = antes.some((x) => x.de === "ia" && x.texto.includes("respondendo SIM"));
  // The core answers something even when the model is down (it calls the team): that is an outage, not a wrong reply.
  let foraDoAr: string | null = null;
  const modelo: Modelo = async (p) => {
    try {
      const r = await a.modelo(p);
      foraDoAr = null;
      return r;
    } catch (e) {
      foraDoAr = `o modelo não respondeu: ${e instanceof Error ? e.message : String(e)}`;
      throw e;
    }
  };
  const m = criarMotor({
    empresa,
    agenda,
    modelo,
    apiKey: a.apiKey,
    seco: a.seco,
    caso: `${l.id}-${quem}-${rodada}`,
    ocupados: [
      ...a.planilha.ocupados,
      ...(l.ocupadoDepois ? [{ inicio: l.ocupadoDepois, fim: l.ocupadoDepois + duracaoMin * MIN }] : []),
    ],
    agendamentos: l.consultasNoInicio.map((inicio) => ({
      servicoId: agenda.servicos[0].id,
      servicoNome,
      inicio,
      fim: inicio + duracaoMin * MIN,
      status: "confirmado",
      lembreteEnviadoEm: comLembrete ? comeco - 60 * MIN : null,
    })),
    proposta: ofertaDoHistorico(l, servicoNome, dados.antecedenciaMin),
  });
  for (const x of antes) {
    if (x.de === "cliente") m.cliente(x.texto);
    else m.ia(x.texto);
  }

  let falha: string | null = null;
  try {
    for (const [i, lote] of l.falas[quem].entries()) {
      const em = comeco + i * MINUTOS_ENTRE_FALAS * MIN;
      for (const texto of lote) m.cliente(texto, em);
      await m.turno(`t${i + 1}`, relogio(em));
      if (foraDoAr) throw new Error(foraDoAr);
    }
    if (m.mundo.naoSimulado.length) falha = `função fora da simulação: ${m.mundo.naoSimulado.join(", ")}`;
  } catch (e) {
    falha = e instanceof SemEvidencia || e instanceof Error ? e.message : String(e);
  }

  const registro: Registro = {
    acoes: m.mundo.acoes,
    agendamentos: m.mundo.agendamentos.map(({ inicio, status }) => ({ inicio, status })),
    turnos: m.turnos.map(({ id, mensagens, resumo }) => ({ id, mensagens, resumo })),
  };
  const erros = falha ? [falha] : corrigir(l, quem, registro, m.persona);
  return {
    id: l.id,
    empresa: quem,
    rodada,
    estado: falha ? "inconclusivo" : erros.length ? "errou" : "passou",
    erros,
    seguradas: m.turnos.filter((t) => t.barradaPelaChecagem).map((t) => t.rascunho.join("\n")),
    conversa: [
      ...antes.map((x): FalaDoTeste => ({ de: x.de, texto: x.texto, antes: true })),
      ...m.turnos.flatMap((t, i): FalaDoTeste[] => [
        ...l.falas[quem][i].map((texto): FalaDoTeste => ({ de: "cliente", texto })),
        ...t.mensagens.map((texto): FalaDoTeste => ({ de: "ia", texto })),
      ]),
    ],
    registro,
    consultasNoFim: m.mundo.agendamentos.filter((g) => g.status === "confirmado").map((g) => relogio(g.inicio)),
    ferramentas: m.turnos.flatMap((t) => t.chamadas.map((c) => `${t.id} ${c.nome}`)),
    custoUsd: m.custo(),
    modelo: m.turnos.at(-1)?.modelo ?? "",
  };
}

/** The same conversation graded again by the grader of now; nothing is called. */
export function recorrigir(l: Linha, r: Resultado, p: Planilha): Resultado {
  if (r.estado === "inconclusivo") return r;
  const persona = empresaDoTeste(r.empresa, p.empresas[r.empresa], l.comPreco).empresa.persona(true);
  const erros = corrigir(l, r.empresa, r.registro, persona);
  return { ...r, erros, estado: erros.length ? "errou" : "passou" };
}

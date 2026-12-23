// Reader of the attendance sheet (`bancada/dados-reais/teste-atendimento.xlsx`, outside git): the ONE source of
// what the attendance test asks and expects. Every cell the code uses is read strictly: a value outside the
// agreed format stops the run with the row and the column, it is never guessed.
import ExcelJS from "exceljs";
import { DAY_ORDER, type BusinessHours } from "@/lib/agent-prompt";
import type { Intervalo } from "@/lib/agenda";
import { sp } from "../casos-pagos/motor";

export type NomeDaEmpresa = "clinica" | "escritorio";
export const EMPRESAS: NomeDaEmpresa[] = ["clinica", "escritorio"];

export type FalaAntes = { de: "cliente" | "ia"; texto: string };
/** One required item: any of the forms counts; `so` limits it to one company. */
export type Exigencia = { formas: string[]; so: NomeDaEmpresa | null };

export type Linha = {
  id: string;
  situacao: string;
  titulo: string;
  /** One entry per turn; each turn is the batch of messages that arrive together. */
  falas: Record<NomeDaEmpresa, string[][]>;
  certo: string;
  deve: Exigencia[];
  naoPode: string;
  time: "Sim" | "Não" | "Tanto faz";
  principal: boolean;
  /** "2027-02-23 10:00": the clock when the customer writes. */
  agora: string;
  comPreco: boolean;
  consultasNoInicio: number[];
  consultasNoFim: number[];
  segurado: { em: number; opcional: boolean } | null;
  presenca: boolean;
  antes: FalaAntes[];
  /** A slot another person takes after the offer and before the customer's answer. */
  ocupadoDepois: number | null;
};

export type DadosDaEmpresa = {
  nome: string;
  oQueE: string;
  endereco: string;
  horario: BusinessHours;
  servico: { nome: string; duracaoMin: number };
  antecedenciaMin: number;
  /** Label and text of each registered fact, in the order of the tab. */
  fatos: { rotulo: string; texto: string }[];
};

export type Planilha = { linhas: Linha[]; empresas: Record<NomeDaEmpresa, DadosDaEmpresa>; ocupados: Intervalo[]; livres: number[] };

const HORA_MS = 60 * 60_000;
const DATA_E_HORA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** The rows of the `empresas` tab that a company registers; the others are notes about the test. */
const FATOS = ["Horário", "Serviço", "Preço", "Pagamento", "Endereço", "O que levar", "Como atende", "Cancelar ou trocar"];

function texto(c: ExcelJS.Cell): string {
  const v = c.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v) return v.richText.map((r) => r.text).join("").trim();
  if (typeof v === "object") throw new Error(`célula ${c.address}: formato não esperado (data, fórmula ou link); use texto`);
  return String(v).trim();
}

function quando(s: string, onde: string): number {
  if (!DATA_E_HORA.test(s)) throw new Error(`${onde}: "${s}" não está no formato AAAA-MM-DD HH:MM`);
  return sp(s);
}

const consultas = (s: string, onde: string) => (s === "nenhuma" ? [] : s.split(";").map((x) => quando(x.trim(), onde)).sort((a, b) => a - b));

function umDe<T extends string>(s: string, opcoes: readonly T[], onde: string): T {
  const achada = opcoes.find((o) => o === s);
  if (!achada) throw new Error(`${onde}: "${s}" não é um destes: ${opcoes.join(", ")}`);
  return achada;
}

/** "Na clínica: 188; no escritório: 190 ou 180" */
export function lerExigencias(s: string): Exigencia[] {
  return s
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((item) => {
      const m = /^n[ao] (clínica|escritório):\s*(.+)$/i.exec(item);
      const so = m ? (m[1].toLowerCase() === "clínica" ? "clinica" : "escritorio") : null;
      return { formas: (m ? m[2] : item).split(" ou ").map((f) => f.trim()), so };
    });
}

export function lerAntes(s: string, onde = "Histórico antes"): FalaAntes[] {
  return s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(Cliente|IA): (.+)$/.exec(l);
      if (!m) throw new Error(`${onde}: a linha "${l.slice(0, 40)}" não começa com "Cliente: " ou "IA: "`);
      return { de: m[1] === "IA" ? "ia" : "cliente", texto: m[2] };
    });
}

function lerLinha(v: (coluna: string) => string): Linha {
  const id = v("Nº");
  const em = (coluna: string) => `linha ${id}, coluna "${coluna}"`;
  const primeira = v("Cliente manda");
  const seguintes = [v("Depois manda"), v("Por último manda")].filter(Boolean);
  const lotes = (inicial: string) => [inicial, ...seguintes].map((t) => t.split("\n").map((x) => x.trim()).filter(Boolean));
  if (!/^\d+[a-z]$/.test(id) || !primeira) throw new Error(`linha "${id}": falta o número ou a primeira fala`);
  const seg = v("Horário segurado no fim");
  const evento = v("Evento durante a conversa");
  const ocupa = evento ? /outra pessoa marca (\d{4}-\d{2}-\d{2} \d{2}:\d{2})$/.exec(evento) : null;
  if (evento && !ocupa) throw new Error(`${em("Evento durante a conversa")}: evento não conhecido`);
  return {
    id,
    situacao: id.replace(/[a-z]$/, ""),
    titulo: v("Situação"),
    falas: { clinica: lotes(primeira), escritorio: lotes(v("No escritório, a 1ª fala é") || primeira) },
    certo: v("O que conta como certo"),
    deve: lerExigencias(v("Tem que dizer")),
    naoPode: v("Não pode dizer"),
    time: umDe(v("Chama o time"), ["Sim", "Não", "Tanto faz"] as const, em("Chama o time")),
    principal: v("Principal (roda 5 vezes)") === "Sim",
    agora: (quando(v("Agora no teste"), em("Agora no teste")), v("Agora no teste")),
    comPreco: umDe(v("Cadastro usado"), ["Completo", "Sem preço"] as const, em("Cadastro usado")) === "Completo",
    consultasNoInicio: consultas(v("Consultas da pessoa no início"), em("Consultas da pessoa no início")),
    consultasNoFim: consultas(v("Consultas da pessoa no fim"), em("Consultas da pessoa no fim")),
    segurado: seg === "nenhum" ? null : { em: quando(seg.replace(/^opcional: /, ""), em("Horário segurado no fim")), opcional: seg.startsWith("opcional: ") },
    presenca: umDe(v("Presença confirmada no fim"), ["Sim", "Não"] as const, em("Presença confirmada no fim")) === "Sim",
    antes: lerAntes(v("Histórico antes (rascunho das falas)"), em("Histórico antes")),
    ocupadoDepois: ocupa ? quando(ocupa[1], em("Evento durante a conversa")) : null,
  };
}

function lerEmpresa(tabela: Map<string, string[]>, i: number): DadosDaEmpresa {
  const v = (rotulo: string) => {
    const t = tabela.get(rotulo)?.[i];
    if (!t) throw new Error(`aba empresas: falta "${rotulo}"`);
    return t;
  };
  const numero = (rotulo: string, re: RegExp) => {
    const m = re.exec(v(rotulo));
    if (!m) throw new Error(`aba empresas: "${rotulo}" fora do formato esperado`);
    return m;
  };
  const [, de, ate] = numero("Horário", /^Segunda a sexta, das (\d+)h às (\d+)h\./);
  const [, nome, horas] = numero("Serviço", /^(.+), (\d+) hora/);
  const [, antes] = numero("Antecedência para a IA marcar", /^(\d+) hora/);
  const doisDigitos = (h: string) => `${h.padStart(2, "0")}:00`;
  return {
    nome: tabela.get("O que está cadastrado")![i],
    oQueE: v("O que é").replace(/\s*\(inventad[oa]\)/, ""),
    endereco: v("Endereço"),
    horario: Object.fromEntries(
      DAY_ORDER.map((d) => [d, { open: d !== "sab" && d !== "dom", from: doisDigitos(de), to: doisDigitos(ate) }]),
    ) as BusinessHours,
    servico: { nome, duracaoMin: Number(horas) * 60 },
    antecedenciaMin: Number(antes) * 60,
    fatos: FATOS.map((rotulo) => ({ rotulo, texto: v(rotulo) })),
  };
}

export async function lerPlanilha(caminho: string): Promise<Planilha> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(caminho);
  const aba = (nome: string) => {
    const a = wb.getWorksheet(nome);
    if (!a) throw new Error(`a planilha não tem a aba "${nome}"`);
    return a;
  };

  const conversas = aba("conversas");
  const colunas = new Map<string, number>();
  conversas.getRow(1).eachCell((c, i) => colunas.set(texto(c), i));
  const linhas: Linha[] = [];
  conversas.eachRow((r, i) => {
    if (i === 1) return;
    linhas.push(
      lerLinha((coluna) => {
        const n = colunas.get(coluna);
        if (!n) throw new Error(`a aba conversas não tem a coluna "${coluna}"`);
        return texto(r.getCell(n));
      }),
    );
  });

  const tabela = new Map<string, string[]>();
  aba("empresas").eachRow((r) => tabela.set(texto(r.getCell(1)), [texto(r.getCell(2)), texto(r.getCell(3))]));

  const agenda = aba("agenda");
  const ano = /(\d{2})\/(\d{2})\/(\d{4})/.exec(texto(agenda.getCell(1, 1)))?.[3];
  if (!ano) throw new Error("aba agenda: a primeira célula não traz a data com o ano");
  const ocupados: Intervalo[] = [];
  const livres: number[] = [];
  agenda.eachRow((r, i) => {
    const dia = /^\S+ (\d{2})\/(\d{2})/.exec(texto(r.getCell(1)));
    if (i === 1 || !dia) return;
    r.eachCell((c, j) => {
      if (j === 1) return;
      const hora = /^(\d+)h$/.exec(texto(agenda.getCell(1, j)))?.[1];
      if (!hora) return;
      const inicio = sp(`${ano}-${dia[2]}-${dia[1]} ${hora.padStart(2, "0")}:00`);
      if (umDe(texto(c), ["livre", "ocupado", "já passou"] as const, `aba agenda, célula ${c.address}`) === "livre") livres.push(inicio);
      else ocupados.push({ inicio, fim: inicio + HORA_MS });
    });
  });

  return { linhas, empresas: { clinica: lerEmpresa(tabela, 0), escritorio: lerEmpresa(tabela, 1) }, ocupados, livres };
}

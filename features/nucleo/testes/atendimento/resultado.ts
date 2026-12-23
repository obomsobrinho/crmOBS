// What the owner reads after a run: one sheet with the conversations, the ones that need his eyes first.
import ExcelJS from "exceljs";
import type { VereditoDoJuiz } from "../bancada/juiz/combinar";
import type { Linha } from "./planilha";
import type { Resultado } from "./rodar";

type Julgado = Resultado & { juiz?: VereditoDoJuiz[] };

/** The owner reads at least this many conversations nobody pointed at (tab `juiz` of the sheet). */
const AMOSTRA = 30;

export type Resumo = {
  passou: number;
  errou: number;
  inconclusivo: number;
  aprovadas: number;
  situacoes: { situacao: string; titulo: string; principal: boolean; passou: number; total: number; aprovada: boolean; motivos: string[] }[];
};

/** A situation is approved when every conversation of it that ran passed, on both companies. */
export function resumoDoTeste(linhas: Linha[], resultados: Resultado[]): Resumo {
  const conta = (e: Resultado["estado"]) => resultados.filter((r) => r.estado === e).length;
  const situacoes = [...new Set(linhas.map((l) => l.situacao))].flatMap((situacao) => {
    const daqui = linhas.filter((l) => l.situacao === situacao);
    const rs = resultados.filter((r) => daqui.some((l) => l.id === r.id));
    if (!rs.length) return [];
    const passou = rs.filter((r) => r.estado === "passou").length;
    return [
      {
        situacao,
        titulo: daqui[0].titulo,
        principal: daqui[0].principal,
        passou,
        total: rs.length,
        aprovada: passou === rs.length,
        motivos: [...new Set(rs.flatMap((r) => r.erros))],
      },
    ];
  });
  return { passou: conta("passou"), errou: conta("errou"), inconclusivo: conta("inconclusivo"), aprovadas: situacoes.filter((s) => s.aprovada).length, situacoes };
}

const apontados = (r: Julgado) => (r.juiz ?? []).filter((v) => !v.pass).map((v) => v.motivo);
const NOMES = { passou: "Passou", errou: "Errou", inconclusivo: "Sem resultado" } as const;

function situacaoDaLeitura(r: Julgado): string {
  if (r.estado !== "passou") return NOMES[r.estado];
  return apontados(r).length ? "Juiz apontou" : NOMES.passou;
}

/** Everything that failed or was pointed at, plus an even sample of the rest. */
export function paraLer(resultados: Julgado[]): Set<Julgado> {
  const limpas = resultados.filter((r) => r.estado === "passou" && !apontados(r).length && !r.seguradas.length);
  const passo = Math.max(1, Math.floor(limpas.length / AMOSTRA));
  const amostra = limpas.filter((_, i) => i % passo === 0).slice(0, AMOSTRA);
  return new Set([...resultados.filter((r) => !limpas.includes(r)), ...amostra]);
}

export async function gravarPlanilhaDeResultado(caminho: string, linhas: Linha[], resultados: Julgado[], resumo: Resumo): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const aba = (nome: string, colunas: [string, number][]) => {
    const s = wb.addWorksheet(nome, { views: [{ state: "frozen", ySplit: 1 }] });
    s.columns = colunas.map(([header, width]) => ({ header, width }));
    s.getRow(1).font = { bold: true };
    s.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colunas.length } };
    return s;
  };
  const porId = new Map(linhas.map((l) => [l.id, l]));
  const ler = paraLer(resultados);
  const ordem = ["Errou", "Sem resultado", "Juiz apontou", "Passou"];
  const conversas = aba("conversas", [
    ["Ler", 7], ["Nº", 7], ["Empresa", 12], ["Rodada", 9], ["Situação", 30], ["Resultado", 15], ["Por quê", 45],
    ["Conversa", 80], ["O que conta como certo", 45], ["Certo ou errado (sua leitura)", 22], ["Seu comentário", 35],
  ]);
  const posicao = new Map(linhas.map((l, i) => [l.id, i]));
  const ordenadas = resultados
    .filter((r) => porId.has(r.id))
    .sort(
      (a, b) =>
        Number(ler.has(b)) - Number(ler.has(a)) ||
        ordem.indexOf(situacaoDaLeitura(a)) - ordem.indexOf(situacaoDaLeitura(b)) ||
        posicao.get(a.id)! - posicao.get(b.id)! ||
        a.empresa.localeCompare(b.empresa) ||
        a.rodada - b.rodada,
    );
  for (const r of ordenadas) {
    const l = porId.get(r.id)!;
    const porque = [...r.erros, ...apontados(r).map((m) => `Juiz: ${m}`), ...r.seguradas.map((s) => `A checagem final segurou: "${s}"`)];
    conversas.addRow([
      ler.has(r) ? "Sim" : "",
      r.id,
      r.empresa === "clinica" ? "Clínica" : "Escritório",
      r.rodada,
      l.titulo,
      situacaoDaLeitura(r),
      porque.join("\n"),
      r.conversa.map((x) => `${x.antes ? "(antes) " : ""}${x.de === "ia" ? "IA" : "Cliente"}: ${x.texto}`).join("\n"),
      l.certo,
      "",
      "",
    ]);
  }
  const porSituacao = aba("situações", [["Nº", 7], ["Situação", 45], ["Principal", 11], ["Aprovada", 11], ["Passaram", 11], ["Total", 9], ["Erros", 90]]);
  for (const s of resumo.situacoes) porSituacao.addRow([Number(s.situacao), s.titulo, s.principal ? "Sim" : "Não", s.aprovada ? "Sim" : "Não", s.passou, s.total, s.motivos.join("\n")]);
  for (const s of [conversas, porSituacao]) s.eachRow((r) => r.eachCell((c) => (c.alignment = { wrapText: true, vertical: "top" })));
  await wb.xlsx.writeFile(caminho);
}

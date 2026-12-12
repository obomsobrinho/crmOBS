// The daily list of open help requests (D3, D23; plan T2-33a and T2-33b, W4).
import { expedienteDoDia, hhmm } from "../../../lib/agenda";
import type { BusinessHours } from "../../../lib/agent-prompt";
import { diaIsoSP, diaMes, somarDias } from "../../../lib/fuso";

export type PedidoDaLista = { id: number; abertoEm: string; resumo: string | null };

/** Today at or after the opening and before the close; a closed day or an empty list sends nothing (T11). */
export function listaDoDia(a: {
  pedidos: PedidoDaLista[];
  hours: BusinessHours | null;
  agora: number;
  jaEnviada: boolean;
}): { dia: string; pedidos: PedidoDaLista[] } | null {
  if (a.jaEnviada || !a.hours || a.pedidos.length === 0) return null;
  const dia = diaIsoSP(a.agora);
  const e = expedienteDoDia(dia, a.hours);
  if (!e || a.agora < e.inicio || a.agora >= e.fim) return null;
  return { dia, pedidos: [...a.pedidos].sort((x, y) => Date.parse(x.abertoEm) - Date.parse(y.abertoEm) || x.id - y.id) };
}

const TITULO = "Pedidos de ajuda em aberto";
const SEM_ASSUNTO = "Sem assunto";
const CORTE_DO_ASSUNTO = 160;

function quando(abertoEm: string, agora: number): string {
  const ms = Date.parse(abertoEm);
  const dia = diaIsoSP(ms);
  const hoje = diaIsoSP(agora);
  const nome = dia === hoje ? "hoje" : dia === somarDias(hoje, -1) ? "ontem" : diaMes(dia);
  return `${nome} às ${hhmm(ms)}`;
}

function assunto(resumo: string | null): string {
  const t = (resumo ?? "").replace(/\s+/g, " ").trim().replace(/\.+$/, "");
  if (!t) return SEM_ASSUNTO;
  return t.length > CORTE_DO_ASSUNTO ? `${t.slice(0, CORTE_DO_ASSUNTO).trimEnd()}…` : t;
}

export function textoDaListaDoDia(pedidos: PedidoDaLista[], agora: number, dominio: string | null): string {
  const linhas = [`${TITULO} (${pedidos.length}):`];
  pedidos.forEach((p, i) => {
    linhas.push(`${i + 1}. ${assunto(p.resumo)}, desde ${quando(p.abertoEm, agora)}.`);
    if (dominio) linhas.push(`https://${dominio}/pedidos?abrir=${p.id}`);
  });
  return linhas.join("\n");
}

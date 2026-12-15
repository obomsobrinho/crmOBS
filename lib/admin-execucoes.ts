// EXECUCOES DO NUCLEO NA CENTRAL DO DONO (docs/plano-core-agente-v6.md, 15.3; fase 1).
//
// Módulo PURO: o servidor (`execucoesDoCliente`, lib/admin.ts), a tela e o preview
// `/design/clientes/detalhe` montam a lista pelas mesmas funções. Fase 1 mostra o que
// existe: `nucleo_execucoes`, `nucleo_passos` e `nucleo_saida`, 10 por vez, da mais nova
// para a mais antiga (`nucleo_admin_execucoes`, keyset por inicio e id).
//
// Todo texto livre (motivo, erro, respostas, envios, cópia lida) passa por `mascarar`
// (cartões e senhas) aqui, antes de sair do servidor.
//
// O filtro por conversa usa o id de uma execução dela, e não o telefone: assim o número
// de ninguém vai para a URL nem para o log da rota.

import { mascarar } from "../features/nucleo/regras/mascarar";
import { tokensCurto } from "./custo-ia";
import { numeroBR, plural } from "./format";
import type { Json, Tables } from "./database.types";

export const PAGINA_EXECUCOES = 10;

/** Uma linha de `nucleo_admin_execucoes`. Pelas tabelas: o gerador marca toda coluna de RPC como não nula. */
export type LinhaDaExecucao = Pick<
  Tables<"nucleo_execucoes">,
  | "id"
  | "phone"
  | "inicio"
  | "fim"
  | "modo"
  | "motor_versao"
  | "resultado"
  | "motivo"
  | "tokens_entrada"
  | "tokens_saida"
  | "tokens_cache"
  | "custo_usd"
  | "copia_lida"
> & { passos: Json; envios: Json; atual?: Json };

export interface PassoDaExecucao {
  ordem: number;
  tipo: string;
  /** O resumo do passo já em frases. */
  linhas: string[];
  ms: number | null;
  erro: string | null;
}

export interface EnvioDaExecucao {
  id: number;
  parte: number;
  tipo: string;
  /** `cliente` ou `aviso` (ao time da empresa). */
  destino: string;
  conteudo: string;
  estado: string;
  /** Quantas vezes o WhatsApp recusou (só a recusa conta tentativa). */
  recusas: number;
  /** O instante mais recente que o envio tem: entrega, falha, envio ou criação. */
  em: string | null;
  erro: string | null;
}

export interface Execucao {
  id: string;
  phone: string;
  inicio: string;
  fim: string | null;
  modo: string;
  motor: string;
  /** null = ainda não encerrada. */
  resultado: string | null;
  motivo: string | null;
  tokens: { entrada: number; cache: number; saida: number } | null;
  custoUsd: number | null;
  /** A cópia do que o modelo leu: só em execução que falhou ou foi barrada (F14). */
  copia: string | null;
  passos: PassoDaExecucao[];
  envios: EnvioDaExecucao[];
  /** `observa`: what today's engine answered to the same message. */
  atual: string[];
}

type Tom = "bom" | "aviso" | "perigo" | "neutro";

const RESULTADOS: Record<string, { rotulo: string; tom: Tom }> = {
  enviou: { rotulo: "Enviou", tom: "bom" },
  quieta: { rotulo: "Ficou quieta", tom: "neutro" },
  descartada: { rotulo: "Descartada", tom: "neutro" },
  pediu_pessoa: { rotulo: "Pediu uma pessoa", tom: "aviso" },
  falhou: { rotulo: "Falhou", tom: "perigo" },
};

const ESTADOS_DO_ENVIO: Record<string, { rotulo: string; tom: Tom }> = {
  pendente: { rotulo: "Na fila", tom: "neutro" },
  enviando: { rotulo: "Enviando", tom: "neutro" },
  aceita: { rotulo: "Aceita", tom: "bom" },
  recusada: { rotulo: "Recusada", tom: "perigo" },
  desconhecida: { rotulo: "Sem confirmação", tom: "aviso" },
  descartada: { rotulo: "Descartada", tom: "neutro" },
};

const MODOS: Record<string, string> = { observa: "Observa", real: "Real", teste: "Teste" };

const PASSOS: Record<string, string> = {
  contexto: "Contexto",
  modelo: "Modelo",
  ferramenta: "Ferramenta",
  conferencia: "Conferência",
  saida: "Saída",
};

const MOTIVOS: Record<string, string> = {
  pessoa_atendendo: "uma pessoa está atendendo",
  observa: "modo observa, nada é enviado",
};

export function resultadoDaExecucao(resultado: string | null): { rotulo: string; tom: Tom } {
  if (resultado === null) return { rotulo: "Em andamento", tom: "neutro" };
  return RESULTADOS[resultado] ?? { rotulo: resultado, tom: "neutro" };
}

export function estadoDoEnvio(estado: string): { rotulo: string; tom: Tom } {
  return ESTADOS_DO_ENVIO[estado] ?? { rotulo: estado, tom: "neutro" };
}

export const rotuloDoModo = (modo: string) => MODOS[modo] ?? modo;
export const rotuloDoPasso = (tipo: string) => PASSOS[tipo] ?? tipo;
export const textoDoMotivoDaExecucao = (motivo: string) => MOTIVOS[motivo] ?? motivo;

/** "320 ms" ou "4,2 s". */
export function duracaoCurta(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${numeroBR(Math.round(ms / 100) / 10)} s`;
}

export function textoDosTokens(t: Execucao["tokens"]): string {
  if (!t) return "sem tokens medidos";
  return `${tokensCurto(t.entrada)} de entrada (${tokensCurto(t.cache)} em cache), ${tokensCurto(t.saida)} de saída`;
}

type Objeto = { [chave: string]: Json | undefined };

const ehObjeto = (v: Json | undefined): v is Objeto => typeof v === "object" && v !== null && !Array.isArray(v);
const objetos = (v: Json | undefined): Objeto[] => (Array.isArray(v) ? v.filter(ehObjeto) : []);
const texto = (v: Json | undefined): string | null => (typeof v === "string" && v !== "" ? v : null);
const numero = (v: Json | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const mascarado = (v: Json | undefined): string | null => {
  const t = texto(v);
  return t === null ? null : mascarar(t);
};

/** O `resumo` de um passo em frases. O que não se reconhece sai como veio (mascarado), nunca some. */
export function linhasDoPasso(tipo: string, resumo: Json | undefined): string[] {
  if (!ehObjeto(resumo)) return [];
  const linhas: string[] = [];
  const tamanho = (v: Json | undefined) => (Array.isArray(v) ? v.length : 0);
  if (tipo === "contexto") {
    const n = tamanho(resumo.mensagens);
    if (n > 0) linhas.push(`Leu ${n} ${plural(n, "mensagem", "mensagens")} do contato`);
    else {
      const e = tamanho(resumo.eventos);
      if (e > 0) linhas.push(`Leu ${e} ${plural(e, "evento", "eventos")}`);
    }
    const ate = numero(resumo.historicoAte);
    if (ate !== null) linhas.push(`Histórico lido até a mensagem ${ate}`);
    // Phase 3: the second contexto step lists what the turn read from memory.
    const resumoId = numero(resumo.resumoId);
    if (resumoId !== null) linhas.push(`Resumo lido: ${resumoId}`);
    const memoriaIds = Array.isArray(resumo.memoriaIds) ? resumo.memoriaIds : [];
    if (memoriaIds.length > 0) linhas.push(`Memórias lidas: ${memoriaIds.join(", ")}`);
    const pendenciaIds = Array.isArray(resumo.pendenciaIds) ? resumo.pendenciaIds : [];
    if (pendenciaIds.length > 0) linhas.push(`Pendências lidas: ${pendenciaIds.join(", ")}`);
  } else if (tipo === "modelo") {
    const acao = texto(resumo.action);
    if (acao) linhas.push(`Decisão: ${acao === "none" ? "só responder" : acao}`);
    const modelo = texto(resumo.modelo);
    if (modelo) linhas.push(`Modelo: ${modelo}`);
    const respostas = Array.isArray(resumo.respostas) ? resumo.respostas : [];
    for (const r of respostas) {
      const t = mascarado(r);
      if (t) linhas.push(`Resposta: ${t}`);
    }
    if (respostas.length === 0) linhas.push("Sem resposta ao contato");
  } else if (tipo === "conferencia" && resumo.recusada === true) {
    linhas.push("A conferência barrou a resposta do modelo");
  } else if (tipo === "saida") {
    if (resumo.fixa === true) linhas.push("Resposta fixa, sem o modelo");
    const enviaria = numero(resumo.enviaria);
    if (enviaria !== null) linhas.push(`Enviaria ${enviaria} ${plural(enviaria, "mensagem", "mensagens")}`);
    const faria = Array.isArray(resumo.faria) ? resumo.faria.flatMap((f) => mascarado(f) ?? []) : [];
    if (faria.length > 0) linhas.push(`Gravaria: ${faria.join(", ")}`);
  }
  if (linhas.length === 0 && Object.keys(resumo).length > 0) linhas.push(mascarar(JSON.stringify(resumo)));
  return linhas;
}

function copiaLida(copia: Json | null): string | null {
  if (copia === null) return null;
  const mensagem = ehObjeto(copia) ? texto(copia.mensagem) : null;
  return mascarar(mensagem ?? JSON.stringify(copia));
}

function passoDaLinha(p: Objeto): PassoDaExecucao {
  const tipo = texto(p.tipo) ?? "";
  return {
    ordem: numero(p.ordem) ?? 0,
    tipo,
    linhas: linhasDoPasso(tipo, p.resumo),
    ms: numero(p.ms),
    erro: mascarado(p.erro),
  };
}

function envioDaLinha(s: Objeto): EnvioDaExecucao {
  return {
    id: numero(s.id) ?? 0,
    parte: numero(s.parte) ?? 0,
    tipo: texto(s.tipo) ?? "texto",
    destino: texto(s.destino) ?? "cliente",
    conteudo: mascarado(s.conteudo) ?? "",
    estado: texto(s.estado) ?? "",
    recusas: numero(s.tentativas) ?? 0,
    em: texto(s.entregue_em) ?? texto(s.falhou_em) ?? texto(s.enviando_em) ?? texto(s.criado_em),
    erro: mascarado(s.erro),
  };
}

export function execucoesDasLinhas(linhas: LinhaDaExecucao[]): Execucao[] {
  return linhas.map((l) => ({
    id: l.id,
    phone: l.phone,
    inicio: l.inicio,
    fim: l.fim,
    modo: l.modo,
    motor: l.motor_versao,
    resultado: l.resultado,
    motivo: l.motivo === null ? null : mascarar(l.motivo),
    tokens:
      l.tokens_entrada === null && l.tokens_saida === null
        ? null
        : { entrada: l.tokens_entrada ?? 0, cache: l.tokens_cache ?? 0, saida: l.tokens_saida ?? 0 },
    custoUsd: l.custo_usd,
    copia: copiaLida(l.copia_lida),
    passos: objetos(l.passos).map(passoDaLinha),
    envios: objetos(l.envios).map(envioDaLinha),
    atual: Array.isArray(l.atual) ? l.atual.flatMap((t) => mascarado(t) ?? []) : [],
  }));
}

/**
 * A consulta da rota: `conversa` (id de uma execução da conversa) e o cursor `em`, `id`. O `em`
 * vai COMO VEIO do banco: cortar os microssegundos pularia execuções na virada da página.
 */
export function consultaDasExecucoesDaCentral(
  conversa: string | null,
  depois: Pick<Execucao, "inicio" | "id"> | null
): string {
  const q = new URLSearchParams();
  if (conversa) q.set("conversa", conversa);
  if (depois) {
    q.set("em", depois.inicio);
    q.set("id", depois.id);
  }
  return q.toString();
}

export interface Consolidacao {
  id: number;
  phone: string;
  estado: string;
  tokens: { entrada: number; cache: number; saida: number } | null;
  custoUsd: number | null;
  ms: number | null;
  erro: string | null;
  modo: string;
  tentativas: number;
  criadoEm: string;
}

const ESTADOS_CONSOLIDACAO: Record<string, { rotulo: string; tom: Tom }> = {
  feita: { rotulo: "Consolidada", tom: "bom" },
  pulou: { rotulo: "Pulou (sem novidade)", tom: "neutro" },
  falhou: { rotulo: "Falhou", tom: "perigo" },
  desistiu: { rotulo: "Desistiu", tom: "perigo" },
  teto: { rotulo: "No teto de memórias", tom: "aviso" },
};

export function estadoDaConsolidacao(estado: string): { rotulo: string; tom: Tom } {
  return ESTADOS_CONSOLIDACAO[estado] ?? { rotulo: estado, tom: "neutro" };
}

type LinhaConsolidacao = {
  id: number;
  phone: string;
  estado: string;
  tokens_entrada: number | null;
  tokens_cache: number | null;
  tokens_saida: number | null;
  custo_usd: number | null;
  ms: number | null;
  erro: string | null;
  modo: string;
  tentativas: number;
  criado_em: string;
};

export function consolidacoesDasLinhas(linhas: LinhaConsolidacao[]): Consolidacao[] {
  return linhas.map((l) => ({
    id: l.id,
    phone: l.phone,
    estado: l.estado,
    tokens:
      l.tokens_entrada === null && l.tokens_saida === null
        ? null
        : { entrada: l.tokens_entrada ?? 0, cache: l.tokens_cache ?? 0, saida: l.tokens_saida ?? 0 },
    custoUsd: l.custo_usd,
    ms: l.ms,
    erro: l.erro === null ? null : mascarar(l.erro),
    modo: l.modo,
    tentativas: l.tentativas,
    criadoEm: l.criado_em,
  }));
}

/** Uma página das consolidações em memória (preview), pela ordem do banco. */
export function paginaDeConsolidacoes(
  todas: Consolidacao[],
  phone: string | null,
  depois: Consolidacao | null,
): Consolidacao[] {
  const recorte = todas
    .filter((c) => phone === null || c.phone === phone)
    .sort((x, y) => Date.parse(y.criadoEm) - Date.parse(x.criadoEm) || y.id - x.id);
  const i = depois ? recorte.findIndex((c) => c.id === depois.id) + 1 : 0;
  return recorte.slice(i, i + PAGINA_EXECUCOES);
}

/** A ordem do banco em memória (preview): da mais nova para a mais antiga; empate pelo id. */
export function ordenarExecucoes<T extends Pick<Execucao, "inicio" | "id">>(e: T[]): T[] {
  return [...e].sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio) || (a.id < b.id ? 1 : -1));
}

/** Uma página da lista em memória, como `nucleo_admin_execucoes` faz no banco. */
export function paginaDeExecucoes(todas: Execucao[], conversa: string | null, depois: Execucao | null): Execucao[] {
  const phone = conversa ? todas.find((x) => x.id === conversa)?.phone : null;
  if (phone === undefined) return [];
  const recorte = ordenarExecucoes(todas).filter((x) => phone === null || x.phone === phone);
  const i = depois ? recorte.findIndex((x) => x.id === depois.id) + 1 : 0;
  return recorte.slice(i, i + PAGINA_EXECUCOES);
}

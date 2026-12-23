// What the worker and the sender need from outside, injected so the tests use fakes.
import type { ConteudoDaParte } from "@/lib/evolution";
import type { MensagemDaInstancia, ResultadoDaParte } from "@/lib/evolution-respostas";
import type { Escopo, Evento, Midia, Rpc } from "./dados";
import type { Colhido } from "./modelo-do-nucleo";

export type PedidoAoCerebro = Escopo & {
  modo: "observa" | "real";
  mensagem: string;
  /** C06: the customer messages as written (no marks), each with the time it was written; null = unknown. */
  mensagens?: { texto: string; em: number | null }[];
  /** The team's order: today's orientation turn. */
  retomada: string | null;
  /** `observa`: read the history only up to this `chat_messages` row. */
  historicoAte: number | null;
  /** The round being closed: it keys every write of the tools. */
  rodadaId: string;
  versao: number;
  /** The round carries a message of the customer. */
  temMensagem: boolean;
  ordem: { handoffId: number; segurado: number | null } | null;
  nome: string | null;
  avisos: string | null;
};

export type RespostaDoCerebro = {
  mensagens: string[];
  action: "none" | "pausar" | "agendar";
  resumo: string;
  preferenciaHorario: string;
  midia: Midia | null;
  /** Why the turn was silent (empty messages). */
  motivoDoSilencio: string | null;
  recusadaPelaChecagem: boolean;
  agenteId: string | null;
  modelo: string | null;
  tokens: { entrada: number | null; saida: number | null; cache: number | null };
  /** `observa`: what the turn would have written. */
  faria: string[];
  /** D10: the person asked not to be approached again. */
  parouDePuxar?: boolean;
  /** The tool loop of this turn; absent when the model was not called. */
  ferramentas?: Colhido;
  /** Phase 3: summary, memory and pending ids this turn read (panel proof, C08). */
  memoriaLida?: Colhido["memoriaLida"];
};

export type LeituraDaMidia = { estado: "lida"; texto: string } | { estado: "ilegivel" } | { estado: "nao_obtida" };

export type FiltroDaBusca = {
  id?: string;
  remoteJid?: string;
  fromMe?: boolean;
  desdeMs?: number;
  ateMs?: number;
  pagina?: number;
};

export type Portas = {
  rpc: Rpc;
  cerebro: (p: PedidoAoCerebro) => Promise<RespostaDoCerebro>;
  lerMidia: (e: Escopo & { instancia: string | null; evento: Evento }) => Promise<LeituraDaMidia>;
  /** A notice by today's path. true = delivered. */
  avisar: (e: Escopo, texto: string) => Promise<boolean>;
  /** An alert to the product owner. true = at least one destination received it. */
  avisarDono: (texto: string) => Promise<boolean>;
  fecharPedido: (e: Escopo, handoffId: number, instrucao: string, userId: string | null) => Promise<void>;
  enviar: (instancia: string, destino: string, conteudo: ConteudoDaParte, digitandoMs: number) => Promise<ResultadoDaParte>;
  buscar: (instancia: string, filtro: FiltroDaBusca) => Promise<{ paginas: number; mensagens: MensagemDaInstancia[] }>;
  agora: () => number;
  dormir: (ms: number) => Promise<void>;
  /** `nucleo-1-<commit>` (F12). */
  motor: string;
  /** Public address of the app, for the "Abrir no CRM" links; null off Vercel. */
  dominio: string | null;
  /** Phase 3 (T3-11): one consolidation of this conversation (summary, pending, memory). */
  consolidar: (e: Escopo & { modo: "observa" | "real" }) => Promise<{ estado: string }>;
};

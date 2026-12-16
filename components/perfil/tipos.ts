import type { AccessState, PlanKey } from "@/lib/billing";
import type { EstadoDaIa } from "@/lib/custo-ia";
import type { FraseValor } from "@/lib/valor";

/** O que a página `/perfil` lê no servidor e entrega às abas (tudo serializável). */
export interface DadosDoPerfil {
  pessoa: {
    /** Nome curto derivado do e-mail (o cadastro não guarda nome de pessoa). */
    nome: string;
    email: string;
    papel: string | null;
    /** Quando a pessoa entrou no sistema (`auth.users.created_at`). */
    cadastradaEm: string | null;
    /** Só do dono: o número que recebe os avisos (`clients.notify_group_jid`), se for número. */
    whatsappDosAvisos: string | null;
  };
  empresa: {
    id: string;
    nome: string;
    /** Phase 3, D1: guarda_dado_de_saude (default false). */
    guardaSaude: boolean;
    criadaEm: string | null;
    /** Instância do WhatsApp (`clients.evolution_instance`): conectado ou não. */
    temWhatsapp: boolean;
    /** Destino dos avisos (`clients.notify_group_jid`), já em texto de tela. */
    avisos: string | null;
    /** Pessoas com acesso, dono incluído. */
    membros: number;
    /** E-mail do dono, para o atendente saber quem cuida do plano. */
    donoEmail: string | null;
    /** O atendimento automático (`estadoDaIa`, lib/custo-ia.ts); null = o uso do mês não foi lido. */
    ia: EstadoDaIa | null;
  };
  conta: {
    access: AccessState;
    plano: PlanKey | null;
    trialEndsAt: string | null;
    graceUntil: string | null;
  };
  /** % do teto de IA do mês (null = não deu para ler). */
  iaPercentual: number | null;
  /** O acumulado de valor desde o início, para o passo de cancelar. */
  frasesAcumuladas: FraseValor[];
  /** `?plano=` do link do site: pré-seleciona o plano. */
  planoSugerido: PlanKey | null;
}

import type { AccessState, PlanKey } from "@/lib/billing";
import type { FraseValor } from "@/lib/valor";

/** O que a página `/perfil` lê no servidor e entrega às abas (tudo serializável). */
export interface DadosDoPerfil {
  pessoa: {
    /** Nome curto derivado do e-mail (o cadastro não guarda nome de pessoa). */
    nome: string;
    email: string;
    papel: string | null;
  };
  empresa: {
    nome: string;
    criadaEm: string | null;
    /** Instância do WhatsApp (`clients.evolution_instance`): conectado ou não. */
    temWhatsapp: boolean;
    /** Destino dos avisos (`clients.notify_group_jid`), já em texto de tela. */
    avisos: string | null;
    /** Pessoas com acesso, dono incluído. */
    membros: number;
    /** E-mail do dono, para o atendente saber quem cuida do plano. */
    donoEmail: string | null;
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

import { accessState, type AccessState, type BillingRow, type PlanKey } from "@/lib/billing";
import type { LinhaDoHistorico, ResumoDaCobranca } from "@/lib/billing-respostas";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { frasesDeValor, type FraseValor } from "@/lib/valor";
import type { DadosDoPerfil } from "@/components/perfil/tipos";

// Dados FICTÍCIOS das prévias de cobrança (`/design/perfil`, `/design/regularizar`):
// Ótica Vision e Ana Dona, como as outras telas de `/design`. Relógio fixo para os dias
// de teste não mudarem a cada abertura. Nada aqui chama rota nem gateway.

export const AGORA_FICTICIO = new Date("2026-12-02T15:00:00.000Z");

export const ESTADOS = [
  "ativo",
  "teste",
  "teste-assinado",
  "carencia",
  "atraso",
  "encerrado",
  "cancelado-periodo",
  "cancelado",
  "bloqueado",
  "vitalicio",
] as const;
export type EstadoFicticio = (typeof ESTADOS)[number];

export function estadoDaUrl(v: string | string[] | undefined): EstadoFicticio {
  const s = Array.isArray(v) ? v[0] : v;
  return (ESTADOS as readonly string[]).includes(s ?? "") ? (s as EstadoFicticio) : "ativo";
}

const BASE: BillingRow = {
  subscription_status: "active",
  trial_ends_at: null,
  grace_until: null,
  vitalicio_desde: null,
  bloqueado_em: null,
  desativada_em: null,
};

const LINHAS: Record<EstadoFicticio, Partial<BillingRow>> = {
  ativo: {},
  teste: { subscription_status: "trialing", trial_ends_at: "2026-12-07T15:00:00.000Z" },
  "teste-assinado": { subscription_status: "trialing", trial_ends_at: "2026-12-07T15:00:00.000Z" },
  carencia: { subscription_status: "past_due", grace_until: "2026-12-05T03:00:00.000Z" },
  atraso: { subscription_status: "past_due", grace_until: "2026-11-30T03:00:00.000Z" },
  encerrado: { subscription_status: "trialing", trial_ends_at: "2026-11-28T15:00:00.000Z" },
  "cancelado-periodo": { subscription_status: "canceled", grace_until: "2026-12-25T03:00:00.000Z" },
  cancelado: { subscription_status: "canceled" },
  bloqueado: { bloqueado_em: "2026-12-01T12:00:00.000Z" },
  vitalicio: { vitalicio_desde: "2026-10-01T12:00:00.000Z" },
};

export function acessoFicticio(e: EstadoFicticio): { access: AccessState; row: BillingRow } {
  const row = { ...BASE, ...LINHAS[e] };
  return { access: accessState(row, AGORA_FICTICIO), row };
}

const SEM_PLANO: EstadoFicticio[] = ["teste", "encerrado", "cancelado", "vitalicio"];

export function planoFicticio(e: EstadoFicticio): PlanKey | null {
  return SEM_PLANO.includes(e) ? null : "profissional";
}

const PAGADOR = { nome: "Ótica Vision Ltda", email: "financeiro@oticavision.com", documento: "**.345.678/0001-**" };

export function resumoFicticio(e: EstadoFicticio): ResumoDaCobranca {
  const assinatura = { valor: 347, proximoVencimento: "2026-12-25", forma: "PIX" as const };
  switch (e) {
    case "ativo":
      return {
        assinatura,
        pagador: PAGADOR,
        fatura: null,
        acessoAoCancelar: { ate: "2026-12-25T03:00:00.000Z", motivo: "periodo_pago" },
      };
    case "teste-assinado":
      return {
        assinatura: { ...assinatura, proximoVencimento: "2026-12-07" },
        pagador: PAGADOR,
        fatura: { valor: 347, vencimento: "2026-12-07", vencida: false },
        acessoAoCancelar: { ate: "2026-12-07T15:00:00.000Z", motivo: "teste" },
      };
    case "carencia":
    case "atraso":
      return {
        assinatura: { ...assinatura, proximoVencimento: "2026-11-25" },
        pagador: PAGADOR,
        fatura: { valor: 347, vencimento: "2026-11-25", vencida: true },
        acessoAoCancelar: null,
      };
    case "cancelado-periodo":
    case "cancelado":
      return { assinatura: null, pagador: PAGADOR, fatura: null, acessoAoCancelar: null };
    default:
      return { assinatura: null, pagador: null, fatura: null, acessoAoCancelar: null };
  }
}

const HISTORICO: LinhaDoHistorico[] = [
  { id: "p3", vencimento: "2026-11-25", valor: 347, descricao: "Plano Profissional", forma: "PIX", finalDoCartao: null, situacao: "paga", recibo: "#recibo", pagar: null },
  { id: "p2", vencimento: "2026-10-25", valor: 347, descricao: "Plano Profissional", forma: "PIX", finalDoCartao: null, situacao: "paga", recibo: "#recibo", pagar: null },
  { id: "p1", vencimento: "2026-09-25", valor: 197, descricao: "Plano Essencial", forma: "CREDIT_CARD", finalDoCartao: "4242", situacao: "paga", recibo: "#recibo", pagar: null },
];

function historicoFicticio(e: EstadoFicticio): LinhaDoHistorico[] {
  if (["teste", "encerrado", "vitalicio", "bloqueado"].includes(e)) return [];
  if (e === "carencia" || e === "atraso") {
    return [
      { ...HISTORICO[0], id: "p4", situacao: "vencida", recibo: null, pagar: "#pagar" },
      ...HISTORICO.slice(1),
    ];
  }
  if (e === "teste-assinado") {
    return [{ ...HISTORICO[0], id: "p5", vencimento: "2026-12-07", situacao: "em_aberto", recibo: null, pagar: "#pagar" }];
  }
  return HISTORICO;
}

const espera = <T,>(v: T, ms = 500) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export function fonteFicticia(e: EstadoFicticio): FonteDaCobranca {
  return {
    resumo: () => espera(resumoFicticio(e), 250),
    pagamentos: (pagina) => espera({ itens: pagina === 0 ? historicoFicticio(e) : [], temMais: false }, 300),
    assinar: () => espera({ invoiceUrl: null, pagarAgora: false, vencimento: e === "teste" ? "2026-12-07" : "2026-12-02" }),
    trocarPlano: () => espera(undefined),
    salvarDados: () => espera(undefined),
    cancelar: () => espera(undefined),
    fatura: () => espera("/design/perfil?pago=1"),
  };
}

export const FRASES_FICTICIAS: FraseValor[] = frasesDeValor(
  {
    recebidas: 4210,
    atendidasForaDoHorario: 1876,
    atendidasEmFimDeSemanaOuFeriado: 402,
    conversasSemHumano: 311,
    leadsQualificados: 164,
    pedidosDeAgendamento: 58,
    respostasEmMenosDeUmMinuto: 1104,
    primeiraRespostaMs: 38000,
    pico: { diaSemana: 0, hora: 19, mensagens: 210 },
    temHorario: true,
  },
  "desde o início",
);

export function dadosFicticios(e: EstadoFicticio, papel: "dono" | "atendente"): DadosDoPerfil {
  const { access, row } = acessoFicticio(e);
  return {
    pessoa: papel === "dono"
      ? { nome: "Ana Dona", email: "ana.dona@oticavision.com", papel: "dono", cadastradaEm: "2026-09-18T13:00:00.000Z", whatsappDosAvisos: "+55 11 98765-4321" }
      : { nome: "Bruno Atendente", email: "bruno@oticavision.com", papel: "atendente", cadastradaEm: "2026-10-02T14:30:00.000Z", whatsappDosAvisos: null },
    empresa: {
      id: "empresa-ficticia",
      nome: "Ótica Vision",
      guardaSaude: false,
      criadaEm: "2026-09-18T13:00:00.000Z",
      temWhatsapp: true,
      avisos: "+55 11 98765-4321",
      membros: 3,
      donoEmail: "ana.dona@oticavision.com",
      ia: e === "carencia" ? "aviso" : "ativa",
    },
    conta: { access, plano: planoFicticio(e), trialEndsAt: row.trial_ends_at, graceUntil: row.grace_until },
    iaPercentual: e === "teste" ? 18 : 41,
    frasesAcumuladas: FRASES_FICTICIAS,
    planoSugerido: null,
  };
}

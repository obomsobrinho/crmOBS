// The tools of the loop (spec 10.1; plan T2-04, T2-11). Arguments never name the company, the contact
// or the conversation: the server injects them, and an extra field is refused.
import { z } from "zod";
import { PERIODOS_DA_AGENDA } from "../../../lib/agenda";
import { inicioDoDiaSP } from "../../../lib/fuso";
import { TEMPO_DA_BUSCA_MS, TEMPO_DA_FERRAMENTA_MS } from "./constantes";

const periodos = PERIODOS_DA_AGENDA.map((p) => p.chave) as [string, ...string[]];
const inteiro = z.number().int();
/** The appointment code the prompt lists in AGENDAMENTOS DESTA PESSOA, e.g. "A1" (lib/agenda-servidor.ts). */
const codigo = z.string();
const horario = z.strictObject({ servico: z.string(), inicio: z.string() });

export type Efeito = "le" | "escreve";
type Ferramenta = { descricao: string; argumentos: z.ZodType; efeito: Efeito; precisaConfirmacao: boolean };

const def = (descricao: string, argumentos: z.ZodType, efeito: Efeito, precisaConfirmacao = false): Ferramenta => ({
  descricao,
  argumentos,
  efeito,
  precisaConfirmacao,
});

// Business row 5 (plan section 11): the search may cite what the customer said,
// with the date; an old price, discount or promise is never a source (TD14).
export const FERRAMENTAS = {
  buscar_conversa_antiga: def(
    "Busca em mensagens antigas DESTE contato, anteriores às recentes. Use só quando o contato se refere a algo que não está nas mensagens recentes nem no resumo. Se nada for encontrado, pergunte ao cliente, nunca invente.",
    z.strictObject({ texto: z.string() }),
    "le",
  ),
  buscar_conhecimento: def(
    "Busca na base de conhecimento da empresa. Use antes de dizer preço, regra ou detalhe que não está no seu texto.",
    z.strictObject({ pergunta: z.string() }),
    "le",
  ),
  ver_horarios: def(
    "Consulta os horários livres de um serviço. As opções devolvidas são as únicas que podem ser oferecidas. Preencha `hora` quando a pessoa disse um horário, para as opções ficarem perto dele.",
    z.strictObject({
      servico: z.string(),
      dia: z.string().nullable(),
      periodo: z.enum(periodos).nullable(),
      hora: z.string().nullable(),
    }),
    "le",
  ),
  marcar: def(
    "Marca um horário. Com opção já oferecida numa mensagem anterior e aceita agora pelo contato, preencha `opcao`. Se o contato pediu um dia e hora exatos, preencha `servico` e `inicio` (ISO com fuso).",
    z.strictObject({ opcao: inteiro.nullable(), servico: z.string().nullable(), inicio: z.string().nullable() }),
    "escreve",
    true,
  ),
  remarcar: def(
    "Troca um horário marcado (`agendamento` = código da lista, por exemplo A1). Com opção já oferecida e aceita pelo contato, preencha `opcao`. Se o contato disse o dia e a hora novos, preencha `inicio` (ISO com fuso).",
    z.strictObject({ agendamento: codigo, opcao: inteiro.nullable(), inicio: z.string().nullable() }),
    "escreve",
    true,
  ),
  cancelar: def(
    "Cancela um horário marcado (`agendamento` = código da lista, por exemplo A1), só depois de o contato confirmar qual (dia da semana, data e hora).",
    z.strictObject({ agendamento: codigo }),
    "escreve",
    true,
  ),
  confirmar_presenca: def(
    "Registra que o contato confirmou presença num horário marcado (`agendamento` = código da lista, por exemplo A1).",
    z.strictObject({ agendamento: codigo }),
    "escreve",
    true,
  ),
  chamar_pessoa: def(
    "Pede ajuda de uma pessoa do time, quando só ela pode resolver ou responder; nunca para o que já está respondido nas informações da empresa. `cliente_pediu` é true só quando o contato pediu uma pessoa com palavras. Preencha `horario` {servico, inicio ISO com fuso} somente quando a pessoa pediu um horário específico dentro da antecedência mínima que você não pode marcar: ele fica reservado até o time responder. Nos outros casos, `horario` é null.",
    z.strictObject({ resumo: z.string(), cliente_pediu: z.boolean(), horario: horario.nullable() }),
    "escreve",
  ),
  enviar_midia: def("Anexa à resposta uma mídia cadastrada pela empresa. É o mesmo que preencher o campo midia: use um dos dois.", z.strictObject({ chave: z.string() }), "le"),
  responder_horario_segurado: def(
    "Só numa orientação do time sobre um horário segurado: `pode` marca o horário, `nao_pode` libera.",
    z.strictObject({ decisao: z.enum(["pode", "nao_pode"]) }),
    "escreve",
  ),
} satisfies Record<string, Ferramenta>;

export type NomeDaFerramenta = keyof typeof FERRAMENTAS;
export const ehFerramenta = (nome: string): nome is NomeDaFerramenta => Object.hasOwn(FERRAMENTAS, nome);
export const tempoDaFerramenta = (nome: NomeDaFerramenta) =>
  nome === "buscar_conhecimento" || nome === "buscar_conversa_antiga" ? TEMPO_DA_BUSCA_MS : TEMPO_DA_FERRAMENTA_MS;

/** The `tools` of the chat completions request, only for the names offered in this round. */
export function ferramentasDaChamada(nomes: NomeDaFerramenta[]) {
  return nomes.map((name) => {
    const esquema: Record<string, unknown> = { ...z.toJSONSchema(FERRAMENTAS[name].argumentos) };
    delete esquema.$schema;
    return { type: "function" as const, function: { name, description: FERRAMENTAS[name].descricao, strict: true, parameters: esquema } };
  });
}

/** T4: a refusal is data for the model, never an exception. */
export type ErroDeFerramenta = { erro: string; detalhe: string };
export type Argumentos = Record<string, unknown>;

export function lerArgumentos(nome: string, cru: string): { ok: true; nome: NomeDaFerramenta; args: Argumentos } | ({ ok: false } & ErroDeFerramenta) {
  if (!ehFerramenta(nome)) return { ok: false, erro: "ferramenta_desconhecida", detalhe: nome.slice(0, 40) };
  let json: unknown;
  try {
    json = JSON.parse(cru || "{}");
  } catch {
    return { ok: false, erro: "argumentos_invalidos", detalhe: "não é JSON" };
  }
  const r = FERRAMENTAS[nome].argumentos.safeParse(json);
  if (!r.success) {
    const detalhe = r.error.issues.map((i) => `${i.path.join(".") || "argumentos"}: ${i.message}`).join("; ").slice(0, 200);
    return { ok: false, erro: "argumentos_invalidos", detalhe };
  }
  const args = r.data as Argumentos;
  if (nome === "marcar" && args.opcao === null && !(args.servico && args.inicio)) {
    return { ok: false, erro: "argumentos_invalidos", detalhe: "informe opcao, ou servico e inicio" };
  }
  if (nome === "remarcar" && args.opcao === null && !args.inicio) {
    return { ok: false, erro: "argumentos_invalidos", detalhe: "informe opcao, ou inicio" };
  }
  return { ok: true, nome, args };
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function canonico(v: unknown): unknown {
  if (typeof v === "string") {
    const ms = DATA_ISO.test(v) ? Date.parse(v) : NaN;
    return Number.isNaN(ms) ? v.trim() : new Date(ms).toISOString();
  }
  if (Array.isArray(v)) return v.map(canonico);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Argumentos)
        .filter(([, x]) => x !== null && x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, x]) => [k, canonico(x)]),
    );
  }
  return v;
}

/** T2-11: same tool and same canonical arguments in one round are one call. */
export const chaveDaChamada = (nome: string, args: Argumentos) => `${nome}:${JSON.stringify(canonico(args))}`;

/**
 * The instant of a time the person named ("HH:MM") on a day, in Sao Paulo time.
 * Anything else (null, a missing field, "25:00") is ignored: undefined, no error.
 */
export function pertoDaHora(dia: string, hora: string | null): number | undefined {
  if (typeof hora !== "string") return undefined;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hora);
  return m ? inicioDoDiaSP(dia) + (Number(m[1]) * 60 + Number(m[2])) * 60_000 : undefined;
}

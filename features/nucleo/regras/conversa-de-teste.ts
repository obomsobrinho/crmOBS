// What a test conversation remembers between turns (the owner's test screen, `server/bancada.ts`): the open
// requests, what was booked and the offer. The route keeps nothing, so the browser carries it back and forth.
import { z } from "zod";

const instante = z.number().finite();
const id = z.number().int();

export const conversaDeTesteSchema = z.object({
  versao: z.number().int().min(0),
  seq: z.object({ pedido: id, agendamento: id, proposta: id }),
  pedidos: z
    .array(
      z.object({
        id,
        resumo: z.string().max(2000),
        origem: z.string().max(20),
        fechado: z.boolean(),
        fechadoEm: instante.nullable(),
        segurado: z.object({ agendamentoId: id, inicio: instante }).nullable(),
      }),
    )
    .max(50),
  agendamentos: z
    .array(
      z.object({
        id,
        servicoId: id,
        servicoNome: z.string().max(200),
        inicio: instante,
        fim: instante,
        status: z.enum(["confirmado", "cancelado", "segurado"]),
        lembreteEnviadoEm: instante.nullish(),
        confirmadoEm: instante.nullish(),
      }),
    )
    .max(50),
  proposta: z
    .object({
      id,
      estado: z.literal("aberta"),
      expiraEm: z.string().max(40),
      opcoes: z
        .array(z.object({ id, servico: z.string().max(80), inicio: z.string().max(40), versaoDaConversa: z.number().int(), expiraEm: z.string().max(40) }))
        .max(200),
    })
    .nullable(),
});
export type ConversaDeTeste = z.infer<typeof conversaDeTesteSchema>;

/** A new test conversation, or the one the browser sent; anything out of shape starts again. */
export function lerConversaDeTeste(crua: unknown, pedidosAbertos: string[] = []): ConversaDeTeste {
  const lida = conversaDeTesteSchema.safeParse(crua);
  if (lida.success) return lida.data;
  const pedidos = pedidosAbertos
    .filter((t) => t.trim() !== "")
    .slice(0, 10)
    .map((t, i) => ({ id: i + 1, resumo: t.slice(0, 500), origem: "cliente", fechado: false, fechadoEm: null, segurado: null }));
  return { versao: 0, seq: { pedido: pedidos.length, agendamento: 0, proposta: 0 }, pedidos, agendamentos: [], proposta: null };
}

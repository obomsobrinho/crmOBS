import { formatTime } from "@/lib/format";
import { rotuloDaSolucao, type Solucao } from "@/lib/solucoes";

/** Um pedido de ajuda da IA (tabela `handoffs`). */
export interface Handoff {
  id: number;
  openedAt: string;
  summary: string | null;
  instruction: string | null;
  closedAt: string | null;
  /** O que resolveu, gravado no fechamento (lib/solucoes.ts). */
  solucao: Solucao | null;
  /** Por que a IA chamou o time (lib/motivos.ts); null = pedido antigo. */
  motivo?: string | null;
}

/**
 * O PEDIDO FECHADO, NA LINHA DO TEMPO DA CONVERSA.
 *
 * O pedido ABERTO não mora mais aqui (27/09/2026, pedido do dono): ele é a
 * caixa de escrita em modo pedido (`MessageComposer` com a prop `pedido`). Na conversa fica só o
 * histórico, uma linha neutra no ponto em que o pedido fechou: o quê, a solução
 * e quando. Sem âmbar, porque não pede mais nada de ninguém. A solução é o
 * RÓTULO gravado (lib/solucoes.ts, 08/10/2026), nunca uma frase montada aqui.
 */
export default function HandoffCard({ h }: { h: Handoff }) {
  if (!h.closedAt) return null;
  const desfecho = rotuloDaSolucao(h.solucao);
  return (
    <div data-slot="handoff-cartao" data-estado="fechado" className="mb-1 mt-3.5 flex justify-center">
      <div className="max-w-[460px] rounded-lg bg-bloco px-3.5 py-2 text-center text-legenda text-ink-2" style={{ textWrap: "balance" }}>
        <p suppressHydrationWarning>
          <b className="font-bold text-ink">Pedido de ajuda{h.summary ? ":" : ""}</b>
          {h.summary ? ` ${h.summary}` : ""} · {desfecho ? `${desfecho} · ` : ""}
          {formatTime(h.closedAt)}
        </p>
        {h.solucao === "orientou_ia" && h.instruction && <p className="mt-0.5">Orientação: “{h.instruction}”</p>}
      </div>
    </div>
  );
}

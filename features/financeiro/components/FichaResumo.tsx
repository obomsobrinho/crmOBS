"use client";

import Link from "next/link";
import { CircleAlert, Clock, MessageCircle, Plus, ChevronRight, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { chaveDoDia } from "@/lib/agenda";
import { DAY_LABEL } from "@/lib/agent-prompt";
import { dinheiro, haQuantosDias, nomeDaParcela, situacaoDaLinha, type SituacaoDoHorario } from "@/lib/financeiro";
import { formatTime } from "@/lib/format";
import { diaBR, diaIsoSP, diaMes, diasEntre } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { LinhaDoTempo } from "../api/fonte";
import { useAbertoDoContato, useHorariosDoContato, useResolverHorario, useResumoDoContato } from "../hooks/useFinanceiro";
import AcoesDoAtendimento, { fraseDoHorario } from "./AcoesDoAtendimento";
import { useFinanceiro } from "./contexto";
import type { InicioDaCobranca } from "./NovaCobranca";
import { DiaEmQuadro, NumerosDoContato } from "./PecasDaFicha";

// The money and the appointments of the "Resumo" tab of the contact card.

export interface PendenciaDaConversa {
  id: number;
  quer: string;
  falta: string;
}

const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const HORARIOS_A_VISTA = 3;

/** What waits for a person: a late payment, an appointment nobody answered, what the AI left pending. */
export function ParaResolver({
  phone,
  nome,
  pendencias,
  onReceber,
  onLancar,
}: {
  phone: string;
  nome: string | null;
  pendencias: PendenciaDaConversa[];
  onReceber: (cobrancaId: number) => void;
  onLancar: (inicio: InicioDaCobranca) => void;
}) {
  const { fonte, hoje, leitura, avisar, limpar, confirmar } = useFinanceiro();
  const aberto = useAbertoDoContato(fonte, phone);
  const { horarios, agora } = useHorariosDoContato(fonte, phone);
  const resolver = useResolverHorario(fonte, avisar);

  const atrasadas = (aberto.data?.linhas ?? []).filter((l) => l.atrasado > 0).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const quantas = atrasadas.reduce((s, l) => s + l.atrasadas, 0);
  const valor = atrasadas.reduce((s, l) => s + l.atrasado, 0);
  const antiga = atrasadas[0];
  const semResposta = horarios.filter((l) => situacaoDaLinha(l, agora).tipo === "a_confirmar").slice(0, HORARIOS_A_VISTA);
  if (!antiga && !semResposta.length && !pendencias.length) return null;

  function marcar(id: number, situacao: SituacaoDoHorario, cobrancaId?: number) {
    limpar();
    resolver.mutate({ id, situacao, cobrancaId }, { onSuccess: () => confirmar(fraseDoHorario(situacao)) });
  }

  return (
    <section data-slot="ficha-resolver">
      <h2 className="text-cartao">Para resolver</h2>
      <ul className="mt-1 flex flex-col divide-y divide-line-soft">
        {antiga && (
          <Item
            tipo="atraso"
            icone={CircleAlert}
            tom="perigo"
            titulo={quantas > 1 ? `${quantas} parcelas atrasadas, ${dinheiro(valor)}` : `${dinheiro(valor)} atrasado ${haQuantosDias(antiga.vencimento, hoje)}`}
            apoio={
              quantas > 1
                ? `A mais antiga venceu ${haQuantosDias(antiga.vencimento, hoje)}`
                : [antiga.descricao, antiga.ordemTotal > 1 && nomeDaParcela(antiga.tipo, antiga.ordem, antiga.ordemTotal).toLowerCase()].filter(Boolean).join(", ")
            }
          >
            {!leitura && (
              <Button size="control" className="max-md:h-11" onClick={() => onReceber(antiga.cobrancaId)}>
                Receber
              </Button>
            )}
          </Item>
        )}
        {semResposta.map((l) => (
          <Item key={l.id} tipo="horario" icone={Clock} tom="aviso" titulo={`${l.servico}: a pessoa veio?`} apoio={quandoFoi(l, hoje)}>
            <AcoesDoAtendimento
              medio
              atendimento={{ id: l.id, phone, nome, servicoNome: l.servico, preco: l.preco }}
              onLancar={onLancar}
              onMarcar={(situacao, cobrancaId) => marcar(l.id, situacao, cobrancaId)}
            />
          </Item>
        ))}
        {pendencias.map((p) => (
          <Item key={`p${p.id}`} tipo="pendencia" icone={MessageCircle} tom="aviso" titulo={p.quer} apoio={p.falta ? `Ficou pendente. Falta ${p.falta}` : "Ficou pendente"}>
            <Button asChild variant="outline" size="control" className="max-md:h-11">
              <Link href={`/inbox/${encodeURIComponent(phone)}`}>{leitura ? "Ver conversa" : "Responder"}</Link>
            </Button>
          </Item>
        ))}
      </ul>
    </section>
  );
}

function Item({
  tipo,
  icone: Icone,
  tom,
  titulo,
  apoio,
  children,
}: {
  tipo: string;
  icone: LucideIcon;
  tom: "perigo" | "aviso";
  titulo: string;
  apoio: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3.5" data-resolver={tipo}>
      <span
        aria-hidden
        className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", tom === "perigo" ? "bg-danger text-[var(--danger-on)]" : "bg-warn text-[var(--warn-on)]")}
      >
        <Icone size={18} />
      </span>
      <span className="flex min-w-0 flex-1 basis-40 flex-col">
        <span className="break-words text-corpo font-semibold tabular-nums">{titulo}</span>
        <span className="break-words text-apoio tabular-nums text-ink-2">{apoio}</span>
      </span>
      <span className="flex shrink-0 max-sm:basis-full max-sm:pl-12">{children}</span>
    </li>
  );
}

function quandoFoi(l: LinhaDoTempo, hoje: string): string {
  const dia = diaIsoSP(new Date(l.em));
  const data = dia.slice(0, 4) === hoje.slice(0, 4) ? diaMes(dia) : diaBR(dia);
  return `${capitalizar(DAY_LABEL[chaveDoDia(dia)]).slice(0, 3)}, ${data}, ${formatTime(l.em)}`;
}

/** The balance in a box, the way to the "Financeiro" tab; or the invitation to charge for the first time. */
export function ResumoDoFinanceiro({ phone, onAbrir, onNova }: { phone: string; onAbrir: () => void; onNova: () => void }) {
  const { fonte, leitura } = useFinanceiro();
  const numeros = useResumoDoContato(fonte, phone);
  const aberto = useAbertoDoContato(fonte, phone);
  const nunca = !!aberto.data && !aberto.data.linhas.length && aberto.data.ultima === null;
  const nova = !leitura && (
    <Button variant="link" size="link" className="max-md:h-11" onClick={onNova}>
      <Plus size={15} />
      Nova cobrança
    </Button>
  );
  return (
    <section data-slot="ficha-financeiro" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-cartao">Financeiro</h2>
        {!nunca && nova}
      </div>
      {numeros.isError || aberto.isError ? (
        <ErroDoBloco
          frase="Não deu para carregar o financeiro."
          aoTentar={() => {
            void numeros.refetch();
            void aberto.refetch();
          }}
          tentando={numeros.isFetching || aberto.isFetching}
        />
      ) : !numeros.data || !aberto.data ? (
        <Esqueleto forma="bloco" className="h-40" />
      ) : nunca ? (
        <div className="flex flex-col items-start gap-1 rounded-xl border border-dashed border-line-strong p-4">
          <p className="text-apoio text-ink-2">Esta pessoa nunca teve cobrança. Quando tiver, o que falta e o que já foi pago aparecem aqui.</p>
          {nova}
        </div>
      ) : (
        <div className="rounded-xl bg-bloco p-4">
          <NumerosDoContato
            numeros={numeros.data}
            acao={
              <Button variant="link" size="link" className="self-start max-md:h-11" onClick={onAbrir}>
                Abrir
                <ChevronRight size={15} />
              </Button>
            }
          />
        </div>
      )}
    </section>
  );
}

/** The nearest appointment to come; nothing when there is none. */
export function ProximoHorario({ phone }: { phone: string }) {
  const { fonte, hoje } = useFinanceiro();
  const { horarios, agora } = useHorariosDoContato(fonte, phone);
  const l = horarios
    .filter((x) => situacaoDaLinha(x, agora).tipo !== "cancelado" && Date.parse(x.em) > agora)
    .sort((a, b) => a.em.localeCompare(b.em))[0];
  if (!l) return null;
  const dia = diaIsoSP(new Date(l.em));
  const n = diasEntre(hoje, dia);
  const quando = n === 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`;
  return (
    <section data-slot="ficha-proximo">
      <h2 className="text-cartao">Próximo horário</h2>
      <div className="mt-2.5 flex items-center gap-3">
        <DiaEmQuadro dia={dia} tom="marca" />
        <div className="min-w-0">
          <p className="break-words text-corpo font-semibold">{l.servico}</p>
          <p className="text-apoio text-ink-2">
            {[`${capitalizar(DAY_LABEL[chaveDoDia(dia)])} às ${formatTime(l.em)}`, quando, l.confirmadoEm && "presença confirmada"].filter(Boolean).join(", ")}
          </p>
        </div>
      </div>
    </section>
  );
}

/** The mark on the "Financeiro" tab when something is late. */
export function PontoDeAtraso({ phone }: { phone: string }) {
  const { fonte } = useFinanceiro();
  const q = useResumoDoContato(fonte, phone);
  if (!q.data?.atrasado) return null;
  return (
    <>
      <span aria-hidden className="size-2 rounded-full bg-danger" />
      <span className="sr-only">com atraso</span>
    </>
  );
}

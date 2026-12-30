"use client";

import { CalendarCheck } from "lucide-react";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { chaveDoServico, dinheiro, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaMesCurtoHoraSP } from "@/lib/fuso";
import type { HorarioPendente } from "../api/fonte";
import { useFaltaLancar, useResolverHorario } from "../hooks/useFinanceiro";
import AcoesDoAtendimento, { RespostaDoAtendimento, fraseDoHorario } from "./AcoesDoAtendimento";
import { useFinanceiro } from "./contexto";
import type { InicioDaCobranca } from "./NovaCobranca";
import { useFinanceiroNaUrl } from "./na-url";
import { nomeNaTela } from "./pecas";
import { AcoesDaLinha, Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela, type Coluna } from "@/components/tabela";

const COLUNAS: Coluna[] = [
  { titulo: "Cliente", largura: "w-[20%]" },
  { titulo: "Serviço" },
  { titulo: "Horário", largura: "w-32" },
  { titulo: "Valor", largura: "w-24", direita: true },
  { titulo: "Ações", largura: "w-64", direita: true, oculto: true },
];

/** `pagina`: the page the row was answered on, where it stays. */
export type Resolvidos = Record<number, { item: HorarioPendente; situacao: SituacaoDoHorario; pagina: number }>;

export const nomeDoHorario = (h: HorarioPendente) =>
  nomeNaTela(h.displayName || h.nomeDoAgendamento || h.nomeWpp, h.phone);

/**
 * "A confirmar": past confirmed appointments nobody answered. An answered row stays with "Desfazer"
 * until the person leaves the screen (`resolvidos` lives in the screen).
 */
export default function FaltaLancar({
  busca,
  resolvidos,
  setResolvidos,
  onLancar,
}: {
  busca: string;
  resolvidos: Resolvidos;
  setResolvidos: (f: (r: Resolvidos) => Resolvidos) => void;
  onLancar: (inicio: InicioDaCobranca) => void;
}) {
  const { fonte, hoje, avisar, limpar, confirmar } = useFinanceiro();
  const { paginas } = useFinanceiroNaUrl(hoje);
  const q = useFaltaLancar(fonte, busca, paginas);
  const semO = (r: Resolvidos, id: number) => Object.fromEntries(Object.entries(r).filter(([k]) => Number(k) !== id));
  const resolver = useResolverHorario(fonte, (e, v) => {
    avisar(e);
    const item = resolvidos[v.id]?.item ?? q.itens.find((h) => h.id === v.id);
    const pagina = resolvidos[v.id]?.pagina ?? paginas.pagina;
    setResolvidos((r) => (v.antes && item ? { ...r, [v.id]: { item, situacao: v.antes, pagina } } : semO(r, v.id)));
  });
  const itens = [...q.itens];
  const procurado = chaveDoServico(busca);
  for (const { item, pagina } of Object.values(resolvidos)) {
    if (pagina !== paginas.pagina) continue;
    if (chaveDoServico(nomeDoHorario(item)).includes(procurado) && !itens.some((x) => x.id === item.id)) itens.push(item);
  }
  itens.sort((a, b) => b.inicio.localeCompare(a.inicio) || b.id - a.id);

  function mudar(item: HorarioPendente, situacao: SituacaoDoHorario | null, cobrancaId?: number) {
    limpar();
    const antes = resolvidos[item.id]?.situacao ?? null;
    setResolvidos((r) => (situacao ? { ...semO(r, item.id), [item.id]: { item, situacao, pagina: paginas.pagina } } : semO(r, item.id)));
    resolver.mutate({ id: item.id, situacao, cobrancaId, antes }, { onSuccess: () => confirmar(fraseDoHorario(situacao)) });
  }

  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os atendimentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending || (!itens.length && q.total > 0)) return <Esqueleto forma="bloco" className="h-40" />;
  if (itens.length === 0) {
    return <EstadoVazio icone={CalendarCheck} texto={busca ? `Nada encontrado para "${busca}".` : "Nada para confirmar."} />;
  }

  return (
    <>
      <p className="text-apoio text-ink-2">Horários da agenda que já passaram. Diga se a pessoa foi atendida ou faltou.</p>
      <Tabela rotulo="A confirmar" colunas={COLUNAS} corte="larga" esmaecida={q.isPlaceholderData}>
        {itens.map((h) => {
          const feito = resolvidos[h.id]?.situacao;
          return (
            <Linha key={h.id} corte="larga" data-financeiro="horario">
              <Celula papel="nome" corte="larga">
                <NomeDaLinha nome={nomeDoHorario(h)} />
              </Celula>
              <Celula papel="resto" corte="larga">
                <span className="block truncate text-apoio text-ink-2" title={h.servicoNome}>
                  {h.servicoNome}
                </span>
              </Celula>
              <Celula papel="resto" corte="larga" className="text-apoio tabular-nums">
                {diaMesCurtoHoraSP(h.inicio)}
              </Celula>
              <Celula papel="valor" corte="larga" className={h.preco ? "text-corpo font-bold tabular-nums" : "text-legenda text-ink-3"}>
                {h.preco ? dinheiro(h.preco) : "Sem valor"}
              </Celula>
              <Celula papel="acaoLarga" corte="larga">
                <AcoesDaLinha>
                  {feito ? (
                    <RespostaDoAtendimento
                      situacao={feito}
                      carregando={resolver.isPending && resolver.variables?.id === h.id}
                      onDesfazer={() => mudar(h, null)}
                    />
                  ) : (
                    <AcoesDoAtendimento
                      className="justify-end"
                      atendimento={{ id: h.id, phone: h.phone, nome: nomeDoHorario(h), servicoNome: h.servicoNome, preco: h.preco }}
                      onLancar={onLancar}
                      onMarcar={(situacao, cobrancaId) => mudar(h, situacao, cobrancaId)}
                    />
                  )}
                </AcoesDaLinha>
              </Celula>
            </Linha>
          );
        })}
      </Tabela>
      <RodapeDaLista total={q.total} paginas={paginas} />
    </>
  );
}

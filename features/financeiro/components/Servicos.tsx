"use client";

import { useCallback, useRef, useState } from "react";
import { parseAsInteger, useQueryStates } from "nuqs";
import { Ellipsis, Plus, Tags, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { Card } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { textoDeDuracao } from "@/lib/agenda";
import { dinheiro } from "@/lib/financeiro";
import { parametroDeBusca } from "@/lib/url";
import { useDebounce } from "@/lib/use-debounce";
import { cn } from "@/lib/utils";
import type { Servico } from "../api/fonte";
import { useAtualizarServicos, useServicos } from "../hooks/useFinanceiro";
import { Chave } from "./ConfiguracoesPecas";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import DialogoDoServico, { DialogoDeRemocao } from "./DialogoDoServico";
import { comChave, semResposta } from "./envio";
import { AcoesDaLinha, Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela } from "@/components/tabela";

/** `q` and `pagina` (1 omitted) in the URL, like the other management tables. */
const PARAMETROS = { q: parametroDeBusca, pagina: parseAsInteger };
/** SQL skips 10000 rows at most. */
const ULTIMA_PAGINA = 1001;

type Aberto = { tipo: "novo" } | { tipo: "editar"; servico: Servico; ligarAgenda?: boolean } | { tipo: "remover"; servico: Servico } | null;

/** The "Serviços" page (docs/plano-financeiro-tabelas.md, sections 6 and 8). Owner only. */
export default function Servicos({ ambiente, agendaAtiva }: { ambiente: AmbienteDoFinanceiro; agendaAtiva: boolean }) {
  return (
    <ProvedorDoFinanceiro ambiente={ambiente}>
      <Tela agendaAtiva={agendaAtiva} />
    </ProvedorDoFinanceiro>
  );
}

function Tela({ agendaAtiva }: { agendaAtiva: boolean }) {
  const { fonte, leitura, avisar, limpar, confirmar } = useFinanceiro();
  const atualizar = useAtualizarServicos();
  const [u, gravar] = useQueryStates(PARAMETROS);
  const pagina = Math.min(Math.max(u.pagina ?? 1, 1), ULTIMA_PAGINA);
  const aoMudar = useCallback((p: number) => void gravar({ pagina: p > 1 ? p : null }), [gravar]);
  const buscar = (q: string) => void gravar({ q: q || null, pagina: null });
  const busca = useDebounce(u.q.trim(), 300);
  const q = useServicos(fonte, busca, { pagina, aoMudar });
  const [aberto, setAberto] = useState<Aberto>(null);
  const fechar = () => setAberto(null);
  // The switches on their way, by service id, with the position asked for.
  const [mudando, setMudando] = useState<Record<number, boolean>>({});
  const emVoo = useRef(new Set<number>());

  // The column exists with the agenda on, or once some service is seen in it (and then it stays).
  const [viuNaAgenda, setViuNaAgenda] = useState(false);
  if (!viuNaAgenda && q.itens.some((s) => s.naAgenda)) setViuNaAgenda(true);
  const comAgenda = agendaAtiva || viuNaAgenda;

  async function mudarAgenda(s: Servico, ligar: boolean) {
    // Turning on with no duration yet: the dialog asks for it.
    if (ligar && !s.duracaoMin) return setAberto({ tipo: "editar", servico: s, ligarAgenda: true });
    if (emVoo.current.has(s.id)) return;
    emVoo.current.add(s.id);
    limpar();
    setMudando((m) => ({ ...m, [s.id]: ligar }));
    try {
      await comChave(`agenda-do-servico:${s.id}:${ligar}`, (chave) =>
        fonte.salvarServico(s.id, {
          chave,
          nome: s.nome,
          preco: s.preco,
          naAgenda: ligar,
          ...(ligar ? { duracaoMin: s.duracaoMin! } : {}),
        })
      );
      await atualizar();
      confirmar("Serviço salvo");
    } catch (e) {
      avisar(e);
      if (semResposta(e)) await atualizar();
    } finally {
      emVoo.current.delete(s.id);
      setMudando((m) => Object.fromEntries(Object.entries(m).filter(([id]) => Number(id) !== s.id)));
    }
  }

  const vazio = !q.isPending && !q.isError && q.itens.length === 0 && !q.isPlaceholderData;

  return (
    <Card variant="pagina" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" data-servicos="tela">
      <header className="flex items-center gap-3 px-5 pb-3 pt-4 max-md:px-4">
        <h1 className="min-w-0 flex-1 text-pagina">Serviços</h1>
        {!leitura && (
          <Button size="field" className="px-4 max-md:h-11" onClick={() => setAberto({ tipo: "novo" })}>
            <Plus size={15} />
            Novo serviço
          </Button>
        )}
      </header>
      <div className="border-b border-line px-5 pb-3 max-md:px-4">
        <CampoBusca
          className="max-md:h-11 sm:w-80"
          valor={u.q}
          aoMudar={buscar}
          placeholder="Buscar serviço"
          rotulo="Buscar serviço"
          aoLimpar={() => buscar("")}
          mostrarLimpar={u.q !== ""}
        />
        {leitura && <p className="mt-2 text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
      </div>
      <FaixaDeErro className="mx-5 mt-3 max-md:mx-4" />
      <AreaRolavel className="min-h-0 flex-1">
        {q.isError && !q.itens.length ? (
          <div className="p-5 max-md:p-4">
            <ErroDoBloco frase="Não deu para carregar os serviços." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
          </div>
        ) : q.isPending ? (
          <EstadoVazio tamanho="compacto" texto="Carregando…" />
        ) : vazio ? (
          busca ? (
            <EstadoVazio data-servicos="sem-resultado" titulo={`Nenhum serviço para “${busca}”`} texto="A busca olha o nome do serviço." className="break-words">
              <Button variant="outline" size="control" className="mt-2 max-md:h-11" onClick={() => buscar("")}>
                Limpar busca
              </Button>
            </EstadoVazio>
          ) : (
            <EstadoVazio
              data-servicos="vazio"
              icone={Tags}
              titulo="Nenhum serviço ainda"
              texto="Cadastre o que você oferece, com o valor. Ele aparece pronto na hora de cobrar e, se quiser, na agenda."
            />
          )
        ) : (
          <div className={cn("px-4 max-md:px-3", leitura && "[&_tr:hover]:bg-transparent")}>
            <Tabela
              rotulo="Serviços"
              esmaecida={q.isPlaceholderData}
              colunas={[
                { titulo: "Serviço" },
                { titulo: "Valor", largura: "w-36", direita: true },
                ...(comAgenda ? [{ titulo: "Na agenda", largura: "w-44 pl-8" }] : []),
                { titulo: "Ações", largura: "w-14", oculto: true },
              ]}
            >
              {q.itens.map((s) => {
                const ligada = mudando[s.id] ?? s.naAgenda;
                return (
                  <Linha key={s.id} data-servicos="linha">
                    <Celula papel="nome">
                      <NomeDaLinha nome={s.nome} aoAbrir={leitura ? undefined : () => setAberto({ tipo: "editar", servico: s })} />
                    </Celula>
                    <Celula
                      papel="valor"
                      data-servicos="valor"
                      className={cn("whitespace-nowrap text-apoio tabular-nums", s.preco === null && "text-ink-3")}
                    >
                      {s.preco === null ? "Sem valor" : dinheiro(s.preco)}
                    </Celula>
                    {comAgenda && (
                      <Celula papel="resto" data-servicos="agenda" className="@xl:pl-8 @max-xl:min-h-11 @max-xl:content-center">
                        <div className="flex items-center gap-2">
                          {!leitura && (
                            <span className="relative z-10 flex @max-xl:-ml-2" aria-busy={s.id in mudando || undefined}>
                              <Chave ligada={ligada} rotulo={`${s.nome} na agenda`} aoMudar={(v) => void mudarAgenda(s, v)} />
                            </span>
                          )}
                          {/* Stacked, there is no column header, so the switch is named beside it. */}
                          {!leitura && <span className="text-legenda text-ink-3 @xl:hidden">Na agenda</span>}
                          {ligada && s.duracaoMin ? (
                            <span className="text-apoio tabular-nums text-ink-2">{textoDeDuracao(s.duracaoMin)}</span>
                          ) : null}
                        </div>
                      </Celula>
                    )}
                    <Celula papel="acao" className="row-span-1 self-center">
                      {!leitura && (
                        <AcoesDaLinha>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-control" className="max-md:h-11 max-md:w-11" aria-label={`Ações de ${s.nome}`}>
                                <Ellipsis size={16} />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem className="max-md:h-11" onSelect={() => setAberto({ tipo: "editar", servico: s })}>
                                <Pencil size={14} />
                                Editar
                              </DropdownMenuItem>
                              <DropdownMenuItem variant="perigo" className="max-md:h-11" onSelect={() => setAberto({ tipo: "remover", servico: s })}>
                                <Trash2 size={14} />
                                Remover
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </AcoesDaLinha>
                      )}
                    </Celula>
                  </Linha>
                );
              })}
            </Tabela>
          </div>
        )}
      </AreaRolavel>
      {q.total > 0 && (
        <div className="px-4 pb-3 max-md:px-3">
          <RodapeDaLista total={q.total} paginas={{ pagina, aoMudar }} />
        </div>
      )}
      {aberto?.tipo === "novo" && <DialogoDoServico onFechar={fechar} />}
      {aberto?.tipo === "editar" && <DialogoDoServico servico={aberto.servico} ligarAgenda={aberto.ligarAgenda} onFechar={fechar} />}
      {aberto?.tipo === "remover" && <DialogoDeRemocao servico={aberto.servico} onFechar={fechar} />}
    </Card>
  );
}

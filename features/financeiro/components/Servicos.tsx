"use client";

import { useCallback, useRef, useState } from "react";
import { parseAsInteger, useQueryStates } from "nuqs";
import { CalendarCheck, Plus, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { Card } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { textoDeDuracao } from "@/lib/agenda";
import { dinheiro } from "@/lib/financeiro";
import { parametroDeBusca } from "@/lib/url";
import { useDebounce } from "@/lib/use-debounce";
import { cn } from "@/lib/utils";
import type { Servico } from "../api/fonte";
import { useAtualizarServicos, useServicos } from "../hooks/useFinanceiro";
import { ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import DetalheDoServico from "./DetalheDoServico";
import EdicaoDoServico, { DialogoDeRemocao, type FocoDoServico } from "./EdicaoDoServico";
import { comChave, semResposta } from "./envio";
import { NoLugar, PerguntaDeDescarte } from "./pecas";
import { RodapeDaLista } from "@/components/tabela";

/** `q`, `pagina` (1 omitted) and the open `servico` in the URL, like the other management screens. */
const PARAMETROS = { q: parametroDeBusca, pagina: parseAsInteger, servico: parseAsInteger };
/** SQL skips 10000 rows at most. */
const ULTIMA_PAGINA = 1001;

/** The form open in the panel: a new service, or one being edited. */
type Edicao = { servico?: Servico; foco?: FocoDoServico } | null;

/** The "Serviços" page (docs/plano-financeiro-tabelas.md, 6, 8 and 15): the list and, beside it, the open service. Owner only. */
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

  // The open service stays open when the page or the search changes: the last one seen is kept.
  const [visto, setVisto] = useState<Servico | null>(null);
  const naLista = q.itens.find((s) => s.id === u.servico);
  if (naLista && naLista !== visto) setVisto(naLista);
  const aberto = naLista ?? (visto?.id === u.servico ? visto : null);
  const abrir = (id: number | null) => void gravar({ servico: id }, { history: "push" });

  const [edicao, setEdicao] = useState<Edicao>(null);
  const [removendo, setRemovendo] = useState<Servico | null>(null);
  // What is typed in the form is asked about before another service takes its place.
  const sujo = useRef(false);
  const aoSujar = useCallback((v: boolean) => void (sujo.current = v), []);
  const [depois, setDepois] = useState<{ ir: () => void } | null>(null);
  const seguir = (ir: () => void) => (sujo.current ? setDepois({ ir }) : ir());
  const escolher = (s: Servico) =>
    seguir(() => {
      setEdicao(null);
      if (s.id !== u.servico) abrir(s.id);
    });
  // The switches on their way, by service id, with the position asked for.
  const [mudando, setMudando] = useState<Record<number, boolean>>({});
  const emVoo = useRef(new Set<number>());

  // The column exists with the agenda on, or once some service is seen in it (and then it stays).
  const [viuNaAgenda, setViuNaAgenda] = useState(false);
  if (!viuNaAgenda && q.itens.some((s) => s.naAgenda)) setViuNaAgenda(true);
  const comAgenda = agendaAtiva || viuNaAgenda;

  async function mudarAgenda(s: Servico, ligar: boolean) {
    // Turning on with no duration yet: the form asks for it.
    if (ligar && !s.duracaoMin) return setEdicao({ servico: s, foco: "duracao" });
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

  const comPainel = !!edicao || !!aberto;
  const vazio = !q.isPending && !q.isError && q.itens.length === 0 && !q.isPlaceholderData;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 md:gap-3">
      <Card
        variant="pagina"
        // Below lg there is no room for the two: one at a time.
        className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", comPainel && "max-lg:hidden")}
        data-servicos="tela"
      >
        <header className="flex items-center gap-2 px-5 pb-3 pt-4 max-md:px-4">
          <h1 className="text-pagina">Serviços</h1>
          {!busca && q.total > 0 && <span className="text-apoio font-semibold tabular-nums text-ink-3">{q.total}</span>}
          {!leitura && (
            <Button variant={comPainel ? "outline" : "brand"} size="primary" className="ml-auto max-md:h-11" onClick={() => seguir(() => setEdicao({}))}>
              <Plus size={15} />
              Novo serviço
            </Button>
          )}
        </header>
        <div className="border-b border-line px-5 pb-3 max-md:px-4">
          <CampoBusca
            className="max-md:h-11 md:max-w-[420px]"
            valor={u.q}
            aoMudar={buscar}
            placeholder="Buscar serviço"
            rotulo="Buscar serviço"
            aoLimpar={() => buscar("")}
            mostrarLimpar={u.q !== ""}
          />
          {leitura && <p className="mt-2 text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
        </div>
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
            <ul aria-label="Serviços" className={cn("transition-opacity", q.isPlaceholderData && "opacity-60")}>
              {q.itens.map((s) => (
                <LinhaDoServico
                  key={s.id}
                  servico={s}
                  naAgenda={mudando[s.id] ?? s.naAgenda}
                  comAgenda={comAgenda}
                  convida={!leitura}
                  ativo={!(edicao && !edicao.servico) && s.id === aberto?.id}
                  onAbrir={() => escolher(s)}
                />
              ))}
            </ul>
          )}
        </AreaRolavel>
        {q.total > 0 && (
          <div className="px-4 pb-3 max-md:px-3">
            <RodapeDaLista total={q.total} paginas={{ pagina, aoMudar }} />
          </div>
        )}
      </Card>
      {comPainel && (
        <Card
          variant="pagina"
          className="flex w-[440px] shrink-0 flex-col overflow-hidden min-[1180px]:w-[520px] max-lg:w-full max-lg:flex-1"
          data-servicos="painel"
        >
          {edicao ? (
            <NoLugar painel>
              <EdicaoDoServico
                key={edicao.servico?.id ?? "novo"}
                servico={edicao.servico}
                foco={edicao.foco}
                onSujo={aoSujar}
                onSalvo={(s) => {
                  setVisto(s);
                  setEdicao(null);
                  if (s.id !== u.servico) abrir(s.id);
                }}
                onFechar={() => setEdicao(null)}
              />
            </NoLugar>
          ) : (
            aberto && (
              <DetalheDoServico
                key={aberto.id}
                servico={aberto}
                comAgenda={comAgenda}
                leitura={leitura}
                ligada={mudando[aberto.id] ?? aberto.naAgenda}
                mudando={aberto.id in mudando}
                aoMudarAgenda={(v) => void mudarAgenda(aberto, v)}
                onEditar={(foco) => setEdicao({ servico: aberto, foco })}
                onRemover={() => setRemovendo(aberto)}
                onFechar={() => abrir(null)}
              />
            )
          )}
        </Card>
      )}
      {removendo && (
        <DialogoDeRemocao
          servico={removendo}
          onFechar={() => setRemovendo(null)}
          onRemovido={() => {
            setRemovendo(null);
            setVisto(null);
            abrir(null);
          }}
        />
      )}
      {depois && (
        <PerguntaDeDescarte
          onFicar={() => setDepois(null)}
          onDescartar={() => {
            setDepois(null);
            depois.ir();
          }}
        />
      )}
    </div>
  );
}

function LinhaDoServico({
  servico: s,
  naAgenda,
  comAgenda,
  convida,
  ativo,
  onAbrir,
}: {
  servico: Servico;
  naAgenda: boolean;
  comAgenda: boolean;
  /** Says that a service with no description can get one. */
  convida: boolean;
  ativo: boolean;
  onAbrir: () => void;
}) {
  return (
    <li
      data-servicos="linha"
      className={cn("relative border-b border-line-soft transition-colors last:border-b-0", ativo ? "bg-brand-surface" : "hover:bg-[var(--active-bg)]")}
    >
      <div className="flex flex-col gap-1 px-5 py-3.5 max-md:px-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="min-w-0 text-cartao">
            {/* The whole row opens the service. */}
            <Button
              variant="nu"
              size="none"
              className="block max-w-full whitespace-normal break-words text-left font-[inherit] after:absolute after:inset-0"
              aria-current={ativo ? "true" : undefined}
              onClick={onAbrir}
            >
              {s.nome}
            </Button>
          </h2>
          <span className="shrink-0 whitespace-nowrap text-apoio tabular-nums text-ink-2" data-servicos="valor">
            {s.preco === null ? "Sem valor" : dinheiro(s.preco)}
          </span>
        </div>
        <p className="line-clamp-2 max-w-[62ch] break-words text-apoio text-ink-2">
          {s.descricao ?? (
            <>
              Sem descrição.{convida && <span className="font-semibold text-brand-ink"> Escrever o que é</span>}
            </>
          )}
        </p>
        {comAgenda &&
          (naAgenda ? (
            <p className="flex items-center gap-1.5 text-legenda font-semibold text-brand-ink" data-servicos="agenda">
              <CalendarCheck size={14} aria-hidden />
              Na agenda{s.duracaoMin ? `, ${textoDeDuracao(s.duracaoMin)}` : ""}
            </p>
          ) : (
            <p className="text-legenda text-ink-3" data-servicos="agenda">
              Fora da agenda
            </p>
          ))}
      </div>
    </li>
  );
}

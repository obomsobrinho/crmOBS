"use client";

import { Check, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { textoDeDuracao } from "@/lib/agenda";
import { dinheiro } from "@/lib/financeiro";
import type { Servico } from "../api/fonte";
import { Chave } from "./ConfiguracoesPecas";
import type { FocoDoServico } from "./EdicaoDoServico";
import { FaixaDeErro } from "./contexto";

const focar = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** One service, read: what it is, its price, the agenda, what comes with it and what to agree before. */
export default function DetalheDoServico({
  servico: s,
  comAgenda,
  leitura,
  ligada,
  mudando,
  aoMudarAgenda,
  onEditar,
  onRemover,
  onFechar,
}: {
  servico: Servico;
  comAgenda: boolean;
  leitura: boolean;
  /** The switch, already where the person asked while it saves. */
  ligada: boolean;
  mudando: boolean;
  aoMudarAgenda: (ligar: boolean) => void;
  onEditar: (foco?: FocoDoServico) => void;
  onRemover: () => void;
  onFechar: () => void;
}) {
  const inclui = (s.inclui ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <section aria-label={s.nome} className="flex min-h-0 flex-1 flex-col" data-servicos="detalhe">
      <header className="flex shrink-0 items-start gap-3 px-4 pb-2 pt-4">
        <h2 ref={focar} tabIndex={-1} className="min-w-0 flex-1 break-words text-saudacao focus-visible:outline-none!">
          {s.nome}
        </h2>
        <Button variant="ghost" size="icon-control" className="-mr-1.5 max-md:size-11" onClick={onFechar} aria-label="Fechar serviço">
          <X size={18} />
        </Button>
      </header>
      <FaixaDeErro className="mx-4 mb-2" />
      <AreaRolavel className="min-h-0 flex-1">
        <div className="flex flex-col gap-6 px-4 pb-6 pt-1">
          {s.descricao ? (
            <p className="whitespace-pre-line break-words text-corpo text-pretty">{s.descricao}</p>
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-lg bg-bloco p-4">
              <p className="text-apoio text-ink-2">
                Ninguém escreveu o que é este serviço. Conte o que é, o que está incluso e o que a pessoa precisa saber antes.
              </p>
              {!leitura && (
                <Button variant="outline" size="primary" className="max-md:h-11" onClick={() => onEditar("descricao")}>
                  <Pencil size={15} />
                  Escrever descrição
                </Button>
              )}
            </div>
          )}
          <div className="flex rounded-xl border border-line">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 p-3.5" data-servicos="valor">
              <span className="text-legenda text-ink-3">Valor</span>
              <span className="break-words text-pagina tabular-nums">{s.preco === null ? "Sem valor" : dinheiro(s.preco)}</span>
              <span className="text-legenda text-ink-3">{s.preco === null ? "Digitado em cada cobrança" : "Preenche a cobrança sozinho"}</span>
            </div>
            {comAgenda && (
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 border-l border-line p-3.5" data-servicos="agenda" aria-busy={mudando || undefined}>
                <div className="flex items-start justify-between">
                  <span className="text-legenda text-ink-3">Agenda</span>
                  {!leitura && (
                    <span className="-mb-4 -mr-1.5 -mt-1.5 max-md:-mt-3">
                      <Chave ligada={ligada} rotulo="A agenda oferece este serviço" aoMudar={aoMudarAgenda} />
                    </span>
                  )}
                </div>
                <span className="text-pagina tabular-nums">{ligada && s.duracaoMin ? textoDeDuracao(s.duracaoMin) : "Não oferece"}</span>
                <span className="text-legenda text-ink-3">{ligada ? "Dá para marcar horário" : "Só entra em cobrança"}</span>
              </div>
            )}
          </div>
          <section className="flex flex-col gap-2">
            <h3 className="text-cartao">O que inclui</h3>
            {inclui.length ? (
              <ul className="flex flex-col gap-2">
                {inclui.map((l, i) => (
                  <li key={i} className="flex gap-2.5 text-corpo">
                    <Check size={16} className="mt-0.5 shrink-0 text-brand-ink" aria-hidden />
                    <span className="min-w-0 break-words">{l}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-apoio text-ink-3">Nada listado ainda.</p>
            )}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-cartao">Combinar antes</h3>
            {s.combinarAntes ? (
              <p className="break-words text-corpo">{s.combinarAntes}</p>
            ) : (
              <p className="text-apoio text-ink-3">Nenhum aviso para dar antes.</p>
            )}
          </section>
        </div>
      </AreaRolavel>
      {!leitura && (
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-3">
          <Button size="field" className="px-4 max-md:h-11" onClick={() => onEditar()}>
            <Pencil size={15} />
            Editar serviço
          </Button>
          <Button variant="ghost" size="field" className="px-4 max-md:h-11" onClick={onRemover}>
            <Trash2 size={15} />
            Remover
          </Button>
        </footer>
      )}
    </section>
  );
}

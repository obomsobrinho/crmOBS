"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Input } from "@/components/ui/input";
import { Paginacao } from "@/components/ui/paginacao";
import { PAGINA_FINANCEIRO, dinheiro } from "@/lib/financeiro";
import { devidaNoPeriodo, type Intervalo } from "@/lib/financeiro-periodo";
import { diaBR } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import { chavesDoFinanceiro } from "../api/chaves";
import type { Despesa, SituacaoDeDespesa } from "../api/fonte";
import { useAtualizarFinanceiro, useDespesas } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { comChave, useEnvio } from "./envio";
import { useFinanceiroNaUrl } from "./na-url";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo, prazo } from "./pecas";

// "Do período" is what the "Contas a pagar" card adds up: the late ones come along in the period of today.
const FILTROS_DAS_CONTAS: [Exclude<SituacaoDeDespesa, "a_pagar"> | null, string][] = [
  [null, "Em aberto"],
  ["no_periodo", "Do período"],
  ["pagas", "Pagas"],
];

/** The owner's bills, ordered by due date: the late ones of any month stay at the top. */
export default function APagar({ periodo }: { periodo: Intervalo }) {
  const { fonte, leitura, hoje, avisar, limpar, confirmar } = useFinanceiro();
  const { contas, setU, paginas } = useFinanceiroNaUrl(hoje);
  const pagas = contas === "pagas";
  const q = useDespesas(fonte, contas ?? "a_pagar", paginas, contas ? periodo : undefined);
  const atualizar = useAtualizarFinanceiro();
  const [conta, setConta] = useState<Despesa | "nova" | null>(null);
  const [pagando, setPagando] = useState<Despesa | null>(null);
  // Paid on this screen: the row stays where it was, with "Desfazer", until the person leaves. It is
  // the optimistic layer over the page it was paid on: a refusal just drops it.
  const [pagasAgora, setPagasAgora] = useState<Record<number, Despesa & { pagina: number }>>({});
  const tirar = (id: number) => setPagasAgora((m) => Object.fromEntries(Object.entries(m).filter(([k]) => Number(k) !== id)));

  const pagar = useMutation({
    mutationKey: chavesDoFinanceiro.escrita("despesa", "pagar"),
    networkMode: "always",
    mutationFn: ({ d, pagoEm }: { d: Despesa; pagoEm: string | null }) =>
      comChave(`pagar:${d.id}`, (chave) => fonte.mudarDespesa(d.id, { acao: "pagar", chave, ...(pagoEm ? { pagoEm } : {}) })),
    onMutate: ({ d, pagoEm }) => {
      limpar();
      setPagasAgora((m) => ({ ...m, [d.id]: { ...d, pagoEm: pagoEm ?? hoje, pagina: paginas.pagina } }));
    },
    onSuccess: () => confirmar("Conta marcada como paga"),
    onError: (e, { d }) => {
      tirar(d.id);
      avisar(e);
    },
    onSettled: () => void atualizar(),
  });
  const desfazer = useMutation({
    mutationKey: chavesDoFinanceiro.escrita("despesa", "desfazer"),
    networkMode: "always",
    mutationFn: (d: Despesa) => comChave(`desfazer:${d.id}`, (chave) => fonte.mudarDespesa(d.id, { acao: "desfazer", chave })),
    onMutate: () => limpar(),
    onSuccess: async (_r, d) => {
      await atualizar();
      tirar(d.id);
      confirmar("Pagamento desfeito");
    },
    onError: avisar,
  });

  const lista = q.itens.map((d) => (pagas ? d : (pagasAgora[d.id] ?? d)));
  if (!pagas) {
    for (const d of Object.values(pagasAgora)) {
      if (d.pagina !== paginas.pagina) continue;
      if (contas && !devidaNoPeriodo(periodo, d.vencimento, hoje)) continue;
      if (!lista.some((x) => x.id === d.id)) lista.push(d);
    }
    lista.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.id - b.id);
  }
  const ocupada = (id: number) =>
    (pagar.isPending && pagar.variables?.d.id === id) || (desfazer.isPending && desfazer.variables?.id === id);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5" role="group" aria-label="Filtro">
          {FILTROS_DAS_CONTAS.map(([valor, rotulo]) => (
            <Button key={rotulo} variant="alternavel" size="chip" className="max-md:h-11" aria-pressed={contas === valor} onClick={() => void setU({ contas: valor })}>
              {rotulo}
            </Button>
          ))}
        </div>
        {!leitura && (
          <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setConta("nova")}>
            Nova conta
          </Button>
        )}
      </div>
      {q.isError && !q.itens.length ? (
        <ErroDoBloco frase="Não deu para carregar as contas." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : q.isPending || (contas && q.isPlaceholderData) || (!lista.length && q.total > 0) ? (
        <Esqueleto forma="bloco" className="h-40" />
      ) : lista.length === 0 ? (
        <EstadoVazio icone={Receipt} texto={pagas ? "Nenhuma conta paga neste período." : contas ? "Nenhuma conta a pagar neste período." : "Nenhuma conta em aberto."} />
      ) : (
        <ul className="flex flex-col gap-2" data-financeiro="lista">
          {lista.map((d) => {
            const quando = d.pagoEm ? { atrasada: false, texto: `Paga em ${diaBR(d.pagoEm)}` } : prazo(d.vencimento, hoje);
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line-soft px-3 py-2.5" data-financeiro="conta">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="line-clamp-2 break-words text-corpo font-semibold">{d.descricao}</p>
                  <p className={cn("text-legenda", quando.atrasada ? "text-danger-ink" : "text-ink-2")}>{quando.texto}</p>
                </div>
                <span className="ml-auto text-corpo font-semibold tabular-nums">{dinheiro(d.valor)}</span>
                {!leitura && (
                  <div className="flex justify-end gap-1.5 max-sm:w-full">
                    {d.pagoEm ? (
                      <Button variant="ghost" size="control" className="max-md:h-11" carregando={ocupada(d.id)} onClick={() => desfazer.mutate(d)}>
                        Desfazer
                      </Button>
                    ) : (
                      <>
                        <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => setConta(d)}>
                          Editar
                        </Button>
                        <Button variant="outline" size="control" className="max-md:h-11" carregando={ocupada(d.id)} onClick={() => setPagando(d)}>
                          Paguei
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {q.total > 0 && <Paginacao pagina={paginas.pagina} porPagina={PAGINA_FINANCEIRO} total={q.total} aoMudar={paginas.aoMudar} />}
      {conta && <DialogoDaConta conta={conta === "nova" ? null : conta} onFechar={() => setConta(null)} />}
      {pagando && (
        <DialogoDoPagamentoDaConta
          conta={pagando}
          onFechar={() => setPagando(null)}
          onPagar={(pagoEm) => {
            pagar.mutate({ d: pagando, pagoEm });
            setPagando(null);
          }}
        />
      )}
    </div>
  );
}

function DialogoDoPagamentoDaConta({
  conta,
  onFechar,
  onPagar,
}: {
  conta: Despesa;
  onFechar: () => void;
  onPagar: (pagoEm: string | null) => void;
}) {
  const { hoje } = useFinanceiro();
  const [data, setData] = useState<string | null>(null);
  const futura = !!data && data > hoje;
  return (
    <Dialogo
      titulo="Conta paga"
      descricao={`${conta.descricao} · ${dinheiro(conta.valor)}`}
      onFechar={onFechar}
      sujo={!!data}
      data-financeiro="conta-paga"
      rodape={
        <Button size="field" className="px-5 max-md:h-11" disabled={futura} onClick={() => onPagar(data)}>
          Confirmar
        </Button>
      }
    >
      <AvisoSemResposta escopo={`pagar:${conta.id}`} confira="Confira se o pagamento já aparece antes de registrar de novo." />
      <Campo rotulo="Data do pagamento" erro={futura ? "A data do pagamento não pode ser no futuro." : null}>
        <CampoData value={data ?? hoje} max={hoje} onValueChange={(v) => setData(v === hoje ? null : v)} />
      </Campo>
    </Dialogo>
  );
}

function DialogoDaConta({ conta, onFechar }: { conta: Despesa | null; onFechar: () => void }) {
  const { fonte, hoje, confirmar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const [descricao, setDescricao] = useState(conta?.descricao ?? "");
  const [valor, setValor] = useState<number | null>(conta?.valor ?? null);
  const [vencimento, setVencimento] = useState<string | null>(null);
  const dia = vencimento ?? conta?.vencimento ?? hoje;
  const { enviar: mandar, enviando, erro } = useEnvio<"salvar" | "cancelar">();
  const sujo = descricao !== (conta?.descricao ?? "") || valor !== (conta?.valor ?? null) || !!vencimento;

  async function enviar(qual: "salvar" | "cancelar") {
    const r = await mandar(
      `${qual}-conta:${conta?.id ?? "nova"}`,
      async (chave) => {
        if (qual === "cancelar") await fonte.mudarDespesa(conta!.id, { acao: "cancelar", chave });
        else if (conta)
          await fonte.mudarDespesa(conta.id, { acao: "editar", chave, descricao: descricao.trim(), valor: valor!, vencimento: dia });
        else await fonte.criarDespesa({ chave, descricao: descricao.trim(), valor: valor!, vencimento: dia });
      },
      qual
    );
    if (!r.ok) return;
    void atualizar();
    confirmar(qual === "cancelar" ? "Conta cancelada" : "Conta salva");
    onFechar();
  }

  return (
    <Dialogo
      titulo={conta ? "Editar conta" : "Nova conta"}
      onFechar={onFechar}
      travado={!!enviando}
      sujo={sujo}
      data-financeiro="conta-dialogo"
      rodape={
        <>
          {conta && (
            <Button variant="danger-ghost" size="field" className="px-3 max-md:h-11" carregando={enviando === "cancelar"} onClick={() => void enviar("cancelar")}>
              Cancelar conta
            </Button>
          )}
          <Button
            size="field"
            className="px-5 max-md:h-11"
            carregando={enviando === "salvar"}
            disabled={!descricao.trim() || !valor}
            onClick={() => void enviar("salvar")}
          >
            Salvar
          </Button>
        </>
      }
    >
      {!erro && !enviando && (
        <>
          <AvisoSemResposta escopo={`salvar-conta:${conta?.id ?? "nova"}`} confira="Confira se a conta já aparece antes de salvar de novo." />
          <AvisoSemResposta escopo={`cancelar-conta:${conta?.id ?? "nova"}`} confira="Confira se a conta já saiu antes de cancelar de novo." />
        </>
      )}
      <Campo rotulo="Conta">
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} />
      </Campo>
      <Campo rotulo="Valor (R$)">
        <CampoDeValor valor={valor} aoMudar={setValor} />
      </Campo>
      <Campo rotulo="Vencimento">
        <CampoData value={dia} onValueChange={setVencimento} />
      </Campo>
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
    </Dialogo>
  );
}

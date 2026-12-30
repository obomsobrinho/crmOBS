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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dinheiro } from "@/lib/financeiro";
import { devidaNoPeriodo, type Intervalo } from "@/lib/financeiro-periodo";
import { diaBR, diaMes } from "@/lib/fuso";
import { chavesDoFinanceiro } from "../api/chaves";
import type { Despesa, SituacaoDeDespesa } from "../api/fonte";
import { useAtualizarFinanceiro, useDespesas } from "../hooks/useFinanceiro";
import { BarraDaLista } from "./AReceber";
import { useFinanceiro } from "./contexto";
import { comChave, useEnvio } from "./envio";
import { useFinanceiroNaUrl } from "./na-url";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo, prazo } from "./pecas";
import { AcoesDaLinha, Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela, type Coluna } from "@/components/tabela";

// "Do período" is what the "Contas a pagar" card adds up: the late ones come along in the period of today.
const FILTROS_DAS_CONTAS: [Exclude<SituacaoDeDespesa, "a_pagar"> | null, string][] = [
  [null, "Em aberto"],
  ["no_periodo", "Do período"],
  ["pagas", "Pagas"],
];

const colunasDasContas = (pagas: boolean): Coluna[] => [
  { titulo: "Conta" },
  { titulo: pagas ? "Paga em" : "Vencimento", largura: "w-32" },
  { titulo: "Valor", largura: "w-32", direita: true },
  { titulo: "Ações", largura: "w-44", direita: true, oculto: true },
];

/** The owner's bills, ordered by due date: the late ones of any month stay at the top. */
export default function APagar({ periodo, lado }: { periodo: Intervalo; lado?: React.ReactNode }) {
  const { fonte, leitura, hoje, avisar, limpar, confirmar } = useFinanceiro();
  const { contas, setU, paginas } = useFinanceiroNaUrl(hoje);
  const pagas = contas === "pagas";
  const q = useDespesas(fonte, contas ?? "a_pagar", paginas, contas ? periodo : undefined);
  // A page change dims the rows; another filter or period never shows its rows under this one.
  const recorte = `${contas}:${periodo.de}:${periodo.ate}`;
  const [lido, setLido] = useState(recorte);
  if (!q.isPlaceholderData && lido !== recorte) setLido(recorte);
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
      <BarraDaLista
        lado={lado}
        acao={
          !leitura && (
            <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setConta("nova")}>
              Nova conta
            </Button>
          )
        }
      >
        <Select value={contas ?? "aberto"} onValueChange={(v) => void setU({ contas: v === "aberto" ? null : (v as "no_periodo" | "pagas") })}>
          <SelectTrigger aria-label="Mostrar" className="min-w-40 max-md:h-11">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FILTROS_DAS_CONTAS.map(([valor, rotulo]) => (
              <SelectItem key={rotulo} value={valor ?? "aberto"} className="max-md:h-11">
                {rotulo}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </BarraDaLista>
      {q.isError && !q.itens.length ? (
        <ErroDoBloco frase="Não deu para carregar as contas." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : q.isPending || (q.isPlaceholderData && lido !== recorte) || (!lista.length && q.total > 0) ? (
        <Esqueleto forma="bloco" className="h-40" />
      ) : lista.length === 0 ? (
        <EstadoVazio icone={Receipt} texto={pagas ? "Nenhuma conta paga neste período." : contas ? "Nenhuma conta a pagar neste período." : "Nenhuma conta em aberto."} />
      ) : (
        <Tabela rotulo="A pagar" colunas={leitura ? colunasDasContas(pagas).slice(0, -1) : colunasDasContas(pagas)} esmaecida={q.isPlaceholderData}>
          {lista.map((d) => {
            const atraso = d.pagoEm ? null : prazo(d.vencimento, hoje);
            const data = d.vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(d.vencimento) : diaBR(d.vencimento);
            return (
              <Linha key={d.id} data-financeiro="conta">
                <Celula papel="nome">
                  <NomeDaLinha nome={d.descricao} />
                </Celula>
                <Celula papel="resto" className="text-apoio tabular-nums">
                  {d.pagoEm ? (
                    <span>
                      <span className="@xl:sr-only">Paga em </span>
                      {diaBR(d.pagoEm)}
                    </span>
                  ) : (
                    <>
                      <span className="@xl:block">
                        <span className="@xl:sr-only">{atraso?.atrasada ? "Venceu " : "Vence "}</span>
                        {data}
                      </span>
                      {atraso?.atrasada && (
                        <span className="text-legenda text-danger-ink @max-xl:ml-1.5 @xl:block">
                          <span className="sr-only">Atrasada </span>
                          {atraso.texto.replace("Atrasada ", "")}
                        </span>
                      )}
                    </>
                  )}
                </Celula>
                <Celula papel="valor" className="text-corpo font-bold tabular-nums">
                  {dinheiro(d.valor)}
                </Celula>
                {!leitura && (
                  <Celula papel="acao">
                    <AcoesDaLinha>
                      {d.pagoEm ? (
                        <Button variant="ghost" size="chrome" className="max-md:h-11" carregando={ocupada(d.id)} onClick={() => desfazer.mutate(d)}>
                          Desfazer
                        </Button>
                      ) : (
                        <>
                          <Button variant="ghost" size="chrome" className="max-md:h-11" onClick={() => setConta(d)}>
                            Editar
                          </Button>
                          <Button variant="outline" size="chrome" className="max-md:h-11" carregando={ocupada(d.id)} onClick={() => setPagando(d)}>
                            Paguei
                          </Button>
                        </>
                      )}
                    </AcoesDaLinha>
                  </Celula>
                )}
              </Linha>
            );
          })}
        </Tabela>
      )}
      <RodapeDaLista total={q.total} paginas={paginas} />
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

"use client";

import { useState } from "react";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Input } from "@/components/ui/input";
import { dinheiro, valorNoCampo } from "@/lib/financeiro";
import { diaBR } from "@/lib/fuso";
import { useFimDaLista } from "@/lib/use-fim-da-lista";
import { cn } from "@/lib/utils";
import type { Despesa } from "../api/fonte";
import { useAtualizarFinanceiro, useDespesas, usePagarDespesa } from "../hooks/useFinanceiro";
import { fraseDoErro, useFinanceiro } from "./contexto";
import { useFinanceiroNaUrl } from "./na-url";
import { Campo, CampoDeValor, Dialogo, centavosDe, prazo, useChave } from "./pecas";

/** The owner's bills, ordered by due date: the late ones of any month stay at the top. */
export default function APagar() {
  const { fonte, leitura, hoje, avisar, limpar } = useFinanceiro();
  const { contas, setU } = useFinanceiroNaUrl();
  const pagas = contas === "pagas";
  const q = useDespesas(fonte, pagas ? "pagas" : "a_pagar", true);
  const atualizar = useAtualizarFinanceiro();
  const pagar = usePagarDespesa(fonte, avisar);
  const [conta, setConta] = useState<Despesa | "nova" | null>(null);
  const temMais = !!q.hasNextPage;
  const fim = useFimDaLista(temMais, q.isFetchingNextPage, () => void q.fetchNextPage());

  async function desfazer(d: Despesa) {
    limpar();
    try {
      await fonte.mudarDespesa(d.id, { acao: "desfazer", chave: crypto.randomUUID() });
      await atualizar();
    } catch (e) {
      avisar(e);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5" role="group" aria-label="Filtro">
          <Button variant="alternavel" size="chip" className="max-md:h-11" aria-pressed={!pagas} onClick={() => void setU({ contas: null })}>
            A pagar
          </Button>
          <Button variant="alternavel" size="chip" className="max-md:h-11" aria-pressed={pagas} onClick={() => void setU({ contas: "pagas" })}>
            Pagas
          </Button>
        </div>
        {!leitura && (
          <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setConta("nova")}>
            Nova conta
          </Button>
        )}
      </div>
      {q.isError ? (
        <ErroDoBloco frase="Não deu para carregar as contas." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : q.isPending ? (
        <Esqueleto forma="bloco" className="h-40" />
      ) : q.itens.length === 0 ? (
        <EstadoVazio icone={Receipt} texto={pagas ? "Nenhuma conta paga ainda." : "Nenhuma conta em aberto."} />
      ) : (
        <ul className="flex flex-col gap-2" data-financeiro="lista">
          {q.itens.map((d) => {
            const quando = d.pagoEm ? { atrasada: false, texto: `Paga em ${diaBR(d.pagoEm)}` } : prazo(d.vencimento, hoje);
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line-soft px-3 py-2.5" data-financeiro="conta">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-corpo font-semibold">{d.descricao}</p>
                  <p className={cn("text-legenda", quando.atrasada ? "text-danger-ink" : "text-ink-2")}>{quando.texto}</p>
                </div>
                <span className="text-corpo font-semibold tabular-nums">{dinheiro(d.valor)}</span>
                {!leitura && (
                  <div className="flex gap-1.5">
                    {d.pagoEm ? (
                      <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => void desfazer(d)}>
                        Desfazer pagamento
                      </Button>
                    ) : (
                      <>
                        <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => setConta(d)}>
                          Editar
                        </Button>
                        <Button variant="outline" size="control" className="max-md:h-11" onClick={() => pagar.mutate(d.id)}>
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
      {temMais && <div ref={fim} className="h-6" aria-hidden />}
      {conta && <DialogoDaConta conta={conta === "nova" ? null : conta} onFechar={() => setConta(null)} />}
    </div>
  );
}

function DialogoDaConta({ conta, onFechar }: { conta: Despesa | null; onFechar: () => void }) {
  const { fonte, hoje } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const chave = useChave();
  const chaveDoCancelamento = useChave();
  const [descricao, setDescricao] = useState(conta?.descricao ?? "");
  const [valor, setValor] = useState(conta ? valorNoCampo(conta.valor) : "");
  const [vencimento, setVencimento] = useState(conta?.vencimento ?? hoje);
  const [enviando, setEnviando] = useState<"salvar" | "cancelar" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const centavos = centavosDe(valor);

  async function enviar(qual: "salvar" | "cancelar") {
    setEnviando(qual);
    setErro(null);
    try {
      if (qual === "cancelar") await fonte.mudarDespesa(conta!.id, { acao: "cancelar", chave: chaveDoCancelamento });
      else if (conta)
        await fonte.mudarDespesa(conta.id, { acao: "editar", chave, descricao: descricao.trim(), valor: centavos!, vencimento });
      else await fonte.criarDespesa({ chave, descricao: descricao.trim(), valor: centavos!, vencimento });
      void atualizar();
      onFechar();
    } catch (e) {
      setErro(fraseDoErro(e));
      setEnviando(null);
    }
  }

  return (
    <Dialogo
      titulo={conta ? "Editar conta" : "Nova conta"}
      onFechar={onFechar}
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
            disabled={!descricao.trim() || !centavos}
            onClick={() => void enviar("salvar")}
          >
            Salvar
          </Button>
        </>
      }
    >
      <Campo rotulo="Conta">
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} />
      </Campo>
      <Campo rotulo="Valor (R$)">
        <CampoDeValor valor={valor} aoMudar={setValor} />
      </Campo>
      <Campo rotulo="Vencimento">
        <CampoData value={vencimento} onValueChange={setVencimento} />
      </Campo>
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
    </Dialogo>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { Input } from "@/components/ui/input";
import {
  PARCELAS_MAXIMO,
  diferencaDaSoma,
  dinheiro,
  planoDeParcelas,
  somarMeses,
  valorDoExito,
} from "@/lib/financeiro";
import { useAtualizarFinanceiro } from "../hooks/useFinanceiro";
import { fraseDoErro, useFinanceiro } from "./contexto";
import { Campo, CampoDeValor, Dialogo, useChave } from "./pecas";

export type AcaoDaCobranca =
  | { tipo: "estornar"; recebimentoId: string; valor: number }
  | { tipo: "descontar"; saldo: number }
  | { tipo: "cancelar" }
  | { tipo: "renegociar"; aberto: number }
  | { tipo: "exito"; percentual: number }
  | { tipo: "sem_exito" };

const TITULO: Record<AcaoDaCobranca["tipo"], string> = {
  estornar: "Desfazer pagamento",
  descontar: "Desconto no total",
  cancelar: "Cancelar cobrança",
  renegociar: "Dividir de novo o que falta",
  exito: "Definir êxito",
  sem_exito: "Encerrar sem êxito",
};

/** The dialogs of a card of the customer sheet. Each waits for the answer: the server computes the rows. */
export default function AcoesDaCobranca({
  cobrancaId,
  acao,
  onFechar,
}: {
  cobrancaId: number;
  acao: AcaoDaCobranca;
  onFechar: () => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const chave = useChave();
  const [motivo, setMotivo] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [data, setData] = useState(somarMeses(hoje, 1));
  const [quantidade, setQuantidade] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const comMotivo = acao.tipo === "estornar" || acao.tipo === "descontar" || acao.tipo === "cancelar";
  const n = Number(quantidade);
  const novas =
    acao.tipo === "renegociar" && Number.isInteger(n) && n >= 1 && n <= PARCELAS_MAXIMO
      ? planoDeParcelas({ total: acao.aberto, vezes: n, primeiroVencimento: data })
      : null;
  const [edicao, setEdicao] = useState<{ base: string; linhas: { vencimento: string; valor: number | null }[] } | null>(null);
  const base = `${n}|${data}`;
  const linhas = novas
    ? edicao?.base === base
      ? edicao.linhas
      : novas.map((p): { vencimento: string; valor: number | null } => ({ vencimento: p.vencimento, valor: p.valor }))
    : null;
  const diferenca =
    acao.tipo === "renegociar" && linhas
      ? diferencaDaSoma(acao.aberto, linhas.map((l) => ({ valor: l.valor ?? 0 })))
      : 0;

  const falta =
    (comMotivo && !motivo.trim()) ||
    (acao.tipo === "descontar" && (!valor || valor > acao.saldo)) ||
    (acao.tipo === "exito" && !valor) ||
    (acao.tipo === "renegociar" && (!linhas || diferenca !== 0 || linhas.some((l) => !l.valor)));

  async function confirmar() {
    setEnviando(true);
    setErro(null);
    try {
      if (acao.tipo === "estornar") await fonte.estornar(cobrancaId, { chave, recebimentoId: acao.recebimentoId, motivo: motivo.trim() });
      else if (acao.tipo === "descontar")
        await fonte.descontar(cobrancaId, { chave, valor: valor!, motivo: motivo.trim() });
      else if (acao.tipo === "cancelar") await fonte.cancelar(cobrancaId, { chave, motivo: motivo.trim() });
      else if (acao.tipo === "renegociar")
        await fonte.renegociar(cobrancaId, {
          chave,
          parcelas: linhas!.map((l) => ({ vencimento: l.vencimento, valor: l.valor! })),
        });
      else if (acao.tipo === "exito") await fonte.definirExito(cobrancaId, { chave, base: valor, vencimento: data });
      else await fonte.definirExito(cobrancaId, { chave, base: null });
      void atualizar();
      onFechar();
    } catch (e) {
      setErro(fraseDoErro(e));
      setEnviando(false);
    }
  }

  return (
    <Dialogo
      titulo={TITULO[acao.tipo]}
      onFechar={onFechar}
      data-financeiro={`acao-${acao.tipo}`}
      rodape={
        <Button
          variant={acao.tipo === "cancelar" || acao.tipo === "estornar" ? "danger" : "brand"}
          size="field"
          className="px-4 max-md:h-11"
          carregando={enviando}
          disabled={falta}
          onClick={() => void confirmar()}
        >
          {acao.tipo === "exito" ? "Salvar" : TITULO[acao.tipo]}
        </Button>
      }
    >
      {acao.tipo === "estornar" && (
        <p className="text-apoio text-ink-2">
          O recebimento de {dinheiro(acao.valor)} é desfeito e o valor volta a ficar em aberto. Ele continua no histórico.
        </p>
      )}
      {acao.tipo === "cancelar" && <p className="text-apoio text-ink-2">A cobrança sai das listas e dos totais, com o motivo registrado.</p>}
      {acao.tipo === "sem_exito" && <p className="text-apoio text-ink-2">Nada é cobrado pelo êxito. Dá para definir depois, se mudar.</p>}
      {acao.tipo === "descontar" && <p className="text-apoio text-ink-2">Falta {dinheiro(acao.saldo)}. O desconto sai das últimas parcelas.</p>}
      {acao.tipo === "descontar" && (
        <Campo rotulo="Desconto (R$)" erro={valor && valor > acao.saldo ? `O desconto passa do que falta: ${dinheiro(acao.saldo)}.` : null}>
          <CampoDeValor valor={valor} aoMudar={setValor} />
        </Campo>
      )}
      {acao.tipo === "exito" && (
        <>
          <Campo rotulo="Valor obtido (R$)">
            <CampoDeValor valor={valor} aoMudar={setValor} />
          </Campo>
          {!!valor && (
            <p className="text-corpo" data-financeiro="exito-calculado">
              {String(acao.percentual).replace(".", ",")}% = <strong className="tabular-nums">{dinheiro(valorDoExito(valor, acao.percentual))}</strong>
            </p>
          )}
          <Campo rotulo="Vencimento">
            <CampoData value={data} onValueChange={setData} />
          </Campo>
        </>
      )}
      {acao.tipo === "renegociar" && (
        <>
          <p className="text-apoio text-ink-2">Em aberto: {dinheiro(acao.aberto)}. As parcelas novas precisam somar esse valor.</p>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Em quantas vezes">
              <Input inputMode="numeric" value={quantidade} onChange={(e) => setQuantidade(e.target.value.replace(/\D/g, ""))} maxLength={2} />
            </Campo>
            <Campo rotulo="Primeiro vencimento">
              <CampoData value={data} onValueChange={setData} />
            </Campo>
          </div>
          {linhas?.map((l, i) => {
            const mudar = (p: Partial<(typeof linhas)[number]>) => setEdicao({ base, linhas: linhas.map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return (
              <div key={i} className="grid grid-cols-[72px_1fr_1fr] items-center gap-2">
                <span className="text-apoio">{i + 1} de {linhas.length}</span>
                <CampoData value={l.vencimento} onValueChange={(v) => mudar({ vencimento: v })} aria-label={`Vencimento ${i + 1}`} />
                <CampoDeValor valor={l.valor} aoMudar={(v) => mudar({ valor: v })} aria-label={`Valor ${i + 1}`} />
              </div>
            );
          })}
          {diferenca !== 0 && (
            <p role="alert" className="text-apoio text-danger-ink">
              A soma não fecha: {diferenca > 0 ? "faltam" : "sobram"} {dinheiro(Math.abs(diferenca))}.
            </p>
          )}
        </>
      )}
      {comMotivo && (
        <Campo rotulo="Motivo">
          <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
        </Campo>
      )}
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
    </Dialogo>
  );
}

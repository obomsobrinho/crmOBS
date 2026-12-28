"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { CampoData } from "@/components/ui/campo-data";
import { Input } from "@/components/ui/input";
import {
  MESES_MAXIMO,
  PARCELAS_MAXIMO,
  diferencaDaSoma,
  dinheiro,
  percentualValido,
  planoDeParcelas,
  somarMeses,
  valorNoCampo,
  type ParcelaNova,
} from "@/lib/financeiro";
import { prettyPhone } from "@/lib/format";
import { useDebounce } from "@/lib/use-debounce";
import { chavesDoFinanceiro } from "../api/chaves";
import { useAtualizarFinanceiro } from "../hooks/useFinanceiro";
import { fraseDoErro, useFinanceiro } from "./contexto";
import { Campo, CampoDeValor, Dialogo, centavosDe, useChave } from "./pecas";

export interface InicioDaCobranca {
  /** Fixed contact (contact card, appointment). Absent: the dialog searches. */
  contato?: { phone: string; nome: string | null };
  agendamentoId?: number;
  descricao?: string;
  /** Suggested price of the service, in cents. */
  valor?: number | null;
}

type Editada = { vencimento: string; valor: string };

export default function NovaCobranca({
  inicio = {},
  onFechar,
  onSalvar,
}: {
  inicio?: InicioDaCobranca;
  onFechar: () => void;
  /** `receber` = "Salvar e receber". */
  onSalvar?: (cobrancaId: number, receber: boolean) => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const chave = useChave();
  const [contato, setContato] = useState(inicio.contato ?? null);
  const [descricao, setDescricao] = useState(inicio.descricao ?? "");
  const [referencia, setReferencia] = useState("");
  const [total, setTotal] = useState(inicio.valor ? valorNoCampo(inicio.valor) : "");
  const [vencimento, setVencimento] = useState(hoje);
  const [parcelado, setParcelado] = useState(false);
  const [mensal, setMensal] = useState(false);
  const [exito, setExito] = useState(false);
  const [entrada, setEntrada] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [dataDaEntrada, setDataDaEntrada] = useState(hoje);
  const [primeiro, setPrimeiro] = useState(somarMeses(hoje, 1));
  const [valorMensal, setValorMensal] = useState("");
  const [primeiroMensal, setPrimeiroMensal] = useState(hoje);
  const [meses, setMeses] = useState("");
  const [percentual, setPercentual] = useState("");
  // Values and dates edited in the preview; any change of what generates it starts over.
  const [edicao, setEdicao] = useState<{ base: string; linhas: Editada[] } | null>(null);
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState<"salvar" | "receber" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const totalC = centavosDe(total);
  const entradaC = centavosDe(entrada) ?? 0;
  const n = Number(quantidade);
  const gerado =
    parcelado && totalC && Number.isInteger(n) && n >= 1 && n <= PARCELAS_MAXIMO
      ? planoDeParcelas({
          total: totalC,
          entrada: entradaC,
          vencimentoDaEntrada: dataDaEntrada,
          quantidade: n,
          primeiroVencimento: primeiro,
        })
      : null;
  const base = `${totalC}|${entradaC}|${n}|${dataDaEntrada}|${primeiro}`;
  const editadas = edicao?.base === base ? edicao.linhas : null;
  const linhas: ParcelaNova[] | null = gerado
    ? gerado.map((l, i) => ({
        tipo: l.tipo,
        vencimento: editadas?.[i]?.vencimento ?? l.vencimento,
        valor: editadas ? (centavosDe(editadas[i].valor) ?? 0) : l.valor,
      }))
    : null;
  const diferenca = linhas && totalC ? diferencaDaSoma(totalC, linhas) : 0;

  const unica: ParcelaNova[] = !parcelado && totalC ? [{ tipo: "unica", vencimento, valor: totalC }] : [];
  const parcelasDoEnvio = parcelado ? (linhas ?? []) : unica;
  const mensalC = centavosDe(valorMensal);
  const mesesN = meses.trim() === "" ? null : Number(meses);
  const percentualN = Number(percentual.replace(",", "."));

  function problema(): string | null {
    if (!contato) return "Escolha o contato.";
    if (!descricao.trim()) return "Escreva o que foi feito ou combinado.";
    if (parcelado && !totalC) return "Informe o valor total.";
    if (parcelado && !linhas) return `Informe de 1 a ${PARCELAS_MAXIMO} parcelas e uma entrada menor que o total.`;
    if (linhas?.some((l) => l.valor <= 0)) return "Nenhuma parcela pode ser zero.";
    if (diferenca !== 0) return "A soma das parcelas precisa ser igual ao total.";
    if (mensal && !mensalC) return "Informe o valor da mensalidade.";
    if (mensal && mesesN !== null && !(Number.isInteger(mesesN) && mesesN >= 1 && mesesN <= MESES_MAXIMO))
      return `Os meses vão de 1 a ${MESES_MAXIMO}, ou deixe vazio para não ter fim.`;
    if (exito && !percentualValido(percentualN)) return "O percentual vai de 0,01 a 100, com até duas casas.";
    if (!parcelasDoEnvio.length && !mensal && !exito) return "Informe o valor da cobrança.";
    return null;
  }

  async function salvar(receber: boolean) {
    setTentou(true);
    if (problema()) return;
    setEnviando(receber ? "receber" : "salvar");
    setErro(null);
    try {
      const r = await fonte.criar({
        chave,
        ...(inicio.agendamentoId ? { agendamentoId: inicio.agendamentoId } : { phone: contato!.phone }),
        descricao: descricao.trim(),
        referencia: referencia.trim() || null,
        ...(parcelado ? { total: totalC! } : {}),
        parcelas: parcelasDoEnvio,
        mensal: mensal ? { valor: mensalC!, primeiroVencimento: primeiroMensal, meses: mesesN } : null,
        exitoPercentual: exito ? percentualN : null,
      });
      void atualizar();
      onFechar();
      onSalvar?.(r.cobrancaId, receber);
    } catch (e) {
      setErro(fraseDoErro(e));
      setEnviando(null);
    }
  }

  const temValor = parcelasDoEnvio.length > 0 || mensal;
  const mostrado = erro ?? (tentou ? problema() : null);

  return (
    <Dialogo
      titulo="Nova cobrança"
      onFechar={onFechar}
      data-financeiro="nova"
      rodape={
        <>
          <Button
            variant={temValor ? "outline" : "brand"}
            size="field"
            className="px-4 max-md:h-11"
            carregando={enviando === "salvar"}
            onClick={() => void salvar(false)}
          >
            Salvar
          </Button>
          {temValor && (
            <Button size="field" className="px-4 max-md:h-11" carregando={enviando === "receber"} onClick={() => void salvar(true)}>
              Salvar e receber
            </Button>
          )}
        </>
      }
    >
      {inicio.contato ? (
        <p className="text-corpo font-semibold" data-financeiro="contato">
          {inicio.contato.nome || prettyPhone(inicio.contato.phone)}
        </p>
      ) : (
        <EscolherContato escolhido={contato} onEscolher={setContato} />
      )}
      <Campo rotulo="O que foi feito ou combinado">
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} />
      </Campo>
      <Campo rotulo="Referência (opcional)">
        <Input value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={80} />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo={parcelado ? "Valor total (R$)" : "Valor (R$)"}>
          <CampoDeValor valor={total} aoMudar={setTotal} />
        </Campo>
        {!parcelado && (
          <Campo rotulo="Vencimento">
            <CampoData value={vencimento} onValueChange={setVencimento} />
          </Campo>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Forma de cobrança">
        {(
          [
            ["Parcelado", parcelado, setParcelado],
            ["Mensal", mensal, setMensal],
            ["Percentual no êxito", exito, setExito],
          ] as const
        ).map(([rotulo, ligado, ligar]) => (
          <Button key={rotulo} variant="alternavel" size="chip" className="max-md:h-11" aria-pressed={ligado} onClick={() => ligar(!ligado)}>
            {rotulo}
          </Button>
        ))}
      </div>

      {parcelado && (
        <section className="flex flex-col gap-3 rounded-lg border border-line-soft bg-bloco p-3" data-financeiro="parcelado">
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Entrada (R$)">
              <CampoDeValor valor={entrada} aoMudar={setEntrada} />
            </Campo>
            <Campo rotulo="Quantas parcelas">
              <Input inputMode="numeric" value={quantidade} onChange={(e) => setQuantidade(e.target.value.replace(/\D/g, ""))} maxLength={2} />
            </Campo>
            {entradaC > 0 && (
              <Campo rotulo="Data da entrada">
                <CampoData value={dataDaEntrada} onValueChange={setDataDaEntrada} />
              </Campo>
            )}
            <Campo rotulo="Primeira parcela">
              <CampoData value={primeiro} onValueChange={setPrimeiro} />
            </Campo>
          </div>
          {linhas && (
            <ul className="flex flex-col gap-1.5" data-financeiro="previa">
              {linhas.map((l, i) => {
                const semEntrada = linhas[0].tipo === "entrada" ? i : i + 1;
                const rotulo = l.tipo === "entrada" ? "Entrada" : `Parcela ${semEntrada}`;
                const atual = editadas ?? gerado!.map((g) => ({ vencimento: g.vencimento, valor: valorNoCampo(g.valor) }));
                const mudar = (p: Partial<Editada>) =>
                  setEdicao({ base, linhas: atual.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return (
                  <li key={i} className="grid grid-cols-[84px_1fr_1fr] items-center gap-2">
                    <span className="text-apoio">{rotulo}</span>
                    <CampoData value={l.vencimento} onValueChange={(v) => mudar({ vencimento: v })} aria-label={`Vencimento, ${rotulo}`} />
                    <CampoDeValor valor={atual[i].valor} aoMudar={(v) => mudar({ valor: v })} aria-label={`Valor, ${rotulo}`} />
                  </li>
                );
              })}
            </ul>
          )}
          {linhas && diferenca !== 0 && (
            <p role="alert" className="text-apoio text-danger-ink" data-financeiro="soma">
              A soma não fecha: {diferenca > 0 ? "faltam" : "sobram"} {dinheiro(Math.abs(diferenca))}.
            </p>
          )}
        </section>
      )}

      {mensal && (
        <section className="grid grid-cols-2 gap-3 rounded-lg border border-line-soft bg-bloco p-3" data-financeiro="mensal">
          <Campo rotulo="Mensalidade (R$)">
            <CampoDeValor valor={valorMensal} aoMudar={setValorMensal} />
          </Campo>
          <Campo rotulo="Primeiro vencimento">
            <CampoData value={primeiroMensal} onValueChange={setPrimeiroMensal} />
          </Campo>
          <Campo rotulo="Quantos meses (opcional)">
            <Input inputMode="numeric" placeholder="Sem fim" value={meses} onChange={(e) => setMeses(e.target.value.replace(/\D/g, ""))} maxLength={3} />
          </Campo>
        </section>
      )}

      {exito && (
        <section className="rounded-lg border border-line-soft bg-bloco p-3" data-financeiro="exito">
          <Campo rotulo="Percentual no êxito (%)">
            <Input inputMode="decimal" value={percentual} onChange={(e) => setPercentual(e.target.value.replace(/[^\d,.]/g, ""))} maxLength={6} />
          </Campo>
          <p className="mt-1 text-legenda text-ink-3">Não entra nos totais até você definir o valor obtido.</p>
        </section>
      )}

      {mostrado && (
        <p role="alert" className="text-apoio text-danger-ink">
          {mostrado}
        </p>
      )}
    </Dialogo>
  );
}

/** Server search by name or phone (debounced, 8 results), never the whole list. */
function EscolherContato({
  escolhido,
  onEscolher,
}: {
  escolhido: { phone: string; nome: string | null } | null;
  onEscolher: (c: { phone: string; nome: string | null } | null) => void;
}) {
  const { buscarContatos } = useFinanceiro();
  const [busca, setBusca] = useState("");
  const q = useDebounce(busca.trim(), 300);
  const resultado = useQuery({
    queryKey: chavesDoFinanceiro.buscaDeContato(q),
    queryFn: () => buscarContatos(q),
    enabled: q.length >= 2 && !escolhido,
  });
  if (escolhido) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bloco px-3 py-2" data-financeiro="contato">
        <span className="min-w-0 truncate text-corpo font-semibold">{escolhido.nome || prettyPhone(escolhido.phone)}</span>
        <Button variant="link" size="link" onClick={() => onEscolher(null)}>
          Trocar
        </Button>
      </div>
    );
  }
  return (
    <div>
      <CampoBusca valor={busca} aoMudar={setBusca} placeholder="Buscar contato por nome ou telefone" rotulo="Buscar contato" className="max-md:h-11" />
      {q.length >= 2 && (
        <div className="mt-1.5 rounded-lg border border-line">
          {resultado.isPending ? (
            <p className="px-3 py-2 text-legenda text-ink-3">Buscando…</p>
          ) : (resultado.data ?? []).length === 0 ? (
            <p className="px-3 py-2 text-legenda text-ink-3">Nenhum contato encontrado.</p>
          ) : (
            resultado.data!.map((c) => (
              <Button key={c.phone} variant="linha" size="linha" className="w-full min-h-11" onClick={() => onEscolher(c)}>
                <span className="min-w-0 flex-1 truncate">{c.nome || prettyPhone(c.phone)}</span>
                <span className="shrink-0 text-legenda text-ink-3">{prettyPhone(c.phone)}</span>
              </Button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

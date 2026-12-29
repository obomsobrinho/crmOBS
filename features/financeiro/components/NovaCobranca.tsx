"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { CampoData } from "@/components/ui/campo-data";
import { Input } from "@/components/ui/input";
import {
  ITENS_MAXIMO,
  PARCELAS_MAXIMO,
  diferencaDaSoma,
  dinheiro,
  percentualValido,
  planoDeParcelas,
  somarMeses,
  totalDosItens,
  type ParcelaNova,
} from "@/lib/financeiro";
import { prettyPhone } from "@/lib/format";
import { useDebounce } from "@/lib/use-debounce";
import { cn } from "@/lib/utils";
import { chavesDoFinanceiro } from "../api/chaves";
import type { Lancamento } from "../api/fonte";
import { useAtualizarFinanceiro } from "../hooks/useFinanceiro";
import ComoFoiPago, { CampoDeVezes, meioNoEnvio, useMeioDoPagamento } from "./ComoFoiPago";
import { useFinanceiro } from "./contexto";
import { jaRegistrado, semResposta, useEnvio } from "./envio";
import LinhasDoPlano from "./LinhasDoPlano";
import NomeDoServico from "./NomeDoServico";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo, nomeNaTela } from "./pecas";
import { usePlanoEditavel } from "./plano";

export interface InicioDaCobranca {
  /** Fixed contact (contact card, appointment). Absent: the dialog searches. */
  contato?: { phone: string; nome: string | null };
  agendamentoId?: number;
  /** The service of the appointment and its suggested price (cents). */
  item?: { nome: string; valor: number | null };
}

/** Still to be received, or already received: then the payment is recorded together, in the same write. */
type Situacao = "a_receber" | "recebido";
const SITUACOES: [Situacao, string][] = [
  ["a_receber", "A receber"],
  ["recebido", "Já recebido"],
];

/** `sugerido` = the price filled by picking from the list, replaced by the next pick. */
type Item = { id: number; nome: string; valor: number | null; sugerido: number | null };

const SEM_VALOR = "Digite o valor (0,00 para cortesia)";

/** What "Corrigir" fills the form with: what is charged today, in the installments it has today. */
function doLancamento(c: Lancamento) {
  const partes = c.parcelas
    .filter((p) => p.tipo === "parte" && !p.canceladaEm)
    .map((p) => ({ vencimento: p.vencimento, valor: p.valor - p.desconto - p.renegociado }))
    .filter((p) => p.valor > 0);
  const desconto = Math.max(0, c.valorBruto - totalDosItens(partes));
  return {
    itens: c.itens.map((i, id) => ({ id, nome: i.nome, valor: i.valor, sugerido: null })),
    partes,
    desconto: desconto || null,
  };
}

export default function NovaCobranca({
  inicio = {},
  corrigir,
  onFechar,
  onSalvar,
}: {
  inicio?: InicioDaCobranca;
  /** "Corrigir" (owner): the contact stays, saving replaces this charge. */
  corrigir?: Lancamento;
  onFechar: () => void;
  onSalvar?: (cobrancaId: number) => void;
}) {
  const { fonte, hoje, dono, confirmar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const [antigo] = useState(() => (corrigir ? doLancamento(corrigir) : null));
  const proximoItem = useRef(antigo?.itens.length ?? 1);
  const [contato, setContato] = useState(inicio.contato ?? null);
  const [itens, setItens] = useState<Item[]>(
    () => antigo?.itens ?? [{ id: 0, nome: inicio.item?.nome ?? "", valor: inicio.item?.valor ?? null, sugerido: inicio.item?.valor ?? null }]
  );
  const [desconto, setDesconto] = useState<number | null>(antigo?.desconto ?? null);
  const [motivo, setMotivo] = useState(corrigir?.descontoMotivo ?? "");
  const [situacao, setSituacao] = useState<Situacao>("a_receber");
  const recebido = situacao === "recebido";
  // A receber: in how many installments. The dates live in the plan (`plano.ts`), these are the first ones.
  const [vencimento] = useState(antigo?.partes[0]?.vencimento ?? hoje);
  const [vezes, setVezes] = useState(Math.max(1, antigo?.partes.length ?? 1));
  // Já recebido: undefined follows the total; less than it leaves the rest to receive.
  const { meio, cru: meioTocado, setMeio } = useMeioDoPagamento();
  const [valorDado, setValorDado] = useState<number | null | undefined>(undefined);
  const [vencimentoDoResto] = useState(somarMeses(hoje, 1));
  const [vezesDoResto, setVezesDoResto] = useState(1);
  const [mais, setMais] = useState(!!corrigir?.referencia || !!corrigir?.exitoPercentual);
  const [referencia, setReferencia] = useState(corrigir?.referencia ?? "");
  const [percentual, setPercentual] = useState(
    corrigir?.exitoPercentual ? String(corrigir.exitoPercentual).replace(".", ",") : ""
  );
  const [tentou, setTentou] = useState(false);
  // Set when a changed retry found the previous one already recorded: saving again is another charge.
  const [anterior, setAnterior] = useState<string | null>(null);
  const { enviar, enviando, erro } = useEnvio();

  const bruto = totalDosItens(itens.map((i) => ({ valor: i.valor ?? 0 })));
  const total = bruto - (desconto ?? 0);
  const valorPago = valorDado === undefined ? Math.max(0, total) : valorDado;
  const resto = recebido && !!valorPago && valorPago < total ? total - valorPago : 0;
  const planoDoTotal = usePlanoEditavel(
    total > 0 && vezes > 1 ? planoDeParcelas({ total, vezes, primeiroVencimento: vencimento }) : null,
    `${total}|${vezes}`,
    0,
    antigo && antigo.partes.length > 1 ? antigo.partes : undefined
  );
  const planoDoResto = usePlanoEditavel(
    resto > 0 && vezesDoResto > 1 ? planoDeParcelas({ total: resto, vezes: vezesDoResto, primeiroVencimento: vencimentoDoResto }) : null,
    `${resto}|${vezesDoResto}`,
    0
  );
  const plano = recebido ? planoDoResto : planoDoTotal;
  const linhas = plano.linhas;
  const aDividir = recebido ? resto : total;
  const emVezes = aDividir > 0 ? (recebido ? vezesDoResto : vezes) : 1;
  const diferenca = linhas ? diferencaDaSoma(aDividir, linhas.map((l) => ({ valor: l.valor ?? 0 }))) : 0;
  const divididas: ParcelaNova[] = (linhas ?? []).map((l) => ({ vencimento: l.vencimento, valor: l.valor ?? 0 }));
  const pagoEm = meio.data ?? hoje;
  const vencimentoUnico = plano.primeira ?? (recebido ? vencimentoDoResto : vencimento);
  const parcelas: ParcelaNova[] =
    total <= 0
      ? []
      : !recebido
        ? emVezes > 1
          ? divididas
          : [{ vencimento: vencimentoUnico, valor: total }]
        : emVezes > 1
          ? // The part already received is the first installment, and the payment falls on it.
            [{ vencimento: pagoEm, valor: valorPago ?? 0 }, ...divididas]
          : // Received in full, it was due the day it was paid.
            [{ vencimento: resto ? vencimentoUnico : pagoEm, valor: total }];
  const pagando = !corrigir && recebido && total > 0;
  const percentualN = Number(percentual.replace(",", "."));
  const comExito = percentual.trim() !== "";
  const nomeados = itens.every((i) => i.nome.trim());
  // An empty value is not zero: a courtesy is typed (0,00) or comes from a full discount.
  // With a success percentage the fixed value may stay empty: it is zero.
  const semValor = !comExito && itens.some((i) => i.nome.trim() && i.valor === null);
  const cortesia = total === 0 && !comExito && nomeados && !semValor;

  // Anything the person changed since the dialog opened.
  const agora = JSON.stringify([
    inicio.contato ? null : contato,
    itens.map((i) => [i.nome, i.valor]),
    desconto, motivo, situacao, vezes, referencia, percentual, planoDoTotal.editado,
    meioTocado, valorDado ?? null, vezesDoResto, planoDoResto.editado,
  ]);
  const [inicial] = useState(agora);

  function problema(): string | null {
    if (!corrigir && !contato) return "Escolha o contato.";
    if (!nomeados) return "Escreva o nome do serviço.";
    if (semValor) return SEM_VALOR;
    if (total < 0) return "O desconto passa do valor dos serviços.";
    if (comExito && !percentualValido(percentualN)) return "O percentual vai de 0,01 a 100, com até duas casas.";
    if (emVezes > 1 && !linhas) return `O valor é pequeno para dividir em ${emVezes} vezes.`;
    if (linhas?.some((l) => !l.valor)) return "Nenhuma parcela pode ser zero.";
    if (diferenca !== 0) return recebido ? "A soma das parcelas precisa ser igual ao que falta." : "A soma das parcelas precisa ser igual ao total.";
    if (recebido && !cortesia && total === 0) return "Para lançar como recebido, informe o valor.";
    if (pagando) {
      if (!valorPago) return "Informe o valor recebido.";
      if (valorPago > total) return "O valor recebido passa do total.";
      if (!meio.forma) return "Escolha a forma de pagamento.";
      if (meio.data && meio.data > hoje) return "A data do pagamento não pode ser no futuro.";
      if (resto && parcelas.some((p) => p.vencimento < pagoEm)) return "O que falta não pode vencer antes da data do pagamento.";
    }
    return null;
  }

  async function salvar() {
    setTentou(true);
    if (problema()) return;
    const corpo = {
      itens: itens.map((i) => ({ nome: i.nome.trim(), valor: i.valor ?? 0 })),
      desconto: desconto ?? 0,
      descontoMotivo: desconto ? motivo.trim() || null : null,
      referencia: referencia.trim() || null,
      parcelas,
      exitoPercentual: comExito ? percentualN : null,
    };
    const r = await enviar(
      escopoDoEnvio,
      (chave) =>
        corrigir
          ? fonte.corrigir(corrigir.id, { chave, ...corpo })
          : fonte.criar({
              chave,
              ...(inicio.agendamentoId ? { agendamentoId: inicio.agendamentoId } : { phone: contato!.phone }),
              ...corpo,
              ...(pagando && meio.forma && valorPago ? { pagamento: { valor: valorPago, ...meioNoEnvio({ ...meio, forma: meio.forma }) } } : {}),
            })
    );
    if (!r.ok) {
      // Unknown outcome: nothing is reread, so a charge being corrected does not leave under the dialog.
      if (semResposta(r.erro)) return;
      if (jaRegistrado(r.erro)) {
        const phone = corrigir ? corrigir.phone : contato?.phone;
        const resumo = phone ? await fonte.resumoDoContato(phone).catch(() => null) : null;
        const saldo = resumo ? ` Em aberto agora: ${dinheiro(resumo.saldo)}.` : "";
        if (corrigir) {
          confirmar(`A correção anterior já tinha sido registrada. O que mudou agora não foi salvo.${saldo}`);
          onFechar();
        } else setAnterior(`A cobrança anterior já tinha sido registrada. O que mudou agora não foi salvo.${saldo}${pagando ? " Antes de lançar um pagamento, confira na ficha se ele já está lá." : ""} Salve de novo só se for outra cobrança.`);
      }
      void atualizar();
      return;
    }
    void atualizar();
    setAnterior(null);
    confirmar(
      corrigir
        ? "Cobrança corrigida"
        : cortesia
          ? "Cortesia salva"
          : pagando && valorPago
            ? `Cobrança salva e pagamento de ${dinheiro(valorPago)} registrado`
            : "Cobrança salva"
    );
    onFechar();
    onSalvar?.(r.valor.cobrancaId);
  }

  const mudarItem = (id: number, p: Partial<Item>) => setItens((lista) => lista.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const escopoDoEnvio = corrigir ? `corrigir:${corrigir.id}` : `criar:${inicio.agendamentoId ?? contato?.phone}`;
  const mostrado = (anterior ? null : erro) ?? (tentou ? problema() : null);

  return (
    <Dialogo
      titulo={corrigir ? "Corrigir cobrança" : "Nova cobrança"}
      descricao={corrigir ? "Salvar troca a cobrança anterior por esta. A anterior fica no histórico." : undefined}
      onFechar={onFechar}
      travado={!!enviando}
      sujo={agora !== inicial}
      data-financeiro="nova"
      rodape={
        <Button size="field" className="px-4 max-md:h-11" carregando={!!enviando} onClick={() => void salvar()}>
          {corrigir
            ? "Salvar correção"
            : anterior
              ? "Salvar outra cobrança"
              : cortesia
                ? "Salvar cortesia"
                : "Salvar"}
        </Button>
      }
    >
      {inicio.contato || corrigir ? (
        <p className="line-clamp-2 break-words text-corpo font-semibold" data-financeiro="contato">
          {corrigir ? nomeNaTela(corrigir.contatoNome, corrigir.phone) : inicio.contato!.nome || prettyPhone(inicio.contato!.phone)}
        </p>
      ) : (
        <EscolherContato escolhido={contato} onEscolher={setContato} />
      )}

      <ul className="flex flex-col gap-2" data-financeiro="itens">
        {itens.map((item, i) => (
          <li key={item.id} className="flex flex-wrap items-start gap-2" data-financeiro="item">
            <NomeDoServico
              className={itens.length > 1 ? "max-sm:basis-full" : undefined}
              rotulo={itens.length > 1 ? `Serviço ${i + 1}` : "Serviço"}
              nome={item.nome}
              onNome={(nome) => mudarItem(item.id, { nome })}
              onEscolher={(s) =>
                mudarItem(item.id, {
                  nome: s.nome,
                  ...(item.valor === null || item.valor === item.sugerido ? { valor: s.preco, sugerido: s.preco } : {}),
                })
              }
            />
            <div className={cn("w-36 shrink-0 max-sm:w-32", itens.length > 1 && "max-sm:flex-1")}>
              <Campo rotulo="Valor (R$)">
                <CampoDeValor zero aria-invalid={tentou && !!item.nome.trim() && item.valor === null} valor={item.valor} aoMudar={(valor) => mudarItem(item.id, { valor })} />
              </Campo>
            </div>
            {tentou && item.nome.trim() && item.valor === null && (
              <p className="basis-full self-end text-legenda text-danger-ink" data-financeiro="sem-valor">
                {SEM_VALOR}
              </p>
            )}
            {itens.length > 1 && (
              <Button
                variant="ghost"
                size="icon-control"
                className="mt-5 max-md:size-11"
                aria-label={`Tirar serviço ${i + 1}`}
                onClick={() => setItens((lista) => lista.filter((x) => x.id !== item.id))}
              >
                <X size={15} />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {itens.length < ITENS_MAXIMO && (
        <Button
          variant="link"
          size="link"
          className="self-start max-md:h-11"
          onClick={() => setItens((lista) => [...lista, { id: proximoItem.current++, nome: "", valor: null, sugerido: null }])}
        >
          <Plus size={14} />
          Adicionar outro
        </Button>
      )}

      {dono && (
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Desconto (opcional)" erro={total < 0 ? "Passa do valor dos serviços." : null}>
            <CampoDeValor valor={desconto} aoMudar={setDesconto} />
          </Campo>
          {!!desconto && (
            <Campo rotulo="Motivo (opcional)">
              <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
            </Campo>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-line bg-bloco px-3 py-2" data-financeiro="total-final">
        <span className="text-rotulo text-ink-3">{cortesia ? "Total · Cortesia" : "Total"}</span>
        <span className="text-cartao tabular-nums">{dinheiro(Math.max(0, total))}</span>
      </div>
      {cortesia && <p className="-mt-1 text-legenda text-ink-3">Fica no histórico do contato, sem nada a receber.</p>}

      {!cortesia && (
        <section className="flex flex-col gap-3" aria-label="Pagamento" data-financeiro="pagamento-da-cobranca">
          {!corrigir && (
            <div role="group" aria-label="Situação">
              <p className="mb-1 text-rotulo text-ink-3">Situação</p>
              <div className="grid grid-cols-2 gap-1.5">
                {SITUACOES.map(([s, rotulo]) => (
                  <Button key={s} variant="alternavel" size="field" className="justify-center max-md:h-11" aria-pressed={situacao === s} onClick={() => setSituacao(s)}>
                    {rotulo}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {recebido && (
            <ComoFoiPago meio={meio} aoMudar={setMeio}>
              <Campo rotulo="Valor recebido (R$)" erro={!!valorPago && total > 0 && valorPago > total ? "Passa do total." : null}>
                <CampoDeValor valor={valorPago} aoMudar={setValorDado} />
              </Campo>
            </ComoFoiPago>
          )}
          {resto > 0 && (
            <p className="border-t border-line-soft pt-3 text-apoio" data-financeiro="resto">
              Falta receber <strong className="tabular-nums">{dinheiro(resto)}</strong>
            </p>
          )}
          {(!recebido || resto > 0) && (
            <div className="grid grid-cols-2 items-start gap-3">
              <CampoDeVezes
                rotulo="Parcelas"
                valor={recebido ? vezesDoResto : vezes}
                aoMudar={recebido ? setVezesDoResto : setVezes}
                maximo={recebido ? PARCELAS_MAXIMO - 1 : PARCELAS_MAXIMO}
                uma={recebido ? "1x" : "À vista"}
              />
              {/* Split, each line has its own date and the first one drags the others. */}
              {emVezes === 1 && (
                <Campo rotulo="Vencimento">
                  <CampoData value={vencimentoUnico} onValueChange={(v) => plano.mudarData(0, v)} />
                </Campo>
              )}
            </div>
          )}
          <LinhasDoPlano plano={plano} diferenca={diferenca} antes={recebido ? 1 : 0} />
        </section>
      )}

      <Button variant="link-discreto" size="link" className="self-start max-md:h-11" aria-expanded={mais} onClick={() => setMais(!mais)}>
        Mais opções
      </Button>
      {mais && (
        <section className="grid gap-3 sm:grid-cols-2" data-financeiro="mais">
          <Campo rotulo="Referência (opcional)">
            <Input value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={80} />
          </Campo>
          <Campo rotulo="Percentual no êxito (%)">
            <Input inputMode="decimal" value={percentual} onChange={(e) => setPercentual(e.target.value.replace(/[^\d,.]/g, ""))} maxLength={6} />
          </Campo>
          <p className="text-legenda text-ink-2 sm:col-span-2">Com percentual, o valor fixo pode ficar vazio.</p>
          {comExito && <p className="text-legenda text-ink-3 sm:col-span-2">Não entra nos totais até você definir o valor obtido.</p>}
          {corrigir?.exitoSituacao && corrigir.exitoSituacao !== "a_definir" && (
            <p className="text-legenda text-ink-2 sm:col-span-2" data-financeiro="exito-volta">
              O êxito já definido volta a ficar a definir na cobrança corrigida.
            </p>
          )}
        </section>
      )}

      {!erro && !enviando && <AvisoSemResposta escopo={escopoDoEnvio} confira="Confira se a cobrança já aparece antes de salvar de novo." />}
      {anterior && (
        <p role="alert" className="rounded-lg border border-line bg-bloco px-3 py-2 text-apoio" data-financeiro="ja-registrado">
          {anterior}
        </p>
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
        <span className="line-clamp-2 min-w-0 break-words text-corpo font-semibold">{escolhido.nome || prettyPhone(escolhido.phone)}</span>
        <Button variant="link" size="link" className="max-md:h-11" onClick={() => onEscolher(null)}>
          Trocar
        </Button>
      </div>
    );
  }
  return (
    <div>
      <p className="mb-1 text-rotulo text-ink-3">Contato</p>
      <CampoBusca valor={busca} aoMudar={setBusca} placeholder="Buscar por nome ou telefone" rotulo="Buscar contato" className="h-[var(--h-field)] max-md:h-11" />
      {q.length >= 2 && (
        <div className="mt-1.5 rounded-lg border border-line">
          {resultado.isError ? (
            <p className="px-3 py-2 text-legenda text-danger-ink">Não deu para buscar. Digite de novo.</p>
          ) : resultado.isPending ? (
            <p className="px-3 py-2 text-legenda text-ink-3">Buscando…</p>
          ) : (resultado.data ?? []).length === 0 ? (
            <p className="px-3 py-2 text-legenda text-ink-3">Nenhum contato encontrado.</p>
          ) : (
            resultado.data!.map((c) => (
              <Button key={c.phone} variant="linha" size="linha" className="min-h-11 w-full" onClick={() => onEscolher(c)}>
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

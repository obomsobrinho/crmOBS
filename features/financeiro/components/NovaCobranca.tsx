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
import ComoFoiPago, { MEIO_VAZIO, meioNoEnvio } from "./ComoFoiPago";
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

/** How the charge stands when it is saved. "agora" records the payment together, in the same write. */
type Modo = "depois" | "agora" | "dividir";
const MODOS: [Modo, string][] = [
  ["depois", "Paga depois"],
  ["agora", "Pagou agora"],
  ["dividir", "Dividir"],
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
  const [modo, setModo] = useState<Modo>((antigo?.partes.length ?? 0) > 1 ? "dividir" : "depois");
  const dividir = modo === "dividir";
  const [meio, setMeio] = useState(MEIO_VAZIO);
  // "Pagou agora": undefined follows the total; less than it leaves the rest open.
  const [recebidoDado, setRecebido] = useState<number | null | undefined>(undefined);
  const [vencimentoDoResto, setVencimentoDoResto] = useState<string | null>(null);
  // "Dividir": the first installment (the down payment) was already paid.
  const [primeiraPaga, setPrimeiraPaga] = useState(false);
  const [vencimentoDado, setVencimento] = useState<string | null>(
    antigo?.partes.length === 1 ? antigo.partes[0].vencimento : null
  );
  const vencimento = vencimentoDado ?? hoje;
  const [entrada, setEntrada] = useState<number | null>(null);
  const [vezes, setVezes] = useState(antigo && antigo.partes.length > 1 ? String(antigo.partes.length) : "");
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
  const n = Number(vezes);
  const entradaDemais = dividir && !!entrada && entrada >= total;
  const gerado =
    dividir && total > 0 && Number.isInteger(n) && n >= 2
      ? planoDeParcelas({
          total,
          entrada: entrada ?? 0,
          vencimentoDaEntrada: hoje,
          vezes: n,
          primeiroVencimento: somarMeses(hoje, 1),
        })
      : null;
  const plano = usePlanoEditavel(gerado, `${total}|${entrada}|${n}`, entrada ? 1 : 0, antigo && antigo.partes.length > 1 ? antigo.partes : undefined);
  const linhas = plano.linhas;
  const diferenca = linhas ? diferencaDaSoma(total, linhas.map((l) => ({ valor: l.valor ?? 0 }))) : 0;
  const recebido = recebidoDado === undefined ? Math.max(0, total) : recebidoDado;
  const restoAberto = modo === "agora" && !!recebido && recebido < total ? total - recebido : 0;
  // Paid in full, it was due the day it was paid.
  const vencimentoDaUnica =
    modo === "agora" ? (restoAberto ? (vencimentoDoResto ?? somarMeses(hoje, 1)) : (meio.data ?? hoje)) : vencimento;
  const parcelas: ParcelaNova[] =
    total <= 0
      ? []
      : dividir
        ? (linhas ?? []).map((l) => ({ vencimento: l.vencimento, valor: l.valor ?? 0 }))
        : [{ vencimento: vencimentoDaUnica, valor: total }];
  const pagando = !corrigir && parcelas.length > 0 && (modo === "agora" || (dividir && primeiraPaga));
  const valorPago = modo === "agora" ? recebido : (parcelas[0]?.valor ?? 0);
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
    desconto, motivo, modo, vencimentoDado, entrada, vezes, referencia, percentual, plano.editado,
    meio, recebidoDado ?? null, vencimentoDoResto, primeiraPaga,
  ]);
  const [inicial] = useState(agora);

  function problema(): string | null {
    if (!corrigir && !contato) return "Escolha o contato.";
    if (!nomeados) return "Escreva o nome do serviço.";
    if (semValor) return SEM_VALOR;
    if (total < 0) return "O desconto passa do valor dos serviços.";
    if (comExito && !percentualValido(percentualN)) return "O percentual vai de 0,01 a 100, com até duas casas.";
    if (entradaDemais) return "A entrada precisa ser menor que o total.";
    if (dividir && total > 0 && !linhas) return `Informe em quantas vezes, de 2 a ${PARCELAS_MAXIMO}.`;
    if (linhas?.some((l) => !l.valor)) return "Nenhuma parcela pode ser zero.";
    if (diferenca !== 0) return "A soma das parcelas precisa ser igual ao total.";
    if (modo === "agora" && !cortesia && total === 0) return "Para registrar o pagamento agora, informe o valor.";
    if (pagando) {
      if (!valorPago) return "Informe quanto foi pago.";
      if (valorPago > total) return "O valor pago passa do total.";
      if (!meio.forma) return "Escolha como foi pago.";
      if (meio.data && meio.data > hoje) return "A data do pagamento não pode ser no futuro.";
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
        } else setAnterior(`A cobrança anterior já tinha sido registrada. O que mudou agora não foi salvo${pagando ? ", nem este pagamento: para lançá-lo, feche e use Registrar pagamento" : ""}.${saldo} Salve de novo só se for outra cobrança.`);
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
                : pagando
                  ? "Salvar com pagamento"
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

      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-line bg-bloco px-4 py-3" data-financeiro="total-final">
        <span className="text-rotulo text-ink-3">{cortesia ? "Total · Cortesia" : "Total"}</span>
        <span className="text-numero tabular-nums">{dinheiro(Math.max(0, total))}</span>
      </div>
      {cortesia && <p className="-mt-1 text-legenda text-ink-3">Fica no histórico do contato, sem nada a receber.</p>}

      {!cortesia && (
        <div role="group" aria-label="Como vai ser pago">
          <p className="mb-1 text-rotulo text-ink-3">Pagamento</p>
          <div className={cn("grid gap-1.5", corrigir ? "grid-cols-2" : "grid-cols-3")}>
            {MODOS.filter(([m]) => !corrigir || m !== "agora").map(([m, rotulo]) => (
              <Button
                key={m}
                variant="alternavel"
                size="field"
                className="justify-center px-2 max-md:h-11"
                aria-pressed={modo === m}
                onClick={() => setModo(m)}
              >
                {rotulo}
              </Button>
            ))}
          </div>
        </div>
      )}
      {!cortesia && modo === "depois" && (
        <Campo rotulo="Vencimento">
          <CampoData value={vencimento} onValueChange={setVencimento} />
        </Campo>
      )}
      {!cortesia && modo === "agora" && (
        <section className="flex flex-col gap-3 rounded-lg border border-line-soft bg-bloco p-3" data-financeiro="pagou-agora">
          <Campo rotulo="Valor pago (R$)" erro={!!recebido && total > 0 && recebido > total ? "Passa do total." : null}>
            <CampoDeValor valor={recebido} aoMudar={setRecebido} />
          </Campo>
          <ComoFoiPago meio={meio} aoMudar={setMeio} />
          {restoAberto > 0 && (
            <Campo rotulo={`Faltam ${dinheiro(restoAberto)}, vencem em`}>
              <CampoData value={vencimentoDaUnica} onValueChange={setVencimentoDoResto} />
            </Campo>
          )}
        </section>
      )}

      {dividir && (
        <section className="flex flex-col gap-3 rounded-lg border border-line-soft bg-bloco p-3" data-financeiro="parcelado">
          <p className="text-legenda text-ink-3">Cartão parcelado? Use Pagou agora e escolha as vezes: é um pagamento só.</p>
          <div className="grid grid-cols-2 items-start gap-3">
            <Campo rotulo="Entrada (opcional)" erro={entradaDemais ? "A entrada precisa ser menor que o total." : null}>
              <CampoDeValor valor={entrada} aoMudar={setEntrada} aria-invalid={entradaDemais} />
            </Campo>
            <Campo rotulo="Em quantas vezes">
              <Input inputMode="numeric" value={vezes} onChange={(e) => setVezes(e.target.value.replace(/\D/g, ""))} maxLength={2} />
            </Campo>
          </div>
          <LinhasDoPlano plano={plano} diferenca={diferenca} />
          {!corrigir && linhas && (
            <>
              <Button
                variant="alternavel"
                size="field"
                className="justify-center max-md:h-11"
                aria-pressed={primeiraPaga}
                onClick={() => setPrimeiraPaga(!primeiraPaga)}
              >
                {entrada ? "A entrada já foi paga" : "A primeira já foi paga"}
              </Button>
              {primeiraPaga && <ComoFoiPago meio={meio} aoMudar={setMeio} />}
            </>
          )}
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

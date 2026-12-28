"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { CampoData } from "@/components/ui/campo-data";
import { Input } from "@/components/ui/input";
import {
  chaveDoServico,
  ITENS_MAXIMO,
  NOME_DO_ITEM_MAXIMO,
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
import { chavesDoFinanceiro } from "../api/chaves";
import { useAtualizarFinanceiro, useBuscaDeServicos } from "../hooks/useFinanceiro";
import { fraseDoErro, useFinanceiro } from "./contexto";
import { Campo, CampoDeValor, Dialogo, useChave } from "./pecas";

export interface InicioDaCobranca {
  /** Fixed contact (contact card, appointment). Absent: the dialog searches. */
  contato?: { phone: string; nome: string | null };
  agendamentoId?: number;
  /** The service of the appointment and its suggested price (cents). */
  item?: { nome: string; valor: number | null };
}

/** `sugerido` = the price filled by picking from the list, replaced by the next pick. */
type Item = { id: number; nome: string; valor: number | null; sugerido: number | null };
type Linha = { vencimento: string; valor: number | null };

export default function NovaCobranca({
  inicio = {},
  onFechar,
  onSalvar,
}: {
  inicio?: InicioDaCobranca;
  onFechar: () => void;
  /** `pagar` = "Salvar e registrar pagamento". */
  onSalvar?: (cobrancaId: number, pagar: boolean) => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const chave = useChave();
  const proximoItem = useRef(1);
  const [contato, setContato] = useState(inicio.contato ?? null);
  const [itens, setItens] = useState<Item[]>(() => [
    { id: 0, nome: inicio.item?.nome ?? "", valor: inicio.item?.valor ?? null, sugerido: inicio.item?.valor ?? null },
  ]);
  const [desconto, setDesconto] = useState<number | null>(null);
  const [motivo, setMotivo] = useState("");
  const [dividir, setDividir] = useState(false);
  const [vencimento, setVencimento] = useState(hoje);
  const [entrada, setEntrada] = useState<number | null>(null);
  const [vezes, setVezes] = useState("");
  const [mais, setMais] = useState(false);
  const [referencia, setReferencia] = useState("");
  const [percentual, setPercentual] = useState("");
  // Values and dates edited in the preview; any change of what generates it starts over.
  const [edicao, setEdicao] = useState<{ base: string; linhas: Linha[] } | null>(null);
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState<"salvar" | "pagar" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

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
  const base = `${total}|${entrada}|${n}`;
  const linhas: Linha[] | null = gerado ? (edicao?.base === base ? edicao.linhas : gerado) : null;
  const diferenca = linhas ? diferencaDaSoma(total, linhas.map((l) => ({ valor: l.valor ?? 0 }))) : 0;
  const parcelas: ParcelaNova[] = dividir
    ? (linhas ?? []).map((l) => ({ vencimento: l.vencimento, valor: l.valor ?? 0 }))
    : total > 0
      ? [{ vencimento, valor: total }]
      : [];
  const percentualN = Number(percentual.replace(",", "."));
  const comExito = percentual.trim() !== "";

  function problema(): string | null {
    if (!contato) return "Escolha o contato.";
    if (itens.some((i) => !i.nome.trim())) return "Escreva o nome do serviço.";
    if (total < 0) return "O desconto passa do valor dos serviços.";
    if (comExito && !percentualValido(percentualN)) return "O percentual vai de 0,01 a 100, com até duas casas.";
    if (total === 0 && !comExito) return "Informe o valor da cobrança.";
    if (entradaDemais) return "A entrada precisa ser menor que o total.";
    if (dividir && total > 0 && !linhas) return `Informe em quantas vezes, de 2 a ${PARCELAS_MAXIMO}.`;
    if (linhas?.some((l) => !l.valor)) return "Nenhuma parcela pode ser zero.";
    if (diferenca !== 0) return "A soma das parcelas precisa ser igual ao total.";
    return null;
  }

  async function salvar(pagar: boolean) {
    setTentou(true);
    if (problema()) return;
    setEnviando(pagar ? "pagar" : "salvar");
    setErro(null);
    try {
      const r = await fonte.criar({
        chave,
        ...(inicio.agendamentoId ? { agendamentoId: inicio.agendamentoId } : { phone: contato!.phone }),
        itens: itens.map((i) => ({ nome: i.nome.trim(), valor: i.valor ?? 0 })),
        desconto: desconto ?? 0,
        descontoMotivo: desconto ? motivo.trim() || null : null,
        referencia: referencia.trim() || null,
        parcelas,
        exitoPercentual: comExito ? percentualN : null,
      });
      void atualizar();
      onFechar();
      onSalvar?.(r.cobrancaId, pagar);
    } catch (e) {
      setErro(fraseDoErro(e));
      setEnviando(null);
    }
  }

  const mudarItem = (id: number, p: Partial<Item>) => setItens((lista) => lista.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const podePagar = parcelas.length > 0;
  const mostrado = erro ?? (tentou ? problema() : null);

  return (
    <Dialogo
      titulo="Nova cobrança"
      onFechar={onFechar}
      data-financeiro="nova"
      rodape={
        <>
          <Button
            variant={podePagar ? "outline" : "brand"}
            size="field"
            className="px-4 max-md:h-11"
            carregando={enviando === "salvar"}
            onClick={() => void salvar(false)}
          >
            Salvar
          </Button>
          {podePagar && (
            <Button size="field" className="justify-center px-4 max-sm:w-full max-md:h-11" carregando={enviando === "pagar"} onClick={() => void salvar(true)}>
              Salvar e registrar pagamento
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

      <ul className="flex flex-col gap-2" data-financeiro="itens">
        {itens.map((item, i) => (
          <li key={item.id} className="flex flex-wrap items-start gap-2" data-financeiro="item">
            <NomeDoServico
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
            <div className="w-28 shrink-0">
              <Campo rotulo="Valor (R$)">
                <CampoDeValor valor={item.valor} aoMudar={(valor) => mudarItem(item.id, { valor })} />
              </Campo>
            </div>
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

      <div className="flex items-baseline justify-between gap-2 rounded-xl border border-line bg-bloco px-4 py-3" data-financeiro="total-final">
        <span className="text-rotulo text-ink-3">Total</span>
        <span className="text-numero tabular-nums">{dinheiro(Math.max(0, total))}</span>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex gap-1.5" role="group" aria-label="Como vai ser pago">
          {(
            [
              ["À vista", false],
              ["Dividir", true],
            ] as const
          ).map(([rotulo, valor]) => (
            <Button
              key={rotulo}
              variant="alternavel"
              size="control"
              className="max-md:h-11"
              aria-pressed={dividir === valor}
              onClick={() => setDividir(valor)}
            >
              {rotulo}
            </Button>
          ))}
        </div>
        {!dividir && (
          <div className="min-w-36 flex-1">
            <Campo rotulo="Vencimento">
              <CampoData value={vencimento} onValueChange={setVencimento} />
            </Campo>
          </div>
        )}
      </div>

      {dividir && (
        <section className="flex flex-col gap-3 rounded-lg border border-line-soft bg-bloco p-3" data-financeiro="parcelado">
          <div className="grid grid-cols-2 items-start gap-3">
            <Campo rotulo="Entrada (opcional)" erro={entradaDemais ? "A entrada precisa ser menor que o total." : null}>
              <CampoDeValor valor={entrada} aoMudar={setEntrada} aria-invalid={entradaDemais} />
            </Campo>
            <Campo rotulo="Em quantas vezes">
              <Input inputMode="numeric" value={vezes} onChange={(e) => setVezes(e.target.value.replace(/\D/g, ""))} maxLength={2} />
            </Campo>
          </div>
          {linhas && (
            <ul className="flex flex-col gap-1.5" data-financeiro="previa">
              {linhas.map((l, i) => {
                const rotulo = `${i + 1} de ${linhas.length}`;
                const mudar = (p: Partial<Linha>) => setEdicao({ base, linhas: linhas.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return (
                  <li key={i} className="grid grid-cols-[52px_1fr_104px] items-center gap-2">
                    <span className="text-apoio tabular-nums">{rotulo}</span>
                    <CampoData value={l.vencimento} onValueChange={(v) => mudar({ vencimento: v })} aria-label={`Vencimento, ${rotulo}`} />
                    <CampoDeValor valor={l.valor} aoMudar={(valor) => mudar({ valor })} aria-label={`Valor, ${rotulo}`} />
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
          {comExito && <p className="text-legenda text-ink-3 sm:col-span-2">Não entra nos totais até você definir o valor obtido.</p>}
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

/** Type any name, or pick one of the saved and agenda services (server search, 10 at most). */
function NomeDoServico({
  rotulo,
  nome,
  onNome,
  onEscolher,
}: {
  rotulo: string;
  nome: string;
  onNome: (nome: string) => void;
  onEscolher: (s: { nome: string; preco: number | null }) => void;
}) {
  const { fonte } = useFinanceiro();
  const [aberto, setAberto] = useState(false);
  const busca = useDebounce(nome.trim(), 250);
  const q = useBuscaDeServicos(fonte, busca, aberto);
  // The answer may still be of the previous letters: only what matches now is shown.
  const digitado = chaveDoServico(nome);
  const sugestoes = (q.data ?? []).filter((s) => s.nome !== nome && chaveDoServico(s.nome).includes(digitado));
  return (
    <div
      className="relative min-w-0 flex-1 basis-40"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAberto(false);
      }}
    >
      <Campo rotulo={rotulo}>
        <Input
          value={nome}
          // Opened by a click or by typing, never by the dialog's own focus.
          onClick={() => setAberto(true)}
          onChange={(e) => {
            onNome(e.target.value);
            setAberto(true);
          }}
          maxLength={NOME_DO_ITEM_MAXIMO}
          autoComplete="off"
          placeholder="Digite ou escolha"
        />
      </Campo>
      {aberto && sugestoes.length > 0 && (
        // Over what comes below: a list that pushed the screen would move the button being clicked.
        <ul
          className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-line bg-raised shadow-[var(--panel-shadow)]"
          data-financeiro="sugestoes"
        >
          {sugestoes.map((s) => (
            <li key={s.nome}>
              <Button
                variant="linha"
                size="linha"
                className="min-h-11 w-full"
                // Keeps the focus in the field, so the list does not close before the click.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onEscolher(s);
                  setAberto(false);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{s.nome}</span>
                {s.preco !== null && <span className="shrink-0 text-legenda tabular-nums text-ink-3">{dinheiro(s.preco)}</span>}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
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

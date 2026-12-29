"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Ellipsis, MessagesSquare, Paperclip } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  COMPROVANTE_MAX_BYTES,
  EXTENSAO_DO_COMPROVANTE,
  ROTULO_DO_ESTADO,
  dinheiro,
  ehCortesia,
  estadoDaParcela,
  exitoAguardado,
  ordemNaCobranca,
  parcelasNaOrdem,
  rotuloDaForma,
  rotuloDasPartes,
  rotuloDaParcela,
  rotuloDoExito,
} from "@/lib/financeiro";
import { diaBR, diaIsoSP } from "@/lib/fuso";
import { ErroDaApi } from "@/lib/query/erro";
import { cn } from "@/lib/utils";
import type { DonoDosPagamentos, Lancamento, Pagamento } from "../api/fonte";
import { useAtualizarFinanceiro, useLancamento, useLancamentos, usePagamentos, useResumoDoContato } from "../hooks/useFinanceiro";
import AcoesDaCobranca, { type AcaoDaCobranca } from "./AcoesDaCobranca";
import { FaixaDeErro, useFinanceiro } from "./contexto";
import { comChave } from "./envio";
import Historico from "./Historico";
import NovaCobranca from "./NovaCobranca";
import { FimDaLista, nomeNaTela } from "./pecas";
import RegistrarPagamento from "./RegistrarPagamento";

const TOM = {
  paga: "estado-bom",
  atrasada: "estado-perigo",
  a_vencer: "estado-neutro",
  abatida: "estado-neutro",
  cancelada: "estado-neutro",
  renegociada: "estado-neutro",
} as const;

/**
 * The customer sheet: total, paid and missing, the services done and the payments made. `cobrancaId`
 * is the charge it was opened from: its card comes open and in view.
 */
export default function FichaDoCliente({ cobrancaId, onFechar }: { cobrancaId: number | null; onFechar: () => void }) {
  return (
    <Sheet open={cobrancaId !== null} onOpenChange={(v) => !v && onFechar()}>
      <SheetContent data-financeiro="ficha" aria-describedby={undefined}>
        {cobrancaId !== null && <Conteudo key={cobrancaId} id={cobrancaId} onFechar={onFechar} />}
      </SheetContent>
    </Sheet>
  );
}

function Conteudo({ id, onFechar }: { id: number; onFechar: () => void }) {
  const { fonte } = useFinanceiro();
  const q = useLancamento(fonte, id);
  if (!q.data) {
    return (
      <div className="p-6">
        <SheetTitle>Cobrança</SheetTitle>
        {q.isError ? (
          <ErroDoBloco frase="Não deu para abrir a cobrança." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : (
          <p className="mt-3 text-apoio text-ink-3">{q.data === null ? "Cobrança não encontrada." : "Carregando…"}</p>
        )}
      </div>
    );
  }
  return q.data.phone ? <DoCliente phone={q.data.phone} aberta={q.data} onFechar={onFechar} /> : <SemContato lancamento={q.data} onFechar={onFechar} />;
}

/** A deleted contact has no history to group: only this charge, with nothing left to change. */
function SemContato({ lancamento, onFechar }: { lancamento: Lancamento; onFechar: () => void }) {
  const [aba, setAba] = useState("servicos");
  return (
    <Ficha
      nome={nomeNaTela(lancamento.contatoNome, null)}
      phone={null}
      numeros={lancamento}
      aba={aba}
      setAba={setAba}
      onFechar={onFechar}
    >
      {aba === "servicos" ? (
        <ul className="flex flex-col gap-2">
          {/* A deleted contact's charge: nothing to correct. */}
          <Cartao lancamento={lancamento} aberto alternar={() => {}} onCorrigir={() => {}} />
        </ul>
      ) : (
        <Pagamentos de={{ cobrancaId: lancamento.id }} podeAgir={false} />
      )}
    </Ficha>
  );
}

function DoCliente({ phone, aberta, onFechar }: { phone: string; aberta: Lancamento; onFechar: () => void }) {
  const { fonte, leitura } = useFinanceiro();
  const resumo = useResumoDoContato(fonte, phone);
  const [aba, setAba] = useState("servicos");
  return (
    <Ficha
      nome={nomeNaTela(aberta.contatoNome, phone)}
      phone={phone}
      numeros={resumo.data}
      aba={aba}
      setAba={setAba}
      onFechar={onFechar}
    >
      {aba === "servicos" ? <Servicos phone={phone} aberta={aberta.id} /> : <Pagamentos de={{ phone }} podeAgir={!leitura} />}
    </Ficha>
  );
}

function Ficha({
  nome,
  phone,
  numeros,
  aba,
  setAba,
  onFechar,
  children,
}: {
  nome: string;
  phone: string | null;
  numeros?: { total: number; pago: number; saldo: number; atrasado: number };
  aba: string;
  setAba: (v: string) => void;
  onFechar: () => void;
  children: React.ReactNode;
}) {
  const { leitura } = useFinanceiro();
  return (
    <>
      <AreaRolavel className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-5 pb-6 pt-5">
          <div>
            <SheetTitle className="line-clamp-2 break-words">{nome}</SheetTitle>
            <SheetDescription className="sr-only">Serviços e pagamentos</SheetDescription>
            {phone && (
              <Button variant="link" size="link" className="mt-1 max-md:h-11" asChild>
                <Link href={`/inbox/${encodeURIComponent(phone)}`}>
                  <MessagesSquare size={14} />
                  Abrir conversa
                </Link>
              </Button>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-bloco px-3 py-3 max-sm:grid-cols-1 max-sm:gap-1" data-financeiro="numeros">
            {(
              [
                ["Total", numeros?.total, false],
                ["Pago", numeros?.pago, false],
                ["Falta", numeros?.saldo, !!numeros?.atrasado],
              ] as const
            ).map(([rotulo, valor, atrasado]) => (
              <div key={rotulo} className="min-w-0 max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3">
                <dt className="text-rotulo text-ink-3">{rotulo}</dt>
                <dd className={cn("break-words text-cartao tabular-nums", atrasado && "text-danger-ink")}>
                  {valor === undefined ? "…" : dinheiro(valor)}
                </dd>
              </div>
            ))}
          </dl>
          {!!numeros?.atrasado && <p className="-mt-2 text-apoio text-danger-ink">Atrasado: {dinheiro(numeros.atrasado)}</p>}
          {leitura && <p className="text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
          <FaixaDeErro />
          <Tabs value={aba} onValueChange={setAba}>
            <TabsList variant="filtro" className="justify-start gap-5 border-b border-line">
              <TabsTrigger variant="filtro" value="servicos">
                Serviços
              </TabsTrigger>
              <TabsTrigger variant="filtro" value="pagamentos">
                Pagamentos
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {children}
        </div>
      </AreaRolavel>
      <div className="flex border-t border-line px-5 py-3">
        <Button variant="outline" size="field" className="px-4 max-md:h-11" onClick={onFechar}>
          Fechar
        </Button>
      </div>
    </>
  );
}

function Servicos({ phone, aberta }: { phone: string; aberta: number }) {
  const { fonte } = useFinanceiro();
  const q = useLancamentos(fonte, phone);
  const [abertos, setAbertos] = useState<Record<number, boolean>>({});
  const [corrigidas, setCorrigidas] = useState(false);
  // Above the list: a reread that hides the replaced card never takes the dialog away.
  const [corrigindo, setCorrigindo] = useState<Lancamento | null>(null);
  const achado = q.itens.find((c) => c.id === aberta);
  // A replaced charge sends to the one that took its place.
  const alvo = achado?.substituidaPor ?? aberta;
  const achada = q.itens.some((c) => c.id === alvo);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  // An older charge is further down: keep reading pages until its card exists.
  useEffect(() => {
    if (!achada && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [achada, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  // Once, when the card of the row the sheet was opened from appears.
  const rolou = useRef(false);
  const trazer = useCallback((el: HTMLLIElement | null) => {
    if (!el || rolou.current) return;
    rolou.current = true;
    el.scrollIntoView({ block: "nearest" });
  }, []);

  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os serviços." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending) return <p className="text-apoio text-ink-3">Carregando…</p>;
  const substituidas = q.itens.filter((c) => c.substituidaPor !== null).length;
  return (
    <>
      <ul className="flex flex-col gap-2">
        {q.itens
          .filter((c) => corrigidas || c.substituidaPor === null)
          .map((c) => {
            const aberto = abertos[c.id] ?? c.id === alvo;
            return (
              <Cartao
                key={c.id}
                ref={c.id === alvo ? trazer : undefined}
                lancamento={c}
                aberto={aberto}
                alternar={() => setAbertos((a) => ({ ...a, [c.id]: !aberto }))}
                onCorrigir={() => setCorrigindo(c)}
              />
            );
          })}
      </ul>
      {substituidas > 0 && (
        <Button variant="link-discreto" size="link" className="self-start max-md:h-11" aria-pressed={corrigidas} onClick={() => setCorrigidas(!corrigidas)}>
          {corrigidas ? "Esconder as corrigidas" : `Mostrar corrigidas (${substituidas})`}
        </Button>
      )}
      <FimDaLista q={q} />
      {corrigindo && (
        <NovaCobranca
          corrigir={corrigindo}
          onFechar={() => setCorrigindo(null)}
          onSalvar={(novo) => setAbertos((a) => ({ ...a, [novo]: true }))}
        />
      )}
    </>
  );
}

/** One charge: services and values, discount, total, paid, missing, installments and the actions. */
function Cartao({
  lancamento: c,
  aberto,
  alternar,
  onCorrigir,
  ref,
}: {
  lancamento: Lancamento;
  aberto: boolean;
  alternar: () => void;
  onCorrigir: () => void;
  ref?: React.Ref<HTMLLIElement>;
}) {
  const { dono, leitura, hoje } = useFinanceiro();
  const [acao, setAcao] = useState<AcaoDaCobranca | null>(null);
  const [pagando, setPagando] = useState<number | null>(null);
  const cortesia = !c.canceladaEm && ehCortesia(c);
  const corrigida = c.substituidaPor !== null;
  const viva = !c.canceladaEm && !c.anonimizadaEm;
  const age = viva && !leitura;
  const exitoTravado = c.parcelas.some((p) => p.tipo === "exito" && !p.canceladaEm && (p.pago > 0 || p.renegociado > 0));
  const data = diaBR(diaIsoSP(Date.parse(c.criadoEm)));
  const resumo = corrigida
    ? "Corrigida"
    : c.canceladaEm
      ? "Cancelada"
      : c.saldo > 0
        ? `Falta ${dinheiro(c.saldo)}`
        : c.pago > 0
          ? "Quitada"
          : cortesia
            ? "Cortesia"
            : (exitoAguardado(c) ?? "Sem saldo");

  return (
    <li ref={ref} className="rounded-lg border border-line-soft" data-financeiro="cartao" data-aberto={aberto ? "sim" : undefined}>
      <div className="flex items-start gap-1 pr-1">
        <Button variant="linha" size="linha-alta" className="min-w-0 flex-1 flex-row items-center gap-2 rounded-lg py-2.5" aria-expanded={aberto} onClick={alternar}>
          <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <span className="line-clamp-2 w-full whitespace-normal break-words text-left text-apoio font-semibold">{c.descricao}</span>
            <span className={cn("text-legenda font-normal", c.atrasado > 0 ? "text-danger-ink" : "text-ink-3")}>
              {data} · {resumo}
            </span>
            {c.total > 0 && <span className="text-apoio font-semibold tabular-nums sm:hidden">{dinheiro(c.total)}</span>}
          </span>
          <span className="shrink-0 text-apoio font-semibold tabular-nums max-sm:hidden">{c.total > 0 ? dinheiro(c.total) : ""}</span>
          <ChevronDown size={15} className={cn("shrink-0 text-ink-3", aberto && "rotate-180")} aria-hidden />
        </Button>
        {age && dono && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-control" className="mt-2 shrink-0 max-md:size-11" aria-label="Ações da cobrança">
                <Ellipsis size={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {c.pago === 0 && <DropdownMenuItem onSelect={onCorrigir}>Corrigir</DropdownMenuItem>}
              {c.saldo > 0 && (
                <>
                  <DropdownMenuItem onSelect={() => setAcao({ tipo: "descontar", saldo: c.saldo })}>Desconto no total</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setAcao({ tipo: "renegociar", aberto: c.saldo })}>
                    Dividir de novo o que falta
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem disabled={c.pago > 0} onSelect={() => setAcao({ tipo: "cancelar" })}>
                {c.pago > 0 ? "Cancelar (desfaça os pagamentos antes)" : "Cancelar cobrança"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {aberto && (
        <div className="flex flex-col gap-3 border-t border-line-soft px-3 py-3">
          {c.referencia && <p className="text-legenda text-ink-3">Referência: {c.referencia}</p>}
          <ul className="flex flex-col gap-1" data-financeiro="servicos">
            {c.itens.map((i, n) => (
              <li key={n} className="flex items-baseline justify-between gap-2 text-apoio">
                <span className="min-w-0 break-words">{i.nome}</span>
                <span className="shrink-0 tabular-nums">{dinheiro(i.valor)}</span>
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-0.5 border-t border-line-soft pt-2 text-apoio" data-financeiro="conta">
            {c.desconto > 0 && <Linha rotulo="Desconto" valor={`- ${dinheiro(c.desconto)}`} />}
            <Linha rotulo={cortesia ? "Total · Cortesia" : "Total"} valor={dinheiro(c.total)} />
            {!cortesia && !c.canceladaEm && (
              <>
                <Linha rotulo="Pago" valor={dinheiro(c.pago)} />
                <Linha rotulo="Falta" valor={dinheiro(c.saldo)} perigo={c.atrasado > 0} />
              </>
            )}
          </dl>
          {c.desconto > 0 && c.descontoMotivo && <p className="text-legenda text-ink-3">Motivo do desconto: {c.descontoMotivo}</p>}
          {corrigida ? (
            <p className="text-legenda text-ink-2">Cobrança corrigida: vale a que entrou no lugar.</p>
          ) : (
            c.canceladaEm && <p className="text-legenda text-ink-2">Cobrança cancelada. Motivo: {c.motivoCancelamento ?? "não informado"}.</p>
          )}
          {c.anonimizadaEm && <p className="text-legenda text-ink-2">O contato foi apagado: esta cobrança não muda mais.</p>}

          {c.exitoPercentual !== null && c.exitoSituacao && (
            <div className="flex flex-col gap-2" data-financeiro="exito-ficha">
              <p className="text-apoio">{rotuloDoExito(c.exitoPercentual, c.exitoSituacao)}</p>
              {age && !exitoTravado && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "exito", percentual: c.exitoPercentual! })}>
                    Definir êxito
                  </Button>
                  {c.exitoSituacao !== "sem_exito" && (
                    <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "sem_exito" })}>
                      Encerrar sem êxito
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {c.parcelas.length > 0 && (
            <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
              {parcelasNaOrdem(c.parcelas).map((p) => {
                const estado = estadoDaParcela(p, hoje);
                const rotulo = rotuloDaParcela(p.tipo, ...ordemNaCobranca(c.parcelas, p));
                const morta = p.pago === 0 && p.saldo === 0;
                return (
                  <li key={p.id} className={cn("px-3 py-2", morta && "text-ink-3")} data-financeiro="parcela" data-estado={estado}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 text-apoio">
                        {rotulo ? `${rotulo}, v` : "V"}ence {diaBR(p.vencimento)}
                      </span>
                      <span className={cn("shrink-0 text-apoio tabular-nums", !morta && "font-semibold")}>{dinheiro(p.valor)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge variant={TOM[estado]}>{ROTULO_DO_ESTADO[estado]}</Badge>
                      {p.saldo > 0 && p.saldo < p.valor && <span className="text-legenda tabular-nums text-ink-2">Falta {dinheiro(p.saldo)}</span>}
                      {p.desconto > 0 && <span className="text-legenda text-ink-3">Desconto de {dinheiro(p.desconto)}</span>}
                      {age && p.saldo > 0 && (
                        <Button variant="outline" size="chrome" className="ml-auto max-md:h-11" onClick={() => setPagando(p.id)}>
                          Registrar pagamento
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {dono && <Historico cobrancaId={c.id} />}
        </div>
      )}
      {acao && <AcoesDaCobranca cobrancaId={c.id} acao={acao} onFechar={() => setAcao(null)} />}
      {pagando !== null && <RegistrarPagamento cobrancaId={c.id} parcelaId={pagando} onFechar={() => setPagando(null)} />}
    </li>
  );
}

function Linha({ rotulo, valor, perigo }: { rotulo: string; valor: string; perigo?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-2", perigo && "text-danger-ink")}>
      <dt>{rotulo}</dt>
      <dd className="font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

function Pagamentos({ de, podeAgir }: { de: DonoDosPagamentos; podeAgir: boolean }) {
  const { fonte, dono } = useFinanceiro();
  const q = usePagamentos(fonte, de);
  const [desfazendo, setDesfazendo] = useState<Pagamento | null>(null);
  if (q.isError && !q.itens.length) return <ErroDoBloco frase="Não deu para carregar os pagamentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  if (q.isPending) return <p className="text-apoio text-ink-3">Carregando…</p>;
  if (!q.itens.length) return <p className="text-apoio text-ink-3">Nenhum pagamento registrado.</p>;
  return (
    <>
      <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
        {q.itens.map((p) => (
          <LinhaDoPagamento
            key={p.id}
            p={p}
            podeAgir={podeAgir}
            onDesfazer={podeAgir && dono && !p.estornadoEm ? () => setDesfazendo(p) : undefined}
          />
        ))}
      </ul>
      <FimDaLista q={q} />
      {desfazendo && (
        <AcoesDaCobranca
          cobrancaId={desfazendo.cobrancaId}
          acao={{ tipo: "estornar", recebimentoId: desfazendo.recebimentoId, valor: desfazendo.valor }}
          onFechar={() => setDesfazendo(null)}
        />
      )}
    </>
  );
}

function LinhaDoPagamento({ p, podeAgir, onDesfazer }: { p: Pagamento; podeAgir: boolean; onDesfazer?: () => void }) {
  const { fonte, dono, avisar, limpar, confirmar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const arquivo = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  async function anexar(f: File | undefined) {
    if (!f) return;
    limpar();
    if (!(f.type in EXTENSAO_DO_COMPROVANTE) || f.size > COMPROVANTE_MAX_BYTES) {
      return avisar(new ErroDaApi(422, "Use uma imagem (JPG, PNG, WebP) ou um PDF de até 10 MB."));
    }
    setEnviando(true);
    try {
      await comChave(`comprovante:${p.comprovanteDe}:${f.name}:${f.size}:${f.lastModified}`, (chave) =>
        fonte.anexarComprovante(p.comprovanteDe, f, chave)
      );
      await atualizar();
      confirmar("Comprovante anexado");
    } catch (e) {
      avisar(e);
    } finally {
      setEnviando(false);
    }
  }

  async function abrir() {
    limpar();
    // Opened before the request: after an await the browser would block the new tab.
    const aba = window.open("", "_blank");
    try {
      const url = await fonte.abrirComprovante(p.comprovanteDe);
      if (aba) aba.location.href = url;
    } catch (e) {
      aba?.close();
      avisar(e);
    }
  }

  return (
    <li className="px-3 py-2" data-financeiro="pagamento" data-desfeito={p.estornadoEm ? "sim" : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={p.estornadoEm ? "text-apoio text-ink-3 line-through" : "text-apoio"}>
          {diaBR(p.pagoEm)}, {rotuloDaForma(p.forma, p.vezes, p.formaNome)}
        </span>
        <span className={p.estornadoEm ? "text-apoio tabular-nums text-ink-3 line-through" : "text-apoio font-semibold tabular-nums"}>
          {dinheiro(p.valor)}
        </span>
      </div>
      <p className="line-clamp-2 break-words text-legenda text-ink-3">{p.descricao}</p>
      {rotuloDasPartes(p.ordens, p.ordemTotal, p.comExito) && (
        <p className="text-legenda text-ink-2" data-financeiro="partes">
          {rotuloDasPartes(p.ordens, p.ordemTotal, p.comExito)}
        </p>
      )}
      {p.observacao && <p className="text-legenda text-ink-3">{p.observacao}</p>}
      {p.estornadoEm && <p className="text-legenda text-ink-3">Desfeito. Motivo: {p.motivoEstorno}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {p.temComprovante && (
          <Button variant="link" size="link" className="max-md:h-11" onClick={() => void abrir()}>
            <Paperclip size={13} />
            Abrir comprovante
          </Button>
        )}
        {/* Replacing a file is the owner's: a replaced one is gone. */}
        {podeAgir && !p.estornadoEm && (dono || !p.temComprovante) && (
          <>
            <Input
              ref={arquivo}
              type="file"
              hidden
              accept={Object.keys(EXTENSAO_DO_COMPROVANTE).join(",")}
              aria-label="Arquivo do comprovante"
              onChange={(e) => {
                void anexar(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button variant="link" size="link" className="max-md:h-11" carregando={enviando} onClick={() => arquivo.current?.click()}>
              {p.temComprovante ? "Trocar arquivo" : "Anexar comprovante"}
            </Button>
          </>
        )}
        {onDesfazer && (
          <Button variant="link-discreto" size="link" className="ml-auto max-md:h-11" onClick={onDesfazer}>
            Desfazer pagamento
          </Button>
        )}
      </div>
    </li>
  );
}


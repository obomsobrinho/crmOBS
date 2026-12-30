"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  FORMAS,
  NOME_DA_FORMA_MAXIMO,
  ROTULO_DA_FORMA,
  VEZES_MAXIMO,
  type Forma,
  type FormaPersonalizada,
  type FormasDaEmpresa,
} from "@/lib/financeiro";
import { chavesDoFinanceiro } from "../api/chaves";
import { useFormas } from "../hooks/useFinanceiro";
import type { EstadoDaAba } from "./ConfiguracoesDialogo";
import { Chave } from "./ConfiguracoesPecas";
import { fraseDoErro, useFinanceiro } from "./contexto";
import { comChave, useEnvio } from "./envio";
import { AvisoSemResposta, Campo } from "./pecas";

type Mudar = (
  aplicar: (c: FormasDaEmpresa) => FormasDaEmpresa,
  gravar: (novo: FormasDaEmpresa, chave: string) => Promise<unknown>,
  escopo: (novo: FormasDaEmpresa) => string
) => void;

const ligar = (forma: Forma, ligada: boolean) => (c: FormasDaEmpresa) => ({
  ...c,
  formas: FORMAS.filter((f) => (f === forma ? ligada : c.formas.includes(f))),
});

export default function ConfiguracoesFormas({ onEstado }: { onEstado: (e: EstadoDaAba) => void }) {
  const { fonte, confirmar } = useFinanceiro();
  const qc = useQueryClient();
  const q = useFormas(fonte);
  // The switches move at once; each write goes after the one before and starts from what the
  // database confirmed, so two quick clicks never undo one another and a refused one rolls back.
  const [pendentes, setPendentes] = useState<((c: FormasDaEmpresa) => FormasDaEmpresa)[]>([]);
  const fila = useRef(Promise.resolve());
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<number | "nova" | null>(null);
  const [edicao, setEdicao] = useState({ sujo: false, travado: false });
  const gravando = pendentes.length > 0;
  useEffect(() => onEstado({ sujo: edicao.sujo, travado: gravando || edicao.travado }), [edicao, gravando, onEstado]);

  const mudar: Mudar = (aplicar, gravar, escopo) => {
    setErro(null);
    setPendentes((p) => [...p, aplicar]);
    const queryKey = chavesDoFinanceiro.formas();
    fila.current = fila.current.then(async () => {
      try {
        const novo = aplicar(qc.getQueryData<FormasDaEmpresa>(queryKey)!);
        await comChave(escopo(novo), (chave) => gravar(novo, chave));
        await qc.cancelQueries({ queryKey });
        qc.setQueryData(queryKey, novo);
        confirmar("Formas de pagamento salvas");
      } catch (e) {
        setErro(fraseDoErro(e));
      } finally {
        setPendentes((p) => p.filter((x) => x !== aplicar));
        void qc.invalidateQueries({ queryKey });
      }
    });
  };

  if (q.isError && !q.data) {
    return <ErroDoBloco frase="Não deu para carregar as formas de pagamento." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (!q.data) return <p className="text-apoio text-ink-3">Carregando…</p>;
  const c = pendentes.reduce((v, aplicar) => aplicar(v), q.data);
  const salvarProntas = (aplicar: (c: FormasDaEmpresa) => FormasDaEmpresa) =>
    mudar(
      aplicar,
      (n, chave) => fonte.salvarFormas({ chave, formas: n.formas, vezesMaximo: n.vezesMaximo }),
      (n) => `salvar-formas:${n.formas.join(",")}:${n.vezesMaximo}`
    );
  const fechar = () => {
    setAberto(null);
    setEdicao({ sujo: false, travado: false });
  };

  return (
    <>
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink" data-financeiro="erro-das-formas">
          {erro}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
        {FORMAS.map((f) => {
          const ligada = c.formas.includes(f);
          return (
            <li key={f} className="px-3 py-1" data-financeiro="forma">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-apoio">{ROTULO_DA_FORMA[f]}</span>
                <Chave ligada={ligada} rotulo={ROTULO_DA_FORMA[f]} aoMudar={(v) => salvarProntas(ligar(f, v))} />
              </div>
              {f === "cartao_credito" && ligada && (
                <div className="flex flex-wrap items-center gap-2 pb-2">
                  <span className="min-w-0 flex-1 text-legenda text-ink-3">Máximo de parcelas no cartão</span>
                  <Select value={String(c.vezesMaximo)} onValueChange={(v) => salvarProntas((x) => ({ ...x, vezesMaximo: Number(v) }))}>
                    <SelectTrigger aria-label="Máximo de parcelas no cartão" className="w-24 max-md:h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: VEZES_MAXIMO }, (_, i) => i + 1).map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}x
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-legenda text-ink-3">Desligar uma forma não muda o que já foi registrado com ela.</p>
      {c.personalizadas.length > 0 && (
        <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
          {c.personalizadas.map((p) =>
            aberto === p.id ? (
              <li key={p.id} className="bg-bloco px-3 py-2">
                <NomeDaForma forma={p} esperar={gravando} onEstado={setEdicao} onFechar={fechar} />
              </li>
            ) : (
              <li key={p.id} className="flex items-center gap-2 px-3 py-1" data-financeiro="forma-personalizada">
                <span className="min-w-0 flex-1 break-words text-apoio">{p.nome}</span>
                <Button variant="link" size="link" className="max-md:h-11" aria-label={`Renomear ${p.nome}`} onClick={() => setAberto(p.id)}>
                  Renomear
                </Button>
                <Chave
                  ligada={p.ativa}
                  rotulo={p.nome}
                  aoMudar={(ativa) =>
                    mudar(
                      (x) => ({ ...x, personalizadas: x.personalizadas.map((y) => (y.id === p.id ? { ...y, ativa } : y)) }),
                      (n, chave) => fonte.salvarForma(p.id, { chave, nome: n.personalizadas.find((y) => y.id === p.id)!.nome, ativa }),
                      () => `salvar-forma:${p.id}:${ativa}`
                    )
                  }
                />
              </li>
            )
          )}
        </ul>
      )}
      {aberto === "nova" ? (
        <NomeDaForma esperar={gravando} onEstado={setEdicao} onFechar={fechar} />
      ) : (
        <Button variant="link" size="link" className="self-start max-md:h-11" onClick={() => setAberto("nova")}>
          <Plus size={14} />
          Adicionar forma
        </Button>
      )}
    </>
  );
}

/** Add (no `forma`) or rename a custom method. A refusal keeps what was typed. */
function NomeDaForma({
  forma,
  esperar,
  onFechar,
  onEstado,
}: {
  forma?: FormaPersonalizada;
  /** A switch is still being saved. */
  esperar: boolean;
  onFechar: () => void;
  onEstado: (e: { sujo: boolean; travado: boolean }) => void;
}) {
  const { fonte, confirmar } = useFinanceiro();
  const qc = useQueryClient();
  const [nome, setNome] = useState(forma?.nome ?? "");
  const { enviar, enviando, erro } = useEnvio();
  const sujo = nome !== (forma?.nome ?? "");
  const travado = !!enviando;
  useEffect(() => onEstado({ sujo, travado }), [sujo, travado, onEstado]);
  const escopo = forma ? `nome-da-forma:${forma.id}` : "criar-forma";

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim() || esperar) return;
    const corpo = { nome: nome.trim(), ativa: forma?.ativa ?? true };
    const r = await enviar(escopo, async (chave) => {
      await (forma ? fonte.salvarForma(forma.id, { chave, ...corpo }) : fonte.criarForma({ chave, ...corpo }));
    });
    if (!r.ok) return;
    await qc.invalidateQueries({ queryKey: chavesDoFinanceiro.tudo });
    confirmar("Forma de pagamento salva");
    onFechar();
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => void salvar(e)} data-financeiro="forma-edicao">
      {!erro && !enviando && <AvisoSemResposta escopo={escopo} confira="Confira se a mudança já aparece antes de salvar de novo." />}
      <Campo rotulo="Nome da forma de pagamento" erro={erro}>
        <Input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_DA_FORMA_MAXIMO} className="max-md:h-11" />
      </Campo>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="control" className="max-md:h-11" disabled={travado} onClick={onFechar}>
          Cancelar
        </Button>
        <Button type="submit" size="control" className="max-md:h-11" disabled={!nome.trim()} carregando={travado}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

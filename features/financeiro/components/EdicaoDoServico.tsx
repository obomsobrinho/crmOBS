"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DURACAO_MAX, DURACAO_MIN } from "@/lib/agenda";
import { NOME_DO_ITEM_MAXIMO, TEXTOS_DO_SERVICO } from "@/lib/financeiro";
import type { Servico } from "../api/fonte";
import { useAtualizarServicos } from "../hooks/useFinanceiro";
import { Chave } from "./ConfiguracoesPecas";
import { useFinanceiro } from "./contexto";
import { useEnvio } from "./envio";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo } from "./pecas";

/** Where the form opens: the switch of a service with no duration asks for it, the invitation asks what it is. */
export type FocoDoServico = "nome" | "duracao" | "descricao";

const limpo = (t: string) => t.trim() || null;

/** Create (no `servico`) or edit one, in the panel beside the list. A refusal keeps what was typed. */
export default function EdicaoDoServico({
  servico,
  foco = "nome",
  onSujo,
  onSalvo,
  onFechar,
}: {
  servico?: Servico;
  foco?: FocoDoServico;
  /** The list asks before it throws away what is here. */
  onSujo: (sujo: boolean) => void;
  onSalvo: (s: Servico) => void;
  onFechar: () => void;
}) {
  const { fonte, confirmar } = useFinanceiro();
  const atualizar = useAtualizarServicos();
  const form = useId();
  const [inicial] = useState(() => ({
    nome: servico?.nome ?? "",
    preco: servico?.preco ?? null,
    naAgenda: foco === "duracao" || (servico?.naAgenda ?? false),
    duracao: servico?.duracaoMin ? String(servico.duracaoMin) : "",
    descricao: servico?.descricao ?? "",
    inclui: servico?.inclui ?? "",
    combinarAntes: servico?.combinarAntes ?? "",
  }));
  const [v, setV] = useState(inicial);
  const mudar = (p: Partial<typeof inicial>) => setV((a) => ({ ...a, ...p }));
  const [erroDaDuracao, setErroDaDuracao] = useState<string | null>(null);
  const { enviar, enviando, erro } = useEnvio();
  const sujo = (Object.keys(inicial) as (keyof typeof inicial)[]).some((k) => v[k] !== inicial[k]);
  useEffect(() => {
    onSujo(sujo);
    return () => onSujo(false);
  }, [sujo, onSujo]);
  const escopo = servico ? `salvar-servico:${servico.id}` : "criar-servico";

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const nome = v.nome.trim();
    if (!nome) return;
    const minutos = Number(v.duracao);
    if (v.naAgenda && !(Number.isInteger(minutos) && minutos >= DURACAO_MIN && minutos <= DURACAO_MAX)) {
      return setErroDaDuracao(`Informe uma duração de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`);
    }
    const textos = { descricao: v.descricao.trim(), inclui: v.inclui.trim(), combinarAntes: v.combinarAntes.trim() };
    // Out of the agenda the duration is not sent: the saved one stays for when it returns.
    const corpo = { nome, preco: v.preco, naAgenda: v.naAgenda, ...(v.naAgenda ? { duracaoMin: minutos } : {}), ...textos };
    let id = servico?.id ?? 0;
    const r = await enviar(escopo, async (chave) => {
      if (servico) await fonte.salvarServico(servico.id, { chave, ...corpo });
      else id = (await fonte.criarServico({ chave, ...corpo })).servicoId;
    });
    if (!r.ok) return;
    await atualizar();
    confirmar("Serviço salvo");
    onSalvo({
      id,
      nome,
      preco: v.preco,
      naAgenda: v.naAgenda,
      duracaoMin: v.naAgenda ? minutos : (servico?.duracaoMin ?? null),
      descricao: limpo(v.descricao),
      inclui: limpo(v.inclui),
      combinarAntes: limpo(v.combinarAntes),
    });
  }

  return (
    <Dialogo
      titulo={servico ? "Editar serviço" : "Novo serviço"}
      onFechar={onFechar}
      sujo={sujo}
      travado={!!enviando}
      data-financeiro="servico-edicao"
      rodape={
        <Button type="submit" form={form} size="field" className="px-5 max-md:h-11" disabled={!v.nome.trim()} carregando={!!enviando}>
          Salvar serviço
        </Button>
      }
    >
      {!erro && !enviando && <AvisoSemResposta escopo={escopo} confira="Confira se a mudança já aparece antes de salvar de novo." />}
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
      <form id={form} onSubmit={(e) => void salvar(e)} className="flex flex-col gap-4" noValidate>
        <Campo rotulo="Nome">
          <Input value={v.nome} onChange={(e) => mudar({ nome: e.target.value })} maxLength={NOME_DO_ITEM_MAXIMO} autoFocus={foco === "nome"} />
        </Campo>
        <div className="flex flex-col gap-1">
          <Campo rotulo="Descrição">
            <Textarea
              rows={5}
              value={v.descricao}
              onChange={(e) => mudar({ descricao: e.target.value })}
              maxLength={TEXTOS_DO_SERVICO.descricao}
              placeholder="O que é, o que está incluso e o que a pessoa precisa saber antes."
              autoFocus={foco === "descricao"}
            />
          </Campo>
          <span className="self-end text-legenda tabular-nums text-ink-3" data-servicos="contador">
            {v.descricao.length} de {TEXTOS_DO_SERVICO.descricao}
          </span>
        </div>
        <div className="grid grid-cols-2 items-start gap-3">
          <Campo rotulo="Valor (R$)">
            <CampoDeValor valor={v.preco} aoMudar={(preco) => mudar({ preco })} placeholder="Sem valor" />
          </Campo>
          {v.naAgenda && (
            <Campo rotulo="Duração (minutos)" erro={erroDaDuracao}>
              <Input
                inputMode="numeric"
                value={v.duracao}
                onChange={(e) => {
                  mudar({ duracao: e.target.value.replace(/\D/g, "") });
                  setErroDaDuracao(null);
                }}
                maxLength={3}
                autoFocus={foco === "duracao"}
                aria-invalid={!!erroDaDuracao || undefined}
                className="tabular-nums"
              />
            </Campo>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-line-soft pb-4">
          <span className="text-corpo">A agenda oferece este serviço</span>
          <Chave
            ligada={v.naAgenda}
            rotulo="A agenda oferece este serviço"
            aoMudar={(naAgenda) => {
              mudar({ naAgenda });
              setErroDaDuracao(null);
            }}
          />
        </div>
        <Campo rotulo="O que inclui, um por linha">
          <Textarea rows={4} value={v.inclui} onChange={(e) => mudar({ inclui: e.target.value })} maxLength={TEXTOS_DO_SERVICO.inclui} />
        </Campo>
        <Campo rotulo="Combinar antes">
          <Input
            value={v.combinarAntes}
            onChange={(e) => mudar({ combinarAntes: e.target.value })}
            maxLength={TEXTOS_DO_SERVICO.combinarAntes}
            placeholder="Ex.: chegar 10 minutos antes"
          />
        </Campo>
      </form>
    </Dialogo>
  );
}

export function DialogoDeRemocao({ servico, onRemovido, onFechar }: { servico: Servico; onRemovido: () => void; onFechar: () => void }) {
  const { fonte, confirmar } = useFinanceiro();
  const atualizar = useAtualizarServicos();
  const { enviar, enviando, erro } = useEnvio<"remover">();
  const escopo = `remover-servico:${servico.id}`;

  async function remover() {
    const r = await enviar(escopo, async (chave) => void (await fonte.removerServico(servico.id, { chave })), "remover");
    if (!r.ok) return;
    await atualizar();
    confirmar("Serviço removido");
    onRemovido();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !enviando && onFechar()}>
      <DialogContent data-financeiro="confirmar-remocao">
        <DialogTitle>Remover este serviço?</DialogTitle>
        <DialogDescription className="mt-2 break-words">
          “{servico.nome}” sai da lista. Os horários já marcados continuam.
        </DialogDescription>
        {!erro && !enviando && (
          <div className="mt-3 empty:hidden">
            <AvisoSemResposta escopo={escopo} confira="Confira se o serviço já saiu antes de remover de novo." />
          </div>
        )}
        {erro && (
          <p role="alert" className="mt-3 text-apoio text-danger-ink">
            {erro}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="field" className="px-4 max-md:h-11" disabled={!!enviando} onClick={onFechar}>
            Cancelar
          </Button>
          <Button variant="danger" size="field" className="px-4 max-md:h-11" carregando={!!enviando} onClick={() => void remover()}>
            Remover
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

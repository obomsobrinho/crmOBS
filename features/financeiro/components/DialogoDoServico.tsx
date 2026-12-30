"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DURACAO_MAX, DURACAO_MIN } from "@/lib/agenda";
import { NOME_DO_ITEM_MAXIMO } from "@/lib/financeiro";
import type { Servico } from "../api/fonte";
import { useAtualizarServicos } from "../hooks/useFinanceiro";
import { Chave } from "./ConfiguracoesPecas";
import { useFinanceiro } from "./contexto";
import { useEnvio } from "./envio";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo } from "./pecas";

/**
 * Create (no `servico`) or edit one. A refusal keeps what was typed. `ligarAgenda`: opened by the
 * switch of a service with no duration, so it comes on and the duration is asked.
 */
export default function DialogoDoServico({
  servico,
  ligarAgenda = false,
  onFechar,
}: {
  servico?: Servico;
  ligarAgenda?: boolean;
  onFechar: () => void;
}) {
  const { fonte, confirmar } = useFinanceiro();
  const atualizar = useAtualizarServicos();
  const form = useId();
  const [inicial] = useState(() => ({
    nome: servico?.nome ?? "",
    preco: servico?.preco ?? null,
    naAgenda: ligarAgenda || (servico?.naAgenda ?? false),
    duracao: servico?.duracaoMin ? String(servico.duracaoMin) : "",
  }));
  const [nome, setNome] = useState(inicial.nome);
  const [preco, setPreco] = useState(inicial.preco);
  const [naAgenda, setNaAgenda] = useState(inicial.naAgenda);
  const [duracao, setDuracao] = useState(inicial.duracao);
  const [erroDaDuracao, setErroDaDuracao] = useState<string | null>(null);
  const { enviar, enviando, erro } = useEnvio();
  const sujo = nome !== inicial.nome || preco !== inicial.preco || naAgenda !== inicial.naAgenda || duracao !== inicial.duracao;
  const escopo = servico ? `salvar-servico:${servico.id}` : "criar-servico";

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    const minutos = Number(duracao);
    if (naAgenda && !(Number.isInteger(minutos) && minutos >= DURACAO_MIN && minutos <= DURACAO_MAX)) {
      return setErroDaDuracao(`Informe uma duração de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`);
    }
    // Out of the agenda the duration is not sent: the saved one stays for when it returns.
    const corpo = { nome: nome.trim(), preco, naAgenda, ...(naAgenda ? { duracaoMin: minutos } : {}) };
    const r = await enviar(escopo, async (chave) => {
      await (servico ? fonte.salvarServico(servico.id, { chave, ...corpo }) : fonte.criarServico({ chave, ...corpo }));
    });
    if (!r.ok) return;
    await atualizar();
    confirmar("Serviço salvo");
    onFechar();
  }

  return (
    <Dialogo
      titulo={servico ? "Editar serviço" : "Novo serviço"}
      onFechar={onFechar}
      sujo={sujo}
      travado={!!enviando}
      data-financeiro="servico-edicao"
      rodape={
        <Button type="submit" form={form} size="field" className="px-5 max-md:h-11" disabled={!nome.trim()} carregando={!!enviando}>
          Salvar
        </Button>
      }
    >
      {!erro && !enviando && <AvisoSemResposta escopo={escopo} confira="Confira se a mudança já aparece antes de salvar de novo." />}
      <form id={form} onSubmit={(e) => void salvar(e)} className="flex flex-col gap-4" noValidate>
        <div className="flex gap-3 max-sm:flex-col">
          <div className="min-w-0 flex-1">
            <Campo rotulo="Nome">
              <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_DO_ITEM_MAXIMO} autoFocus={!ligarAgenda} />
            </Campo>
          </div>
          <div className="w-36 shrink-0 max-sm:w-full">
            <Campo rotulo="Valor (R$)">
              <CampoDeValor valor={preco} aoMudar={setPreco} placeholder="Sem valor" />
            </Campo>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-t border-line-soft pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-corpo">A agenda oferece este serviço</span>
            <Chave
              ligada={naAgenda}
              rotulo="A agenda oferece este serviço"
              aoMudar={(v) => {
                setNaAgenda(v);
                setErroDaDuracao(null);
              }}
            />
          </div>
          {naAgenda && (
            <div className="w-40">
              <Campo rotulo="Duração (minutos)" erro={erroDaDuracao}>
                <Input
                  inputMode="numeric"
                  value={duracao}
                  onChange={(e) => {
                    setDuracao(e.target.value.replace(/\D/g, ""));
                    setErroDaDuracao(null);
                  }}
                  maxLength={3}
                  autoFocus={ligarAgenda}
                  aria-invalid={!!erroDaDuracao || undefined}
                  className="tabular-nums"
                />
              </Campo>
            </div>
          )}
        </div>
      </form>
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
    </Dialogo>
  );
}

export function DialogoDeRemocao({ servico, onFechar }: { servico: Servico; onFechar: () => void }) {
  const { fonte, confirmar } = useFinanceiro();
  const atualizar = useAtualizarServicos();
  const { enviar, enviando, erro } = useEnvio<"remover">();
  const escopo = `remover-servico:${servico.id}`;

  async function remover() {
    const r = await enviar(escopo, async (chave) => void (await fonte.removerServico(servico.id, { chave })), "remover");
    if (!r.ok) return;
    await atualizar();
    confirmar("Serviço removido");
    onFechar();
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

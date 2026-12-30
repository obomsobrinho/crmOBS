"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { Paginacao } from "@/components/ui/paginacao";
import { DURACAO_MAX, DURACAO_MIN } from "@/lib/agenda";
import { NOME_DO_ITEM_MAXIMO, PAGINA_FINANCEIRO, dinheiro } from "@/lib/financeiro";
import { useDebounce } from "@/lib/use-debounce";
import type { Servico } from "../api/fonte";
import { useAtualizarServicos, useServicos } from "../hooks/useFinanceiro";
import type { EstadoDaAba } from "./ConfiguracoesDialogo";
import { Chave } from "./ConfiguracoesPecas";
import { useFinanceiro } from "./contexto";
import { useEnvio } from "./envio";
import { AvisoSemResposta, Campo, CampoDeValor } from "./pecas";

/** The company's services, the same ones of the agenda: search, create, edit, remove. 10 at a time. */
export default function ConfiguracoesServicos({ onEstado }: { onEstado: (e: EstadoDaAba) => void }) {
  const { fonte } = useFinanceiro();
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const q = useServicos(fonte, useDebounce(busca.trim(), 300), { pagina, aoMudar: setPagina });
  const [aberto, setAberto] = useState<number | "novo" | null>(null);
  const fechar = () => setAberto(null);

  return (
    <>
      <CampoBusca valor={busca} aoMudar={(v) => (setBusca(v), setPagina(1))} placeholder="Buscar serviço" rotulo="Buscar serviço" className="max-md:h-11" />
      {aberto === "novo" ? (
        <div className="rounded-lg border border-line-soft">
          <Edicao onEstado={onEstado} onFechar={fechar} />
        </div>
      ) : (
        <Button variant="link" size="link" className="self-start max-md:h-11" onClick={() => setAberto("novo")}>
          <Plus size={14} />
          Novo serviço
        </Button>
      )}
      {q.isError && !q.itens.length ? (
        <ErroDoBloco frase="Não deu para carregar os serviços." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : q.isPending ? (
        <p className="text-apoio text-ink-3">Carregando…</p>
      ) : q.itens.length === 0 ? (
        <p className="text-apoio text-ink-3">{busca.trim() ? "Nenhum serviço com esse nome." : "Nenhum serviço salvo."}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
          {q.itens.map((s) =>
            aberto === s.id ? (
              <li key={s.id}>
                <Edicao servico={s} onEstado={onEstado} onFechar={fechar} />
              </li>
            ) : (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2" data-financeiro="servico">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-apoio">{s.nome}</p>
                  <p className="text-legenda text-ink-3">{s.naAgenda ? `Atende na agenda, ${s.duracaoMin} min` : "Fora da agenda"}</p>
                </div>
                <span className="shrink-0 text-apoio tabular-nums text-ink-2">{s.preco === null ? "Sem valor" : dinheiro(s.preco)}</span>
                <Button variant="link" size="link" className="max-md:h-11" aria-label={`Editar ${s.nome}`} onClick={() => setAberto(s.id)}>
                  Editar
                </Button>
              </li>
            )
          )}
        </ul>
      )}
      {q.total > 0 && <Paginacao pagina={pagina} porPagina={PAGINA_FINANCEIRO} total={q.total} aoMudar={setPagina} />}
    </>
  );
}

/** Create (no `servico`) or edit one. A refusal keeps what was typed. */
function Edicao({
  servico,
  onFechar,
  onEstado,
}: {
  servico?: Servico;
  onFechar: () => void;
  onEstado: (e: EstadoDaAba) => void;
}) {
  const { fonte, confirmar } = useFinanceiro();
  const atualizar = useAtualizarServicos();
  const inicial = {
    nome: servico?.nome ?? "",
    preco: servico?.preco ?? null,
    naAgenda: servico?.naAgenda ?? false,
    duracao: servico?.duracaoMin ? String(servico.duracaoMin) : "",
  };
  const [nome, setNome] = useState(inicial.nome);
  const [preco, setPreco] = useState(inicial.preco);
  const [naAgenda, setNaAgenda] = useState(inicial.naAgenda);
  const [duracao, setDuracao] = useState(inicial.duracao);
  const [erroDaDuracao, setErroDaDuracao] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const { enviar: mandar, enviando, erro } = useEnvio<"salvar" | "remover">();
  const sujo = nome !== inicial.nome || preco !== inicial.preco || naAgenda !== inicial.naAgenda || duracao !== inicial.duracao;
  const travado = !!enviando;
  useEffect(() => onEstado({ sujo, travado }), [sujo, travado, onEstado]);
  // Leaving the editor (saved, canceled or filtered out by the search) leaves nothing typed behind.
  useEffect(() => () => onEstado({ sujo: false, travado: false }), [onEstado]);
  const escopo = servico ? `salvar-servico:${servico.id}` : "criar-servico";

  async function salvar() {
    const minutos = Number(duracao);
    if (naAgenda && !(Number.isInteger(minutos) && minutos >= DURACAO_MIN && minutos <= DURACAO_MAX)) {
      return setErroDaDuracao(`Informe uma duração de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`);
    }
    // Out of the agenda the duration is not sent: the saved one stays for when it returns.
    const corpo = { nome: nome.trim(), preco, naAgenda, ...(naAgenda ? { duracaoMin: minutos } : {}) };
    const r = await mandar(escopo, async (chave) => {
      await (servico ? fonte.salvarServico(servico.id, { chave, ...corpo }) : fonte.criarServico({ chave, ...corpo }));
    });
    if (!r.ok) return;
    await atualizar();
    confirmar("Serviço salvo");
    onFechar();
  }

  async function remover() {
    const r = await mandar(`remover-servico:${servico!.id}`, async (chave) => void (await fonte.removerServico(servico!.id, { chave })), "remover");
    if (!r.ok) return setConfirmando(false);
    await atualizar();
    confirmar("Serviço removido");
    onFechar();
  }

  return (
    <div className="flex flex-col gap-2 bg-bloco px-3 py-2" data-financeiro="servico-edicao">
      {!erro && !enviando && (
        <>
          <AvisoSemResposta escopo={escopo} confira="Confira se a mudança já aparece antes de salvar de novo." />
          {servico && <AvisoSemResposta escopo={`remover-servico:${servico.id}`} confira="Confira se o serviço já saiu antes de remover de novo." />}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <Campo rotulo="Nome">
            <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_DO_ITEM_MAXIMO} />
          </Campo>
        </div>
        <div className="w-28 shrink-0">
          <Campo rotulo="Valor (R$)">
            <CampoDeValor valor={preco} aoMudar={setPreco} placeholder="Sem valor" />
          </Campo>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-apoio">Atende na agenda</span>
        <Chave
          ligada={naAgenda}
          rotulo="Atende na agenda"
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
              className="tabular-nums"
            />
          </Campo>
        </div>
      )}
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
      {confirmando ? (
        <div className="flex flex-wrap items-center justify-end gap-2" data-financeiro="confirmar-remocao">
          <p className="mr-auto text-apoio">Remover este serviço? Os horários já marcados continuam.</p>
          <Button variant="ghost" size="control" className="max-md:h-11" disabled={travado} onClick={() => setConfirmando(false)}>
            Não
          </Button>
          <Button variant="danger" size="control" className="max-md:h-11" carregando={enviando === "remover"} onClick={() => void remover()}>
            Sim, remover
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {servico && (
            <Button variant="danger-ghost" size="control" className="mr-auto max-md:h-11" disabled={travado} onClick={() => setConfirmando(true)}>
              Remover
            </Button>
          )}
          <Button variant="ghost" size="control" className="max-md:h-11" disabled={travado} onClick={onFechar}>
            Cancelar
          </Button>
          <Button size="control" className="max-md:h-11" disabled={!nome.trim()} carregando={enviando === "salvar"} onClick={() => void salvar()}>
            Salvar
          </Button>
        </div>
      )}
    </div>
  );
}

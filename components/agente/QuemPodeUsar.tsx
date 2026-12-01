"use client";

import { useState } from "react";
import { Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { resumoDoAcesso, type QuemPodeUsar as Acesso } from "@/lib/acesso-do-agente";

// QUEM PODE USAR um documento da base ou uma mídia do agente (01/12/2026, plano
// docs/plano-agentes-por-campanha.md, seção 7; dono, D2): "Todos os agentes" ou "Só estes".
// Só aparece nas empresas do dono do produto (a página decide no servidor e as rotas
// conferem de novo). A regra que o turno aplica mora em lib/acesso-do-agente.ts.

/** Um agente que pode ser escolhido (os não arquivados da empresa; o padrão primeiro). */
export interface AgenteParaEscolher {
  id: string;
  nome: string;
  padrao: boolean;
}

/** O seletor dentro do formulário (cadastro de mídia) e do diálogo (linha do documento). */
export function EscolhaDeAgentes({
  valor,
  onValor,
  agentes,
  nomeDoCampo,
}: {
  valor: Acesso;
  onValor: (v: Acesso) => void;
  agentes: readonly AgenteParaEscolher[];
  nomeDoCampo: string;
}) {
  const marcados = valor.todos ? [] : valor.agentes;
  return (
    <div className="space-y-3" data-slot="escolha-de-agentes">
      <div className="flex flex-wrap gap-2" role="group" aria-label={nomeDoCampo}>
        <Button
          variant="alternavel"
          aria-pressed={valor.todos}
          className="rounded-full"
          data-opcao="todos"
          onClick={() => onValor({ todos: true })}
        >
          Todos os agentes
        </Button>
        <Button
          variant="alternavel"
          aria-pressed={!valor.todos}
          className="rounded-full"
          data-opcao="so-estes"
          onClick={() => onValor({ todos: false, agentes: marcados })}
        >
          Só estes
        </Button>
      </div>
      {!valor.todos && (
        <ul className="space-y-1" data-slot="lista-de-agentes">
          {agentes.map((a) => {
            const id = `${nomeDoCampo}-${a.id}`;
            const marcado = marcados.includes(a.id);
            return (
              <li key={a.id} className="flex items-center gap-2 rounded-lg px-1 py-1.5">
                <Checkbox
                  id={id}
                  checked={marcado}
                  onCheckedChange={(v) =>
                    onValor({
                      todos: false,
                      agentes: v === true ? [...marcados, a.id] : marcados.filter((x) => x !== a.id),
                    })
                  }
                />
                <label htmlFor={id} className="cursor-pointer text-apoio">
                  {a.nome}
                  {a.padrao && <span className="ml-1.5 text-legenda text-ink-3">(padrão)</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {!valor.todos && marcados.length === 0 && (
        <p className="text-legenda text-ink-3">Marque pelo menos um agente.</p>
      )}
    </div>
  );
}

/**
 * O resumo numa linha ("Todos os agentes", "Só Sites para chalés") que abre o diálogo e
 * grava em `PUT /api/clients/[id]/acesso`. `preview` (/design) valida e não grava.
 */
export default function QuemPodeUsar({
  clientId,
  tipo,
  itemId,
  itemNome,
  valor,
  onValor,
  agentes,
  preview = false,
}: {
  clientId: string;
  tipo: "documento" | "midia";
  itemId: string;
  itemNome: string;
  valor: Acesso;
  onValor: (v: Acesso) => void;
  agentes: readonly AgenteParaEscolher[];
  preview?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<Acesso>(valor);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const semNinguem = !rascunho.todos && rascunho.agentes.length === 0;

  async function salvar() {
    if (semNinguem) return;
    setErro(null);
    if (preview) {
      onValor(rascunho);
      setAberto(false);
      return;
    }
    setSalvando(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/acesso`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, id: itemId, acesso: rascunho }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; acesso?: Acesso };
      if (!res.ok || !d.acesso) {
        setErro(d.error ?? "Não foi possível gravar quem pode usar.");
        return;
      }
      onValor(d.acesso);
      setAberto(false);
    } catch {
      setErro("Não foi possível contatar o servidor.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <Button
        variant="link-discreto"
        size="link"
        data-slot="quem-pode-usar"
        data-todos={valor.todos ? "sim" : "nao"}
        onClick={() => {
          setRascunho(valor);
          setErro(null);
          setAberto(true);
        }}
        aria-label={`Quem pode usar ${itemNome}: ${resumoDoAcesso(valor, agentes)}`}
      >
        <Users size={12} />
        {resumoDoAcesso(valor, agentes)}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent tamanho="gestao" data-dialogo="quem-pode-usar">
          <div className="flex items-start justify-between gap-2 border-b border-line px-5 py-3">
            <div className="min-w-0">
              <DialogTitle>Quem pode usar</DialogTitle>
              <DialogDescription className="truncate">{itemNome}</DialogDescription>
            </div>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-control" aria-label="Fechar">
                <X size={16} />
              </Button>
            </DialogClose>
          </div>
          <AreaRolavel className="min-h-0 flex-1 space-y-4 px-5 py-4">
            <p className="text-apoio text-ink-2">
              {tipo === "documento"
                ? "Os agentes que podem responder com base neste documento."
                : "Os agentes que podem enviar esta mídia."}
            </p>
            <EscolhaDeAgentes valor={rascunho} onValor={setRascunho} agentes={agentes} nomeDoCampo={`acesso-${tipo}-${itemId}`} />
            {erro && <Aviso tom="danger">{erro}</Aviso>}
          </AreaRolavel>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <DialogClose asChild>
              <Button variant="outline" size="field" className="px-4">
                Cancelar
              </Button>
            </DialogClose>
            <Button size="field" className="px-4" onClick={salvar} carregando={salvando} disabled={semNinguem}>
              Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

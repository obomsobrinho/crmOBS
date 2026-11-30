"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EllipsisVertical, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Aviso } from "@/components/ui/aviso";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmModal } from "./ui";
import { avatarPair } from "@/lib/inbox";
import { diaMesHoraSP } from "@/lib/fuso";
import { linhasDoCartao, MAX_NOME_DO_AGENTE, type AgenteDaLista } from "@/lib/agentes";

// A LISTA DE AGENTES (27/11/2026, D6 de docs/plano-agentes-por-campanha.md; desenho
// aprovado no canvas "Lista de agentes"). Só empresas do dono do produto (a página decide
// no servidor). 10 por página, "Mostrar mais" pelo cursor; cada ação muda só o cartão
// dela, com a linha que a rota devolve (nada de reler a lista).

type Linha = { id: string; nome: string; ativo: boolean; pode_agendar: boolean; publicado_em: string | null; arquivado_em: string | null; criado_em: string };

async function pedir(url: string, init: RequestInit): Promise<{ agente?: Linha; error?: string; ok: boolean }> {
  try {
    const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
    const json = (await res.json().catch(() => ({}))) as { agente?: Linha; error?: string };
    return { ...json, ok: res.ok };
  } catch {
    return { ok: false, error: "Falha de conexão. Tente de novo." };
  }
}

const daLinha = (l: Linha, campanhas: string[] = []): AgenteDaLista => ({
  id: l.id,
  nome: l.nome,
  padrao: false,
  ativo: l.ativo,
  podeAgendar: l.pode_agendar,
  publicadoEm: l.publicado_em,
  campanhas,
  criadoEm: l.criado_em,
});

export default function ListaDeAgentes({
  clientId,
  inicial,
  temMaisInicial,
  preview = false,
}: {
  clientId: string;
  inicial: AgenteDaLista[];
  temMaisInicial: boolean;
  /** /design: as ações mudam só a tela. */
  preview?: boolean;
}) {
  const router = useRouter();
  const [agentes, setAgentes] = useState(inicial);
  const [temMais, setTemMais] = useState(temMaisInicial);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // O diálogo do nome serve aos dois: novo agente e renomear.
  const [nomeando, setNomeando] = useState<{ agente: AgenteDaLista | null; nome: string } | null>(null);
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [arquivar, setArquivar] = useState<AgenteDaLista | null>(null);

  const url = `/api/clients/${clientId}/agentes`;
  const trocar = (id: string, l: Linha) =>
    setAgentes((xs) => xs.map((a) => (a.id === id ? { ...daLinha(l, a.campanhas), padrao: a.padrao, ativo: a.padrao ? a.ativo : l.ativo, podeAgendar: a.padrao ? null : l.pode_agendar, publicadoEm: a.padrao ? a.publicadoEm : l.publicado_em } : a)));

  async function mostrarMais() {
    const ultimo = agentes[agentes.length - 1];
    if (!ultimo || preview) return;
    setCarregandoMais(true);
    setErro(null);
    const q = new URLSearchParams({ depois: ultimo.criadoEm, id: ultimo.id });
    try {
      const res = await fetch(`${url}?${q}`);
      const json = (await res.json()) as { agentes?: AgenteDaLista[]; temMais?: boolean; error?: string };
      if (!res.ok || !json.agentes) setErro(json.error ?? "Não foi possível ler mais agentes.");
      else {
        setAgentes((xs) => [...xs, ...json.agentes!.filter((n) => !xs.some((a) => a.id === n.id))]);
        setTemMais(!!json.temMais);
      }
    } catch {
      setErro("Falha de conexão. Tente de novo.");
    }
    setCarregandoMais(false);
  }

  async function salvarNome() {
    if (!nomeando) return;
    setErro(null);
    if (preview) {
      if (nomeando.agente) setAgentes((xs) => xs.map((a) => (a.id === nomeando.agente!.id ? { ...a, nome: nomeando.nome.trim() } : a)));
      setNomeando(null);
      return;
    }
    setSalvandoNome(true);
    const r = nomeando.agente
      ? await pedir(url, { method: "PATCH", body: JSON.stringify({ agenteId: nomeando.agente.id, acao: "renomear", nome: nomeando.nome }) })
      : await pedir(url, { method: "POST", body: JSON.stringify({ nome: nomeando.nome }) });
    setSalvandoNome(false);
    if (!r.ok || !r.agente) {
      setErro(r.error ?? "Não foi possível salvar o nome.");
      return;
    }
    if (nomeando.agente) {
      trocar(nomeando.agente.id, r.agente);
      setNomeando(null);
    } else {
      // Agente novo nasce em branco e desligado: abre o formulário dele.
      router.push(`/agente?agente=${r.agente.id}`);
    }
  }

  async function duplicar(a: AgenteDaLista) {
    setErro(null);
    if (preview) return;
    const r = await pedir(url, { method: "POST", body: JSON.stringify({ duplicarDe: a.padrao ? "padrao" : a.id }) });
    if (!r.ok || !r.agente) setErro(r.error ?? "Não foi possível duplicar.");
    else setAgentes((xs) => [...xs, daLinha(r.agente!)]);
  }

  async function confirmarArquivar() {
    const a = arquivar;
    setArquivar(null);
    if (!a) return;
    setErro(null);
    if (!preview) {
      const r = await pedir(url, { method: "PATCH", body: JSON.stringify({ agenteId: a.id, acao: "arquivar" }) });
      if (!r.ok) {
        setErro(r.error ?? "Não foi possível arquivar.");
        return;
      }
    }
    setAgentes((xs) => xs.filter((x) => x.id !== a.id));
  }

  return (
    <div className="flex flex-col gap-6" data-slot="lista-de-agentes">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-pagina">Agentes</h1>
          <p className="text-apoio text-ink-2">
            Todos atendem no mesmo número. Quem veio de uma campanha fala com o agente dela; o resto, com o padrão.
          </p>
        </div>
        <Button variant="brand" onClick={() => setNomeando({ agente: null, nome: "" })} data-slot="novo-agente">
          <Plus size={16} /> Novo agente
        </Button>
      </div>

      {erro && (
        <Aviso tom="danger" role="alert">
          {erro}
        </Aviso>
      )}

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agentes.map((a) => {
          const cor = avatarPair(a.id);
          return (
            <li key={a.id}>
              <Card variant="secao" className="flex h-full flex-col gap-3" data-slot="cartao-agente" data-padrao={a.padrao ? "" : undefined}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar size="lg">
                      <AvatarFallback style={cor}>{a.nome.trim().charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <Link href={`/agente?agente=${a.id}`} className="min-w-0 truncate text-cartao font-semibold text-ink">
                      {a.nome}
                    </Link>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {a.padrao && <Badge variant="contorno">Padrão</Badge>}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="none" aria-label={`Mais ações de ${a.nome}`} className="size-9 rounded-lg text-ink-2">
                          <EllipsisVertical size={18} />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem asChild>
                          <Link href={`/agente?agente=${a.id}`}>Abrir</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void duplicar(a)}>Duplicar</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setNomeando({ agente: a, nome: a.nome })}>Renomear</DropdownMenuItem>
                        {!a.padrao && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="perigo" onSelect={() => setArquivar(a)}>
                              Arquivar
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <Badge variant={a.ativo ? "estado-bom" : "estado-neutro"} className="self-start" data-slot="estado-agente">
                  {a.ativo ? "Agente ativo" : "Desativado"}
                </Badge>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-line-soft pt-3 text-legenda">
                  {linhasDoCartao(a, diaMesHoraSP).map((l) => (
                    <div key={l.rotulo} className="contents">
                      <dt className="text-ink-3">{l.rotulo}</dt>
                      <dd className="text-ink">{l.valor}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </li>
          );
        })}
      </ul>

      {temMais && (
        <Button variant="outline" className="self-center" onClick={() => void mostrarMais()} carregando={carregandoMais}>
          Mostrar mais
        </Button>
      )}

      <Dialog open={nomeando !== null} onOpenChange={(v) => !v && setNomeando(null)}>
        <DialogContent>
          <DialogTitle>{nomeando?.agente ? "Renomear agente" : "Novo agente"}</DialogTitle>
          <DialogDescription>
            {nomeando?.agente
              ? "O nome aparece na lista, nos avisos e na escolha da campanha."
              : "Ele nasce em branco e desligado. Depois de configurar, ligue na chave."}
          </DialogDescription>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void salvarNome();
            }}
          >
            <Input
              aria-label="Nome do agente"
              value={nomeando?.nome ?? ""}
              maxLength={MAX_NOME_DO_AGENTE}
              onChange={(e) => setNomeando((n) => (n ? { ...n, nome: e.target.value } : n))}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setNomeando(null)}>
                Cancelar
              </Button>
              <Button type="submit" variant="brand" carregando={salvandoNome} disabled={!nomeando?.nome.trim()}>
                {nomeando?.agente ? "Salvar nome" : "Criar agente"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        aberto={arquivar !== null}
        title={`Arquivar ${arquivar?.nome ?? "o agente"}?`}
        body="Ele é desligado e sai da lista. Uma campanha que o escolheu passa a ser atendida pelo agente padrão. Nada é apagado."
        confirmLabel="Arquivar"
        onCancel={() => setArquivar(null)}
        onConfirm={() => void confirmarArquivar()}
      />
    </div>
  );
}

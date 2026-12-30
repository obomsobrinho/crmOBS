"use client";

import { useState } from "react";
import {
  UserPlus,
  Trash2,
  ShieldCheck,
  User,
  AlertTriangle,
  EllipsisVertical,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import AvatarMembro from "@/components/AvatarMembro";
import { AcoesDaLinha, Celula, Linha, NomeDaLinha, Tabela } from "@/components/tabela";
import { createClient } from "@/lib/supabase/client";
import {
  fetchMembers,
  memberName,
  roleLabel,
  type Member,
} from "@/lib/team";
import { Button } from "@/components/ui/button";
import {
  AreaRolavel,
  DISSOLVER_LISTA,
} from "@/components/ui/dissolver-rolagem";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Gestão de equipe: dono convida por e-mail, define papel e remove membros.
// Atendente vê a lista mas não age. Writes vão por /api/team/* (service_role);
// aqui só o gate visual, o servidor reforça o papel.
export default function TeamManager({
  initialMembers,
  myRole,
  myUserId,
  preview = false,
}: {
  initialMembers: Member[];
  myRole: string | null;
  myUserId: string;
  /** No /design (sem login) simula as ações em memória. */
  preview?: boolean;
}) {
  const isOwner = myRole === "dono";
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"atendente" | "dono">("atendente");
  const [inviting, setInviting] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );
  const [toRemove, setToRemove] = useState<Member | null>(null);

  async function refresh() {
    if (preview) return;
    const next = await fetchMembers(createClient());
    if (next.length) setMembers(next);
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const mail = email.trim().toLowerCase();
    if (!mail) return;
    if (preview) {
      setMembers((m) => [...m, { userId: crypto.randomUUID(), email: mail, role }]);
      setMsg({ kind: "ok", text: `Convite simulado para ${mail}.` });
      setEmail("");
      return;
    }
    setInviting(true);
    try {
      const res = await fetch("/api/team/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: mail, role }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg({ kind: "err", text: data.error ?? "falha ao enviar o convite" });
        return;
      }
      setMsg({ kind: "ok", text: `Convite enviado para ${mail}.` });
      setEmail("");
      await refresh();
    } finally {
      setInviting(false);
    }
  }

  async function remove(m: Member) {
    setToRemove(null);
    setMsg(null);
    if (preview) {
      setMembers((list) => list.filter((x) => x.userId !== m.userId));
      return;
    }
    const res = await fetch("/api/team/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: m.userId }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setMsg({ kind: "err", text: data.error ?? "falha ao remover o membro" });
      return;
    }
    await refresh();
  }

  return (
    <AreaRolavel
      tamanho={DISSOLVER_LISTA}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-5"
    >
      {isOwner && (
        // Sem caixa: o convite é um apoio da lista, e um fio basta para separar os
        // dois. A largura máxima evita um campo de e-mail de tela inteira.
        <form onSubmit={invite} className="border-b border-line pb-5">
          <div className="mb-3 flex items-center gap-2 text-apoio font-semibold">
            <UserPlus size={16} className="text-ink-3" />
            Convidar por e-mail
          </div>
          <div className="flex max-w-2xl flex-col gap-2 sm:flex-row">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="pessoa@empresa.com"
              aria-label="E-mail do convidado"
              // `sm:` porque abaixo dele a linha vira COLUNA, e `flex-1` numa
              // coluna zera a base da altura: o campo nascia mais baixo que o
              // seletor ao lado.
              className="sm:flex-1"
            />
            <Select
              value={role}
              onValueChange={(v) => setRole(v as "atendente" | "dono")}
            >
              <SelectTrigger size="field" aria-label="Papel do convidado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="atendente">Atendente</SelectItem>
                <SelectItem value="dono">Dono</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="submit"
              size="field"
              carregando={inviting}
              disabled={!email.trim()}
              className="px-4"
            >
              {inviting ? "Enviando…" : "Convidar"}
            </Button>
          </div>
          <p className="mt-2 text-legenda text-ink-3">
            A pessoa recebe um link por e-mail para definir a própria senha e entrar.
          </p>
          {msg && (
            <p
              className={`mt-2 text-apoio [overflow-wrap:anywhere] ${
                msg.kind === "ok" ? "text-ok-ink" : "text-danger-ink"
              }`}
            >
              {msg.text}
            </p>
          )}
        </form>
      )}

      <div>
        <div className="mb-2 flex items-baseline gap-2">
          {/* Título de nível 2 (`text-cartao`): encabeça a lista de membros,
              que é bloco com estrutura própria. Ver
              docs/design-system/fundamentos-tipografia.md. */}
          <h2 className="text-cartao text-ink">Membros</h2>
          <span className="text-legenda tabular-nums text-ink-3">
            {members.length}
          </span>
        </div>
        <Tabela
          rotulo="Membros da equipe"
          colunas={[
            { titulo: "Membro" },
            { titulo: "Papel", largura: "w-32" },
            ...(isOwner ? [{ titulo: "Ação", largura: "w-14", oculto: true }] : []),
          ]}
        >
          {members.map((m) => {
            const isSelf = m.userId === myUserId;
            const owner = m.role === "dono";
            return (
              // Estreita: avatar, nome, papel e ação em cima, o e-mail numa linha
              // inteira embaixo. Larga: o e-mail volta para baixo do nome.
              <Linha
                key={m.userId}
                data-slot="equipe-linha"
                className="grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-y-1 hover:bg-transparent"
              >
                <Celula papel="nome" className="contents @xl:table-cell">
                  <div className="contents @xl:grid @xl:grid-cols-[auto_minmax(0,1fr)] @xl:items-center @xl:gap-x-3">
                    <AvatarMembro
                      size="md"
                      email={m.email}
                      className="col-start-1 row-start-1 @xl:row-span-2"
                    />
                    <div className="col-start-2 row-start-1 flex min-w-0 items-center gap-2">
                      <span className="min-w-0 capitalize">
                        <NomeDaLinha nome={memberName(m.email)} />
                      </span>
                      {isSelf && (
                        <span className="shrink-0 rounded-full bg-[var(--active-bg)] px-1.5 py-0.5 text-legenda text-ink-2">
                          você
                        </span>
                      )}
                    </div>
                    <div
                      data-slot="equipe-email"
                      className="col-span-4 row-start-2 text-legenda text-ink-3 [overflow-wrap:anywhere] @xl:col-span-1 @xl:col-start-2 @xl:row-start-2"
                    >
                      {m.email}
                    </div>
                  </div>
                </Celula>
                <Celula papel="resto" className="col-start-3 row-start-1 justify-self-end">
                  {/* Dono: par `surface`/`ink` da marca, nunca o `fill` como tinta. */}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-legenda ${
                      owner
                        ? "bg-brand-surface text-brand-ink"
                        : "bg-[var(--active-bg)] text-ink-2"
                    }`}
                  >
                    {owner && <ShieldCheck size={12} />}
                    {roleLabel(m.role)}
                  </span>
                </Celula>
                {isOwner && (
                  <Celula papel="acao" className="col-start-4 row-span-1 row-start-1 w-9 self-center @xl:w-auto">
                    {!isSelf && (
                      <AcoesDaLinha>
                        <Button
                          variant="danger-ghost"
                          size="icon-chrome"
                          onClick={() => setToRemove(m)}
                          aria-label={`Remover ${memberName(m.email)}`}
                          title="Remover do time"
                          className="max-md:hidden"
                        >
                          <Trash2 size={15} />
                        </Button>
                        {/* Celular: remover mora num menu da linha (desenho do
                            mobile), para a lixeira não ficar a um toque torto do
                            dedo. Abre a MESMA confirmação do desktop. */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="none"
                              aria-label={`Ações para ${memberName(m.email)}`}
                              className="-mr-2 size-11 shrink-0 rounded-lg text-ink-2 md:hidden"
                            >
                              <EllipsisVertical size={18} />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem
                              onSelect={() => setToRemove(m)}
                              className="min-h-11 text-danger-ink focus:text-danger-ink"
                            >
                              <Trash2 size={15} />
                              Remover do time
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </AcoesDaLinha>
                    )}
                  </Celula>
                )}
              </Linha>
            );
          })}
        </Tabela>
        {!isOwner && (
          <p className="mt-2 text-legenda text-ink-3">
            <User size={12} className="mr-1 inline" />
            Só o dono da conta pode convidar ou remover membros.
          </p>
        )}
      </div>

      <Dialog
        open={toRemove !== null}
        onOpenChange={(aberto) => {
          if (!aberto) setToRemove(null);
        }}
      >
        {toRemove && (
          <DialogContent tamanho="confirmacao">
            <div className="mb-2 flex items-center gap-2">
              <AlertTriangle size={18} className="text-warn-ink" />
              <DialogTitle>Remover do time?</DialogTitle>
            </div>
            <DialogDescription className="mb-5">
              {memberName(toRemove.email)} ({toRemove.email}) perde o acesso a esta
              conta. O login continua existindo, mas sem ver as conversas deste
              tenant.
            </DialogDescription>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="outline" size="field" className="px-4">
                  Cancelar
                </Button>
              </DialogClose>
              <Button
                variant="danger"
                size="field"
                className="px-4"
                onClick={() => remove(toRemove)}
              >
                Remover
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </AreaRolavel>
  );
}

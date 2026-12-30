import NavRail from "@/components/NavRail";
import PreviaDosServicos from "@/features/financeiro/components/PreviaDosServicos";
import { NOME_DA_EMPRESA } from "@/features/financeiro/api/memoria";
import { agoraMs } from "@/lib/periodo";

// Preview of /servicos (dev-only, open by the proxy), no database. `?empresa=advocacia`, `?vazio=1`,
// `?muitos=1` (pages), `?pior=1` (long names), `?leitura=1` (blocked company), `?semagenda=1`,
// `?q=`, `?pagina=`, `?falha=` and `?demora=` (`features/financeiro/api/previa.ts`).
export const dynamic = "force-dynamic";

export default async function DesignServicosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const p = await searchParams;
  const empresa = p.empresa === "advocacia" ? "advocacia" : "clinica";
  const agendaAtiva = empresa === "clinica" && p.semagenda !== "1";
  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName={NOME_DA_EMPRESA[empresa]} activeHref="/servicos" role="dono" agendaAtiva={agendaAtiva} />
      <PreviaDosServicos
        key={`${empresa}-${p.vazio}-${p.muitos}-${p.pior}-${p.semagenda}-${p.falha}-${p.demora}`}
        agora={agoraMs()}
        empresa={empresa}
        vazio={p.vazio === "1"}
        muitos={p.muitos === "1"}
        pior={p.pior === "1"}
        leitura={p.leitura === "1"}
        agendaAtiva={agendaAtiva}
        falha={p.falha}
        demora={Number(p.demora) || 0}
      />
    </div>
  );
}

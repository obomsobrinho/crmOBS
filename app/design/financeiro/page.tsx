import NavRail from "@/components/NavRail";
import PreviaDoFinanceiro from "@/features/financeiro/components/PreviaDoFinanceiro";
import { NOME_DA_EMPRESA } from "@/features/financeiro/api/memoria";
import { FORMAS, VEZES_MAXIMO } from "@/lib/financeiro";
import { agoraMs } from "@/lib/periodo";

// Preview of /financeiro (dev-only, open by the proxy), no database. `?empresa=advocacia`,
// `?papel=atendente`, `?vazio=1`, `?muitos=1`, `?leitura=1` (blocked company), `?semagenda=1`,
// `?aba=`, `?agora=` (ISO instant, so the screenshots do not move), `?pior=1` (worst case),
// `?formas=pix,dinheiro` and `?vezes=1` (the payment methods),
// `?simples=1` (without the paid charges that fill the chart),
// `?falha=perdida:receber` and `?demora=` (`features/financeiro/api/previa.ts`), `?relogio=1` (today
// follows the browser clock).
export const dynamic = "force-dynamic";

export default async function DesignFinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const p = await searchParams;
  const fixo = Date.parse(p.agora ?? "");
  const agora = Number.isNaN(fixo) ? agoraMs() : fixo;
  const empresa = p.empresa === "advocacia" ? "advocacia" : "clinica";
  const dono = p.papel !== "atendente";
  const formas = p.formas?.split(",");
  const configuracao =
    formas || p.vezes
      ? { formas: FORMAS.filter((f) => !formas || formas.includes(f)), vezesMaximo: Number(p.vezes) || VEZES_MAXIMO }
      : undefined;
  const agendaAtiva = empresa === "clinica" && p.semagenda !== "1";
  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName={NOME_DA_EMPRESA[empresa]} activeHref="/financeiro" role={dono ? "dono" : "atendente"} agendaAtiva={agendaAtiva} />
      <PreviaDoFinanceiro
        key={`${empresa}-${p.vazio}-${p.muitos}-${p.pior}-${p.papel}-${p.agora}-${p.falha}-${p.demora}-${p.formas}-${p.vezes}`}
        agora={agora}
        empresa={empresa}
        vazio={p.vazio === "1"}
        muitos={p.muitos === "1"}
        dono={dono}
        leitura={p.leitura === "1"}
        agendaAtiva={agendaAtiva}
        pior={p.pior === "1"}
        movimento={p.simples !== "1"}
        falha={p.falha}
        demora={Number(p.demora) || 0}
        relogio={p.relogio === "1"}
        configuracao={configuracao}
      />
    </div>
  );
}

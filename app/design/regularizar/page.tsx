import PreviaDoModal from "./previa";
import { estadoDaUrl } from "../perfil/ficticio";

// Preview de design do modal de cobrança (dev-only, liberado pelo proxy). `?estado=`
// atraso (padrão), encerrado, cancelado, bloqueado (os estados que bloqueiam);
// `?papel=atendente`; `?onde=conversas` para o modal que fecha.
export const dynamic = "force-dynamic";

export default async function DesignRegularizarPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const p = await searchParams;
  const estado = p.estado === undefined ? "atraso" : estadoDaUrl(p.estado);
  return (
    <PreviaDoModal
      estado={estado}
      papel={p.papel === "atendente" ? "atendente" : "dono"}
      onde={p.onde === "conversas" ? "conversas" : "travada"}
    />
  );
}

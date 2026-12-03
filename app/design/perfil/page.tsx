import PreviaDoPerfil from "./previa";
import { estadoDaUrl } from "./ficticio";

// Preview de design do Perfil com Plano e pagamento (dev-only, liberado pelo proxy).
// `?estado=` ativo (padrão), teste, teste-assinado, carencia, atraso, encerrado,
// cancelado-periodo, cancelado, bloqueado, vitalicio; `?papel=atendente`; `?aba=` voce,
// empresa ou plano.
export const dynamic = "force-dynamic";

export default async function DesignPerfilPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const p = await searchParams;
  return <PreviaDoPerfil estado={estadoDaUrl(p.estado)} papel={p.papel === "atendente" ? "atendente" : "dono"} />;
}

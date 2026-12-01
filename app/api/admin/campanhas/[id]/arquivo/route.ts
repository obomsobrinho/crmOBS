import { rotaDoAdmin } from "@/lib/admin";
import { erroDaRota, lerCorpo } from "@/lib/rota";
import { corpoDoArquivo } from "@/features/campanhas/schemas";
import { falhou, urlParaEnviarArquivo } from "@/features/campanhas/server/campanhas";
import { createServiceClient } from "@/lib/supabase/service";

// POST: uma URL assinada para o navegador subir UM arquivo da sequência direto no bucket
// privado `prospeccao-arquivos`, no caminho `{campanha_id}/{uuid}` (entrega 3, 01/12/2026).
// O arquivo nunca passa pelo corpo desta rota (o limite de corpo da Vercel); só o rascunho
// aceita (409 depois de iniciar).
export const POST = rotaDoAdmin(
  async ({ req, id }) => {
    // O tipo e o tamanho são conferidos aqui (o arquivo vai direto ao Storage depois).
    const lido = await lerCorpo(req, corpoDoArquivo);
    if ("erro" in lido) return lido.erro;
    try {
      const r = await urlParaEnviarArquivo(createServiceClient(), id);
      return "erro" in r ? erroDaRota(r.status, r.erro, r.codigo) : Response.json(r);
    } catch (e) {
      return falhou("preparar o envio do arquivo", e);
    }
  },
  { revalidar: true },
);

import { z } from "zod";
import { FRASE_ACEITE_OBRIGATORIO } from "@/features/legal/versao";

// O CORPO DE `POST /api/signup` (docs/plano-dados-e-estado.md, 2.9; varredura do passo 5).
// A rota é pública e sem sessão: o esquema entra em MODO SOMBRA (`conferirNaSombra`, só
// registra o que fugir dele, nunca recusa), e a rota decide exatamente como antes. Passar
// a recusar é decisão do dono depois de uma semana sem diferença. Só os dois campos que a
// rota lê no modo sombra; campo a mais não é diferença (o aceite, abaixo, tem esquema próprio).
export const corpoDoCadastro = z.object({
  companyName: z.string().optional(),
  email: z.string().optional(),
  // A origem do cadastro (lib/origem-cadastro.ts) é limpa campo a campo pela própria gravação.
  origem: z.unknown().optional(),
});

// O ACEITE dos Termos de Uso e da Política de Privacidade (02/12/2026). Este RECUSA (não é
// sombra): sem `aceitouTermos: true` a rota responde 400 antes de criar qualquer coisa.
// Só `true` literal vale; texto, número ou ausência são recusa.
export const aceiteDoCadastro = z.object(
  { aceitouTermos: z.literal(true, { error: FRASE_ACEITE_OBRIGATORIO }) },
  { error: FRASE_ACEITE_OBRIGATORIO }
);

// The version of the Terms of Use and the Privacy Policy a signup accepts. Pure module
// (no imports): the signup screen, the signup route and the pages read it from here.
//
// The signup records it in the user's `app_metadata` (`registroDoAceite` below), which
// only the server (service_role) writes, no migration. Bump it whenever
// `termos-de-uso.ts` or `politica-de-privacidade.ts` changes. There is no reaceite flow
// (owner, 03/12/2026): existing accounts are covered by the change clause of the Terms
// (published here with the new date, relevant changes notified, use means acceptance). It is also
// the "Última atualização" both pages show (`comDataDaVersao`, documento.ts): set it to
// the day the texts go live, in the merge that publishes them.
export const TERMOS_VERSAO = "2026-12-03";

/**
 * The acceptance as the signup stores it in `app_metadata` (owner, 03/12/2026): never in
 * `user_metadata`, which the user can rewrite from the browser (`auth.updateUser`).
 * `ip` is the client address the signup route reads (`x-forwarded-for` first hop on
 * Vercel); an unknown address is `null`, never a made-up value.
 */
export function registroDoAceite(agoraMs: number, ip: string | null) {
  return {
    termos_versao: TERMOS_VERSAO,
    termos_aceitos_em: new Date(agoraMs).toISOString(),
    termos_ip: ip,
  };
}

/** The two public pages. */
export const ROTA_TERMOS = "/termos";
export const ROTA_PRIVACIDADE = "/privacidade";
export const NOME_TERMOS = "Termos de Uso";
export const NOME_PRIVACIDADE = "Política de Privacidade";

/** Link props that open a legal page in a new tab, keeping a half-filled form alive. */
export const NOVA_ABA = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The refusal without the acceptance, the same on the signup screen and in the route. */
export const FRASE_ACEITE_OBRIGATORIO =
  "marque que você leu e aceita os Termos de Uso e a Política de Privacidade.";

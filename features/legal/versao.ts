// The version of the Terms of Use and the Privacy Policy a signup accepts. Pure module
// (no imports): the signup screen, the signup route and the pages read it from here.
//
// The signup records it in the invite's `user_metadata` (`termos_versao`, plus
// `termos_aceitos_em` in ISO), no migration. Bump it when a text change in
// `termos-de-uso.ts` or `politica-de-privacidade.ts` must be accepted again.
export const TERMOS_VERSAO = "2026-12-02";

/** The two public pages. */
export const ROTA_TERMOS = "/termos";
export const ROTA_PRIVACIDADE = "/privacidade";

/** The refusal without the acceptance, the same on the signup screen and in the route. */
export const FRASE_ACEITE_OBRIGATORIO =
  "marque que você leu e aceita os Termos de Uso e a Política de Privacidade.";

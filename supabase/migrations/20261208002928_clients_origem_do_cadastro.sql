-- Origem do cadastro (spec de medicao do funil, 07/12/2026, decisao D3 do dono): de qual anuncio
-- ou canal veio cada empresa. Primeiro toque, gravado UMA vez por POST /api/signup (service_role,
-- filtro `origem_em is null`), sem depender do aceite de cookies. So leitura na central do dono.
--
-- ORDEM: aplicar esta migracao ANTES de publicar o codigo que a usa. A central (Visao geral) e a
-- exportacao LGPD (`COLUNAS_DO_CLIENTE`) leem as colunas; o cadastro so tolera a ausencia delas
-- (a gravacao falha, registra no log e o cadastro segue).
--
-- origem_em: a hora do cadastro (servidor). Nulo = empresa anterior a esta medicao, ou cuja
-- gravacao falhou; as demais colunas nulas com origem_em preenchido = cadastro direto, sem campanha.
-- Nenhum grant novo: a escrita continua so do service_role (as colunas nao entram nos UPDATE por
-- coluna do navegador) e a leitura segue a do restante de `clients` (RLS do proprio tenant).
-- Sem indice: so a central le, uma empresa por vez. Cresce uma linha por cadastro, sem retencao
-- propria (vive e morre com a empresa, apagada pela purga da central).
alter table public.clients
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists utm_content text,
  add column if not exists utm_term text,
  add column if not exists gclid text,
  add column if not exists fbclid text,
  add column if not exists origem_referrer text,
  add column if not exists origem_em timestamptz;

-- Os tetos repetem lib/origem-cadastro.ts (a rota descarta o que passa deles).
alter table public.clients drop constraint if exists clients_origem_tamanho_check;
alter table public.clients
  add constraint clients_origem_tamanho_check check (
    char_length(utm_source) <= 200 and char_length(utm_medium) <= 200 and char_length(utm_campaign) <= 200
    and char_length(utm_content) <= 200 and char_length(utm_term) <= 200
    and char_length(gclid) <= 300 and char_length(fbclid) <= 300 and char_length(origem_referrer) <= 500
  );

comment on column public.clients.origem_em is
  'Hora do cadastro em que a origem (utm_*, gclid, fbclid, origem_referrer) foi gravada; gravada uma vez, nunca sobrescrita.';

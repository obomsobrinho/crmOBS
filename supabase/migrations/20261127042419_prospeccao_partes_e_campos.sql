-- Campanha generica (27/11/2026, entrega 3 de docs/plano-agentes-por-campanha.md, secao 4.3).
-- A mensagem de uma campanha vira uma SEQUENCIA de partes por variante (texto, audio, imagem,
-- video, documento), na ordem. Parte de arquivo vem de um link (pode ter campos da lista) ou
-- de um arquivo enviado (um para todos, sem campos) no bucket privado `prospeccao-arquivos`,
-- caminho `{campanha_id}/{uuid}`. Nada que vem de link e guardado: o cron baixa em memoria.
-- Campanha sem partes continua mandando o texto de `prospeccao_variantes` (a leitura converte;
-- nenhuma migracao de dados).
-- `prospeccao_busca_leads.campos`: as colunas extras da planilha daquele lead naquela lista
-- (chave = cabecalho normalizado). O lead e global; cada planilha traz as suas colunas.
-- Acesso: service_role so, como as outras tabelas `prospeccao_*` (rotas do dono do produto).
-- Retencao: partes por campanha (saem em cascata), campos por ligacao de lista; nada cresce
-- sem limite.

create table public.prospeccao_partes (
  campanha_id uuid not null references public.prospeccao_campanhas(id) on delete cascade,
  variante smallint not null check (variante between 0 and 2),
  ordem smallint not null check (ordem between 0 and 19),
  tipo text not null check (tipo in ('texto', 'audio', 'imagem', 'video', 'documento')),
  texto text check (texto is null or char_length(texto) <= 4000),
  origem text check (origem in ('link', 'arquivo')),
  link text check (link is null or char_length(link) <= 2000),
  arquivo_path text,
  mime text,
  nome_arquivo text check (nome_arquivo is null or char_length(nome_arquivo) <= 200),
  primary key (campanha_id, variante, ordem),
  -- Texto tem texto e nada de arquivo; arquivo tem origem e o que a origem pede.
  constraint prospeccao_partes_forma check (
    (tipo = 'texto' and texto is not null and origem is null and link is null and arquivo_path is null)
    or (tipo <> 'texto' and (
      (origem = 'link' and link is not null and arquivo_path is null)
      or (origem = 'arquivo' and arquivo_path is not null and link is null)
    ))
  ),
  constraint prospeccao_partes_caminho check (arquivo_path is null or arquivo_path like campanha_id::text || '/%')
);
comment on table public.prospeccao_partes is
  'Sequencia de mensagens de uma campanha por variante (27/11/2026). Texto com campos; arquivo por link (baixado em memoria pelo cron) ou enviado (bucket prospeccao-arquivos). service_role so.';

alter table public.prospeccao_partes enable row level security;
revoke all on public.prospeccao_partes from anon, authenticated, public;
grant all on public.prospeccao_partes to service_role;

alter table public.prospeccao_busca_leads add column campos jsonb not null default '{}'::jsonb;
comment on column public.prospeccao_busca_leads.campos is
  'Colunas extras da planilha para este lead nesta lista (chave = cabecalho normalizado, valor texto). 27/11/2026.';

-- O bucket privado dos arquivos enviados (um para todos os leads da campanha).
insert into storage.buckets (id, name, public, file_size_limit)
values ('prospeccao-arquivos', 'prospeccao-arquivos', false, 16777216)
on conflict (id) do nothing;

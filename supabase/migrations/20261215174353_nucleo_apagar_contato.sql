-- Agent core phase 3 (docs/nucleo-plano-fase-3.md, T3-18): delete ONE contact and its memory (D27).
-- NOT applied in production: only with the owner's explicit order, outside attendance hours, after
-- 20261215174352 nucleo fase 3.
-- Rollback: drop function public.apagar_contato(uuid, text, text[], text[]).

create function public.apagar_contato(
  p_client_id uuid, p_phone text, p_lista text[], p_mantidas text[] default '{}')
returns jsonb language plpgsql set search_path to '' as $$
declare
  v_falta text;
  v_tabela text;
  v_coluna text;
  v_n int;
  v_contagens jsonb := '{}'::jsonb;
begin
  -- TD24 guard: a public table with client_id and a phone column that is in
  -- neither list aborts the whole deletion before anything is removed.
  select string_agg(distinct c.table_name, ', ') into v_falta
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.column_name = 'client_id'
     and c.table_name in (
       select table_name from information_schema.columns
        where table_schema = 'public' and column_name in ('phone', 'telefone'))
     and not (c.table_name = any (coalesce(p_lista, '{}')) or c.table_name = any (coalesce(p_mantidas, '{}')));
  if v_falta is not null then
    raise exception 'apagar_contato abortado: tabela com client_id e telefone fora da lista: %', v_falta;
  end if;

  foreach v_tabela in array coalesce(p_lista, '{}') loop
    if not exists (select 1 from information_schema.tables
                    where table_schema = 'public' and table_name = v_tabela) then
      raise exception 'apagar_contato abortado: tabela da lista não existe: %', v_tabela;
    end if;
  end loop;

  -- nucleo_passos has no phone column: its rows go by the executions of this phone.
  if 'nucleo_passos' = any (coalesce(p_lista, '{}')) then
    delete from public.nucleo_passos p
     where p.client_id = p_client_id
       and p.execucao_id in (
         select e.id from public.nucleo_execucoes e
          where e.client_id = p_client_id and e.phone = p_phone);
    get diagnostics v_n = row_count;
    v_contagens := v_contagens || jsonb_build_object('nucleo_passos', v_n);
  end if;

  foreach v_tabela in array coalesce(p_lista, '{}') loop
    continue when v_tabela = 'nucleo_passos';
    select case
             when exists (select 1 from information_schema.columns
                           where table_schema = 'public' and table_name = v_tabela and column_name = 'phone')
               then 'phone'
             when exists (select 1 from information_schema.columns
                           where table_schema = 'public' and table_name = v_tabela and column_name = 'telefone')
               then 'telefone'
             else null
           end into v_coluna;
    if v_coluna is null then
      raise exception 'apagar_contato abortado: tabela sem coluna de telefone: %', v_tabela;
    end if;
    execute format('delete from public.%I where client_id = $1 and %I = $2', v_tabela, v_coluna)
      using p_client_id, p_phone;
    get diagnostics v_n = row_count;
    v_contagens := v_contagens || jsonb_build_object(v_tabela, v_n);
  end loop;

  return jsonb_build_object('apagou', true, 'contagens', v_contagens);
end $$;

revoke all on function public.apagar_contato(uuid, text, text[], text[]) from public, anon, authenticated;
grant execute on function public.apagar_contato(uuid, text, text[], text[]) to service_role;

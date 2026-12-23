-- Agent core: when a person of the team writes first, from the phone, to somebody who is not a contact yet, the
-- contact is created and its AI pauses, as the n8n flow does outside the core. Before, the pause updated no row
-- and the AI answered the reply (real mode proof on OBS, 23/12/2026).
-- Same signature, grants kept.
-- Rollback: recreate the function as in 20261212130452 nucleo fase 1.

create or replace function public.nucleo_mensagem_do_time(
  p_client_id uuid, p_phone text, p_chave text, p_texto text, p_tipo_da_mensagem text,
  p_whatsapp_id text default null, p_media_path text default null)
returns text language plpgsql set search_path to '' as $$
declare v_evento bigint; v_chat bigint;
begin
  if exists (
    select 1 from public.nucleo_saida s
     where s.client_id = p_client_id and s.phone = p_phone and s.destino = 'cliente'
       and s.estado in ('enviando', 'aceita')
       and case
         when p_whatsapp_id is not null and s.whatsapp_id is not null then s.whatsapp_id = p_whatsapp_id
         else s.enviando_em > now() - interval '2 minutes' and s.conteudo = p_texto
       end
  ) then
    return 'eco';
  end if;

  insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados, consumido_em)
  values (p_client_id, p_phone, 'mensagem_do_time', 'real', p_chave, '{}'::jsonb, now())
  on conflict (client_id, chave) do nothing
  returning id into v_evento;
  if v_evento is null then return 'repetida'; end if;

  -- Texto exato, como o n8n de hoje: so reativa, nada e gravado (Q7).
  if p_texto = 'Atendimento finalizado' then
    update public.dados_cliente set atendimento_ia = 'reativada'
     where client_id = p_client_id and telefone = p_phone;
    return 'reativou';
  end if;

  insert into public.dados_cliente (client_id, telefone) values (p_client_id, p_phone)
  on conflict (client_id, telefone) do nothing;
  insert into public.chat_messages (client_id, phone, bot_message, message_type, whatsapp_id, media_url)
  values (p_client_id, p_phone, p_texto, p_tipo_da_mensagem, p_whatsapp_id, p_media_path)
  returning id into v_chat;
  update public.nucleo_eventos set chat_message_id = v_chat where id = v_evento;
  -- Ja pausada fica como esta: nunca por cima de 'botao' (nem de origem nula, que vale 'botao').
  update public.dados_cliente set atendimento_ia = 'pause', ia_pausa_origem = 'respondeu'
   where client_id = p_client_id and telefone = p_phone and atendimento_ia is distinct from 'pause';
  return 'pausou';
end $$;

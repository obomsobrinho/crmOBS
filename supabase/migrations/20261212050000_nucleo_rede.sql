-- Nucleo do agente, a rede por baixo da chamada direta (docs/plano-core-agente-v6.md, 4.3 e 4.4;
-- decisoes F6, F7, F8 e F14 do dono, 11/12/2026). NAO APLICAR antes da 20261212040000.
--
-- O dono cadastra no Vault antes (sem isso os jobs nao chamam nada):
--   select vault.create_secret('<endereco do app>/api/nucleo/rodar', 'nucleo_rodar_url');
--   select vault.create_secret('<o mesmo valor de NUCLEO_SECRET>', 'nucleo_cron_bearer');
--
-- Retencao (D7): os registros do nucleo ficam enquanto a conta existir. So a copia do que o modelo
-- leu (falha ou recusa) e apagada em 7 dias, e o historico destes jobs do pg_cron em 24 horas.

-- F6: a cada 10 s, e a chamada so sai quando ha trabalho.
select cron.schedule('nucleo_rodar', '10 seconds', $job$
  select net.http_post(
    url := u.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || b.decrypted_secret),
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets b
  where u.name = 'nucleo_rodar_url' and b.name = 'nucleo_cron_bearer'
    and public.nucleo_tem_trabalho();
$job$);

-- F8: a cada 5 min, so com alguma empresa em 'real'.
select cron.schedule('nucleo_reconciliar', '*/5 * * * *', $job$
  select net.http_post(
    url := u.decrypted_secret || '?reconciliar=1',
    headers := jsonb_build_object('Authorization', 'Bearer ' || b.decrypted_secret),
    timeout_milliseconds := 10000
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets b
  where u.name = 'nucleo_rodar_url' and b.name = 'nucleo_cron_bearer'
    and exists (select 1 from public.clients where nucleo_modo = 'real');
$job$);

-- F7 e F14: limpeza de hora em hora.
select cron.schedule('nucleo_limpeza', '17 * * * *', $job$
  delete from cron.job_run_details d using cron.job j
   where d.jobid = j.jobid and j.jobname in ('nucleo_rodar', 'nucleo_reconciliar', 'nucleo_limpeza')
     and d.end_time < now() - interval '24 hours';
  update public.nucleo_execucoes set copia_lida = null
   where copia_lida is not null and inicio < now() - interval '7 days';
$job$);

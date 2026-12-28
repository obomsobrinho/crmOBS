-- Financeiro monthly job (docs/plano-financeiro.md, section 5): daily at 06:20 UTC, pure SQL, keeps
-- 12 installments ahead on endless monthly charges. Alone in this file because the local test
-- Postgres has no pg_cron. NOT applied in production.
-- Rollback:
--   select cron.unschedule('financeiro_gerar_mensais');

select cron.schedule('financeiro_gerar_mensais', '20 6 * * *', $job$
  select public.financeiro_gerar_mensais();
$job$);

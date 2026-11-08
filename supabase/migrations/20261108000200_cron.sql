-- =============================================================================
-- Porta Inteligente — agendamento automático (pg_cron)
-- =============================================================================
-- Se der erro aqui, habilite a extensão pelo painel:
--   Database → Extensions → pg_cron → Enable
-- e rode este arquivo de novo.

create extension if not exists pg_cron;

-- Remove o job antigo (se existir) para o arquivo poder ser reexecutado
select cron.unschedule(jobid) from cron.job where jobname = 'apply-schedule';

-- A cada minuto: aplica a agenda de todos os dispositivos com agenda ativa
select cron.schedule('apply-schedule', '* * * * *', $$select public.apply_schedule()$$);

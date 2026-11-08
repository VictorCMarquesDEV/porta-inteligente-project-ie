-- =============================================================================
-- Gera eventos FALSOS de entrada/saída nos últimos 30 dias para testar os
-- gráficos sem a placa. Use apenas em ambiente de desenvolvimento.
-- Para limpar:  delete from public.events where payload->>'simulated' = 'true';
-- =============================================================================

with dev as (
  select id from public.devices order by created_at limit 1
), base as (
  -- boot_id = 0 e seq NEGATIVO: nunca colide com eventos reais da placa
  select least(coalesce(min(seq), 0), 0) as s
  from public.events where device_id = (select id from dev) and boot_id = 0
), slots as (
  -- dias úteis, 08h–18h, horário de Recife
  select ((d::date + make_time(h, (random() * 59)::int, 0)) at time zone 'America/Recife') as ts
  from generate_series(now() - interval '30 days', now(), interval '1 day') d
  cross join generate_series(8, 17) h
  cross join generate_series(1, 6) n
  where extract(dow from d) between 1 and 5
    and random() < case when h in (9, 10, 14, 15) then 0.9 else 0.45 end
), ev as (
  select ts, 'entry'::public.event_type as type from slots
  union all
  select ts + make_interval(mins => 10 + (random() * 50)::int), 'exit'::public.event_type from slots
)
insert into public.events (device_id, seq, type, occurred_at, payload)
select (select id from dev),
       (select s from base) - row_number() over (order by ts),
       type, ts, '{"simulated": true}'::jsonb
from ev
where ts <= now();

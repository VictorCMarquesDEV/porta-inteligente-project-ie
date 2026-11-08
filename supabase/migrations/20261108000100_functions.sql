-- =============================================================================
-- Porta Inteligente — funções (agenda, comandos, dispositivo, métricas)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers de agenda
-- -----------------------------------------------------------------------------
create or replace function public.device_tz(p_device uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select timezone from schedule_settings where device_id = p_device),
    'America/Recife'
  )
$$;

-- Modo que a agenda espera para o instante p_at.
-- Dentro de um intervalo de funcionamento = counter; fora = security.
create or replace function public.expected_mode(p_device uuid, p_at timestamptz)
returns public.device_mode language sql stable security definer set search_path = public as $$
  select case when exists (
    select 1
    from schedule_intervals i
    where i.device_id = p_device
      and i.weekday = extract(dow from (p_at at time zone device_tz(p_device)))::int
      and (p_at at time zone device_tz(p_device))::time >= i.start_time
      and (p_at at time zone device_tz(p_device))::time <  i.end_time
  ) then 'counter'::device_mode else 'security'::device_mode end
$$;

-- Próximo instante (> p_at) em que o modo esperado pela agenda muda.
-- Retorna null se a agenda nunca muda (ex.: nenhum intervalo cadastrado).
create or replace function public.next_schedule_transition(p_device uuid, p_at timestamptz)
returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare
  v_tz        text := device_tz(p_device);
  v_today     date := (p_at at time zone v_tz)::date;
  v_mode_now  device_mode := expected_mode(p_device, p_at);
  v_candidate timestamptz;
begin
  for v_candidate in
    select distinct ((v_today + g.d) + b.t) at time zone v_tz as c
    from generate_series(0, 7) as g(d)
    join (
      select weekday, start_time as t from schedule_intervals where device_id = p_device
      union all
      select weekday, end_time   as t from schedule_intervals where device_id = p_device
    ) b on b.weekday = extract(dow from (v_today + g.d))::int
    order by c
  loop
    if v_candidate > p_at and expected_mode(p_device, v_candidate) <> v_mode_now then
      return v_candidate;
    end if;
  end loop;
  return null;
end $$;

-- Altera o modo desejado e registra auditoria (uso interno).
create or replace function public._set_desired_mode(
  p_device uuid, p_mode public.device_mode, p_source public.mode_source, p_user uuid
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_from device_mode;
begin
  select desired_mode into v_from from devices where id = p_device for update;
  if not found then
    raise exception 'device % not found', p_device using errcode = 'P0002';
  end if;
  if v_from = p_mode then
    return;
  end if;
  update devices set desired_mode = p_mode where id = p_device;
  insert into mode_changes (device_id, from_mode, to_mode, source, requested_by)
  values (p_device, v_from, p_mode, p_source, p_user);
end $$;

-- Aplica a agenda de um dispositivo (respeitando troca manual vigente).
create or replace function public.apply_schedule_for(p_device uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_s schedule_settings;
begin
  select * into v_s from schedule_settings where device_id = p_device;
  if not found or not v_s.enabled then
    return;
  end if;
  if v_s.override_until is not null and v_s.override_until > now() then
    return; -- troca manual ainda vale
  end if;
  if v_s.override_until is not null then
    update schedule_settings set override_until = null where device_id = p_device;
  end if;
  perform _set_desired_mode(p_device, expected_mode(p_device, now()), 'schedule', null);
end $$;

-- Executada pelo pg_cron a cada minuto.
create or replace function public.apply_schedule()
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in select device_id from schedule_settings where enabled loop
    perform apply_schedule_for(r.device_id);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- RPCs do dashboard (exigem usuário autenticado)
-- -----------------------------------------------------------------------------
create or replace function public.request_mode(p_device uuid, p_mode public.device_mode)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_s schedule_settings;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  perform _set_desired_mode(p_device, p_mode, 'manual', auth.uid());

  -- Com agenda ativa: a troca manual vale até a próxima transição da agenda.
  select * into v_s from schedule_settings where device_id = p_device;
  if found and v_s.enabled then
    update schedule_settings
       set override_until = case
             when p_mode = expected_mode(p_device, now()) then null
             else coalesce(next_schedule_transition(p_device, now()), 'infinity'::timestamptz)
           end
     where device_id = p_device;
  end if;
end $$;

create or replace function public.request_silence_alarm(p_device uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from devices where id = p_device and alarm_active) then
    raise exception 'no active alarm' using errcode = 'P0001';
  end if;

  update alarms set acknowledged_by = auth.uid()
   where device_id = p_device and ended_at is null;

  insert into commands (device_id, type, created_by)
  select p_device, 'silence_alarm', auth.uid()
  where not exists (
    select 1 from commands
    where device_id = p_device and type = 'silence_alarm' and status in ('pending', 'sent')
  );
end $$;

-- p_intervals: [{ "weekday": 1, "start_time": "08:00", "end_time": "12:00" }, ...]
create or replace function public.save_schedule(
  p_device uuid, p_enabled boolean, p_intervals jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  delete from schedule_intervals where device_id = p_device;

  insert into schedule_intervals (device_id, weekday, start_time, end_time)
  select p_device,
         (x->>'weekday')::smallint,
         (x->>'start_time')::time,
         (x->>'end_time')::time
  from jsonb_array_elements(coalesce(p_intervals, '[]'::jsonb)) as x;

  -- Sobreposição no mesmo dia é proibida
  if exists (
    select 1
    from schedule_intervals a
    join schedule_intervals b
      on a.device_id = b.device_id and a.weekday = b.weekday and a.id < b.id
    where a.device_id = p_device
      and a.start_time < b.end_time and b.start_time < a.end_time
  ) then
    raise exception 'overlapping intervals' using errcode = '23P01';
  end if;

  insert into schedule_settings (device_id, enabled, override_until, updated_at)
  values (p_device, p_enabled, null, now())
  on conflict (device_id) do update
     set enabled = excluded.enabled, override_until = null, updated_at = now();

  perform apply_schedule_for(p_device);
end $$;

-- -----------------------------------------------------------------------------
-- RPCs do dispositivo (chamadas SOMENTE pelo Next.js com service_role)
-- -----------------------------------------------------------------------------
-- p_boot_id: identificador aleatório do boot atual da placa
-- p_events:  [{ "seq": 1, "type": "entry", "occurred_at": "...", "payload": {} }, ...]
create or replace function public.device_ingest_events(p_device uuid, p_boot_id bigint, p_events jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e          jsonb;
  v_type     event_type;
  v_at       timestamptz;
  v_rows     int;
  v_accepted int := 0;
begin
  for e in
    select value from jsonb_array_elements(p_events) order by (value->>'seq')::bigint
  loop
    v_type := (e->>'type')::event_type;
    v_at   := coalesce((e->>'occurred_at')::timestamptz, now());
    if v_at > now() + interval '5 minutes' then
      v_at := now(); -- relógio da placa adiantado: confia no servidor
    end if;

    insert into events (device_id, boot_id, seq, type, occurred_at, payload)
    values (p_device, p_boot_id, (e->>'seq')::bigint, v_type, v_at, coalesce(e->'payload', '{}'::jsonb))
    on conflict (device_id, boot_id, seq) do nothing;

    get diagnostics v_rows = row_count;
    continue when v_rows = 0;           -- duplicado (reenvio): ignora efeitos
    v_accepted := v_accepted + 1;

    case v_type
      when 'door_open' then
        update devices set door_state = 'open' where id = p_device;
      when 'door_close' then
        update devices set door_state = 'closed' where id = p_device;
      when 'alarm_on' then
        update devices set alarm_active = true where id = p_device;
        insert into alarms (device_id, started_at)
        select p_device, v_at
        where not exists (select 1 from alarms where device_id = p_device and ended_at is null);
      when 'alarm_silenced', 'alarm_off' then
        update devices set alarm_active = false where id = p_device;
        update alarms
           set ended_at = v_at,
               end_reason = case when v_type = 'alarm_silenced' then 'silenced' else 'disarmed' end
         where device_id = p_device and ended_at is null;
      else
        null;
    end case;
  end loop;

  update devices set last_seen_at = now() where id = p_device;

  return jsonb_build_object(
    'accepted', v_accepted,
    'received', jsonb_array_length(p_events)
  );
end $$;

-- p: { reported_mode, door_state, alarm_active, fw, rssi, uptime_s, acked_commands: [ids] }
-- Retorna: { desired_mode, server_time, commands: [{id, type}] }
create or replace function public.device_heartbeat(p_device uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_dev  devices;
  v_cmds jsonb;
begin
  update commands
     set status = 'acked', acked_at = now()
   where device_id = p_device
     and status <> 'acked'
     and id in (
       select jsonb_array_elements_text(coalesce(p->'acked_commands', '[]'::jsonb))::bigint
     );

  update devices set
    reported_mode    = coalesce((p->>'reported_mode')::device_mode, reported_mode),
    door_state       = coalesce(p->>'door_state', door_state),
    alarm_active     = coalesce((p->>'alarm_active')::boolean, alarm_active),
    firmware_version = coalesce(p->>'fw', firmware_version),
    rssi             = coalesce((p->>'rssi')::int, rssi),
    uptime_s         = coalesce((p->>'uptime_s')::bigint, uptime_s),
    last_seen_at     = now()
  where id = p_device
  returning * into v_dev;

  if not found then
    raise exception 'device % not found', p_device using errcode = 'P0002';
  end if;

  -- Placa confirmou o modo desejado: marca as solicitações como aplicadas
  if v_dev.reported_mode = v_dev.desired_mode then
    update mode_changes
       set applied_at = now()
     where device_id = p_device and applied_at is null and to_mode = v_dev.desired_mode;
  end if;

  -- Comandos pendentes (reenviados até a placa confirmar)
  with c as (
    update commands
       set status = 'sent', sent_at = coalesce(sent_at, now())
     where device_id = p_device and status in ('pending', 'sent')
    returning id, type
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'type', type) order by id), '[]'::jsonb)
    into v_cmds from c;

  return jsonb_build_object(
    'desired_mode', v_dev.desired_mode,
    'server_time',  now(),
    'commands',     v_cmds
  );
end $$;

-- -----------------------------------------------------------------------------
-- Métricas do dashboard (leitura; respeitam RLS)
-- -----------------------------------------------------------------------------

-- Entradas/saídas por balde de N minutos no dia local (sem buracos).
create or replace function public.flow_by_bucket(
  p_device uuid, p_day date default null, p_bucket_minutes int default 15
) returns table (bucket timestamptz, entries int, exits int)
language sql stable set search_path = public as $$
  with b as (
    select ((coalesce(p_day, (now() at time zone device_tz(p_device))::date))::timestamp
             at time zone device_tz(p_device)) as day_start,
           make_interval(mins => p_bucket_minutes) as step
  ), s as (
    select generate_series(b.day_start, b.day_start + interval '1 day' - b.step, b.step) as bucket,
           b.step, b.day_start
    from b
  )
  select s.bucket,
         count(e.id) filter (where e.type = 'entry')::int,
         count(e.id) filter (where e.type = 'exit')::int
  from s
  left join events e
    on e.device_id = p_device
   and e.type in ('entry', 'exit')
   and e.occurred_at >= s.bucket
   and e.occurred_at <  s.bucket + s.step
  group by s.bucket
  order by s.bucket
$$;

-- Totais por dia local nos últimos N dias (inclui hoje).
create or replace function public.daily_totals(p_device uuid, p_days int default 30)
returns table (day date, entries int, exits int)
language sql stable set search_path = public as $$
  with d as (
    select generate_series(
      ((now() at time zone device_tz(p_device))::date - (p_days - 1))::timestamp,
      ((now() at time zone device_tz(p_device))::date)::timestamp,
      interval '1 day'
    )::date as day
  ), agg as (
    select (e.occurred_at at time zone device_tz(p_device))::date as day,
           count(*) filter (where e.type = 'entry')::int as entries,
           count(*) filter (where e.type = 'exit')::int  as exits
    from events e
    where e.device_id = p_device
      and e.type in ('entry', 'exit')
      and e.occurred_at >= now() - make_interval(days => p_days + 1)
    group by 1
  )
  select d.day, coalesce(agg.entries, 0), coalesce(agg.exits, 0)
  from d left join agg using (day)
  order by d.day
$$;

-- Média de entradas por (dia da semana × hora) nas últimas N semanas. Grade 7×24 completa.
create or replace function public.weekly_heatmap(p_device uuid, p_weeks int default 4)
returns table (weekday int, hour int, avg_entries numeric)
language sql stable set search_path = public as $$
  with grid as (
    select w as weekday, h as hour
    from generate_series(0, 6) w cross join generate_series(0, 23) h
  ), agg as (
    select extract(dow  from (e.occurred_at at time zone device_tz(p_device)))::int as weekday,
           extract(hour from (e.occurred_at at time zone device_tz(p_device)))::int as hour,
           count(*) as n
    from events e
    where e.device_id = p_device
      and e.type = 'entry'
      and e.occurred_at >= now() - make_interval(days => p_weeks * 7)
    group by 1, 2
  )
  select g.weekday, g.hour, round(coalesce(agg.n, 0)::numeric / p_weeks, 2)
  from grid g left join agg using (weekday, hour)
  order by g.weekday, g.hour
$$;

-- Resumo do dia + saúde.
create or replace function public.dashboard_summary(p_device uuid)
returns jsonb language sql stable set search_path = public as $$
  with b as (
    select ((now() at time zone device_tz(p_device))::date::timestamp
             at time zone device_tz(p_device)) as day_start
  )
  select jsonb_build_object(
    'timezone',   device_tz(p_device),
    'day_start',  b.day_start,
    'alarms_today', (
      select count(*) from alarms a
      where a.device_id = p_device and a.started_at >= b.day_start
    ),
    'avg_apply_seconds_30d', (
      select round(avg(extract(epoch from (m.applied_at - m.requested_at)))::numeric, 1)
      from mode_changes m
      where m.device_id = p_device
        and m.applied_at is not null
        and m.requested_at >= now() - interval '30 days'
    )
  )
  from b
$$;

-- -----------------------------------------------------------------------------
-- Permissões de execução
-- (no Supabase, funções novas ficam executáveis por anon/authenticated por padrão)
-- -----------------------------------------------------------------------------
revoke execute on function
  public.device_tz(uuid),
  public.expected_mode(uuid, timestamptz),
  public.next_schedule_transition(uuid, timestamptz),
  public._set_desired_mode(uuid, public.device_mode, public.mode_source, uuid),
  public.apply_schedule_for(uuid),
  public.apply_schedule(),
  public.request_mode(uuid, public.device_mode),
  public.request_silence_alarm(uuid),
  public.save_schedule(uuid, boolean, jsonb),
  public.device_ingest_events(uuid, bigint, jsonb),
  public.device_heartbeat(uuid, jsonb),
  public.flow_by_bucket(uuid, date, int),
  public.daily_totals(uuid, int),
  public.weekly_heatmap(uuid, int),
  public.dashboard_summary(uuid)
from public, anon, authenticated;

-- Dashboard (usuário logado)
grant execute on function
  public.device_tz(uuid),
  public.expected_mode(uuid, timestamptz),
  public.next_schedule_transition(uuid, timestamptz),
  public.request_mode(uuid, public.device_mode),
  public.request_silence_alarm(uuid),
  public.save_schedule(uuid, boolean, jsonb),
  public.flow_by_bucket(uuid, date, int),
  public.daily_totals(uuid, int),
  public.weekly_heatmap(uuid, int),
  public.dashboard_summary(uuid)
to authenticated;

-- Dispositivo (via Next.js) e agenda (via pg_cron)
grant execute on function
  public.device_ingest_events(uuid, bigint, jsonb),
  public.device_heartbeat(uuid, jsonb),
  public.apply_schedule(),
  public.apply_schedule_for(uuid)
to service_role;

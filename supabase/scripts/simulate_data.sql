-- =============================================================================
-- SEED DE TESTE — 30 dias de dados falsos para exercitar TODOS os gráficos.
--
-- ⚠️  APAGA todos os eventos, trocas de modo, alarmes, comandos e a agenda.
--     Mantém a placa (devices) e o token (device_credentials).
--
-- Rode no SQL Editor do Supabase (depois de create_device.sql).
-- Pode rodar quantas vezes quiser: cada execução recomeça do zero.
--
-- O que é gerado:
--   * Agenda ATIVA: seg–sex 08–12 e 14–18 · sáb 08–12 · dom 09–13
--   * Entradas/saídas em todos os intervalos, com picos às 9–10h e 15–16h
--   * Porta abre na abertura e fecha no encerramento de cada intervalo
--   * Trocas de modo da agenda + aberturas manuais antecipadas (3 dias)
--   * Alarmes em ~1/3 das noites: silenciados (comando + ack) ou desarmados
--   * Pelo menos 1 alarme HOJE (silenciado), se já passou algum período fechado
--   * Reboots da placa, estado atual coerente com a agenda
-- =============================================================================

do $$
declare
  v_dev      uuid;
  v_user     uuid;
  v_tz       constant text := 'America/Recife';
  v_today    date := (now() at time zone 'America/Recife')::date;
  v_day      date;
  v_dow      int;
  v_first    boolean;
  v_manual   boolean;
  r          record;
  v_open     timestamptz;
  v_close    timestamptz;
  v_slot     timestamptz;
  v_t        timestamptz;
  v_exit     timestamptz;
  v_k        int;
  v_n        int;
  v_a        timestamptz;   -- início do alarme
  v_end      timestamptz;
  v_cmd      timestamptz;
  v_alarm_id bigint;
  v_mode_now device_mode;
begin
  select id into v_dev from public.devices order by created_at limit 1;
  if v_dev is null then
    raise exception 'Nenhuma placa cadastrada: rode supabase/scripts/create_device.sql antes';
  end if;
  select id into v_user from auth.users order by created_at limit 1;

  -- ---------------------------------------------------------------------------
  -- 1. Limpeza (mantém devices e device_credentials)
  -- ---------------------------------------------------------------------------
  truncate public.events, public.mode_changes, public.alarms, public.commands restart identity;
  delete from public.schedule_intervals where device_id = v_dev;

  -- ---------------------------------------------------------------------------
  -- 2. Agenda
  -- ---------------------------------------------------------------------------
  insert into public.schedule_intervals (device_id, weekday, start_time, end_time)
  select v_dev, w, s.st, s.en
  from generate_series(1, 5) w
  cross join (values (time '08:00', time '12:00'), (time '14:00', time '18:00')) s(st, en)
  union all select v_dev, 6, '08:00', '12:00'
  union all select v_dev, 0, '09:00', '13:00';

  insert into public.schedule_settings (device_id, enabled, timezone, override_until, updated_at)
  values (v_dev, true, v_tz, null, now())
  on conflict (device_id) do update
    set enabled = true, timezone = excluded.timezone, override_until = null, updated_at = now();

  drop table if exists pg_temp._ev;
  create temp table _ev (type public.event_type, at timestamptz, payload jsonb not null default '{}');

  -- Estado inicial: placa ligada há 31 dias, em segurança
  v_t := ((v_today - 31)::timestamp + time '20:00') at time zone v_tz;
  insert into _ev values ('boot', v_t, '{"mode":"security"}');
  insert into public.mode_changes (device_id, from_mode, to_mode, source, requested_at, applied_at)
  values (v_dev, 'counter', 'security', 'schedule', v_t, v_t + interval '3 s');

  -- ---------------------------------------------------------------------------
  -- 3. Dia a dia
  -- ---------------------------------------------------------------------------
  for v_day in
    select d::date from generate_series((v_today - 29)::timestamp, v_today::timestamp, interval '1 day') d
  loop
    v_dow    := extract(dow from v_day)::int;
    v_first  := true;
    v_manual := (v_today - v_day) in (3, 10, 17); -- abriu 30 min antes, manualmente

    -- Reboot ocasional da placa (madrugada)
    if (v_today - v_day) in (12, 25) then
      insert into _ev values ('boot', ((v_day::timestamp + time '05:40') at time zone v_tz), '{"mode":"security"}');
    end if;

    for r in
      select start_time, end_time from public.schedule_intervals
      where device_id = v_dev and weekday = v_dow order by start_time
    loop
      v_open  := (v_day + r.start_time) at time zone v_tz;
      v_close := (v_day + r.end_time) at time zone v_tz;

      -- Abertura (agenda ou manual antecipada)
      if v_first and v_manual then
        v_open := v_open - interval '30 min';
        insert into public.mode_changes (device_id, from_mode, to_mode, source, requested_by, requested_at, applied_at)
        values (v_dev, 'security', 'counter', 'manual', v_user, v_open, v_open + (1.5 + random() * 2) * interval '1 s');
      else
        insert into public.mode_changes (device_id, from_mode, to_mode, source, requested_at, applied_at)
        values (v_dev, 'security', 'counter', 'schedule', v_open, v_open + (2 + random() * 4) * interval '1 s');
      end if;
      v_first := false;
      insert into _ev values
        ('mode_changed', v_open + interval '3 s', '{"mode":"counter"}'),
        ('door_open',    v_open + interval '1 min' + random() * interval '4 min', '{}');

      -- Pessoas: a cada 15 min, 0..k entradas (k segue o perfil do horário)
      v_slot := v_open + interval '5 min';
      while v_slot < v_close - interval '15 min' loop
        v_k := case extract(hour from v_slot at time zone v_tz)::int
                 when 7 then 1 when 8 then 3 when 9 then 6 when 10 then 7 when 11 then 4
                 when 12 then 2 when 13 then 2 when 14 then 3 when 15 then 7 when 16 then 5
                 else 2 end;
        if v_dow in (0, 6) then v_k := greatest(1, v_k / 2); end if; -- fim de semana mais calmo
        v_n := floor(random() * (v_k + 1))::int;

        for i in 1..v_n loop
          v_t    := v_slot + random() * interval '15 min';
          v_exit := v_t + interval '8 min' + random() * interval '55 min';
          if v_exit > v_close - interval '3 min' then
            v_exit := greatest(v_t + interval '2 min', v_close - interval '3 min' - random() * interval '10 min');
          end if;
          insert into _ev (type, at) values ('entry', v_t), ('exit', v_exit);
        end loop;
        v_slot := v_slot + interval '15 min';
      end loop;

      -- Encerramento
      insert into _ev values ('door_close', v_close - interval '1 min' + random() * interval '50 s', '{}');
      insert into public.mode_changes (device_id, from_mode, to_mode, source, requested_at, applied_at)
      values (v_dev, 'counter', 'security', 'schedule', v_close, v_close + (2 + random() * 4) * interval '1 s');
      insert into _ev values ('mode_changed', v_close + interval '4 s', '{"mode":"security"}');
    end loop;

    -- -------------------------------------------------------------------------
    -- Alarme noturno em ~1/3 dos dias passados (sempre fora do expediente)
    -- -------------------------------------------------------------------------
    v_a := null;
    if v_day < v_today and random() < 0.35 then
      v_a := ((v_day::timestamp + time '19:00') at time zone v_tz) + random() * interval '4 hours';
    elsif v_day = v_today then
      -- HOJE: procura um instante passado em modo segurança
      v_t := now() - interval '40 min';
      while v_t > ((v_today::timestamp + time '00:30') at time zone v_tz) loop
        if public.expected_mode(v_dev, v_t) = 'security' then
          v_a := v_t;
          exit;
        end if;
        v_t := v_t - interval '20 min';
      end loop;
    end if;

    if v_a is not null then
      insert into _ev values
        ('door_open',  v_a, '{}'),
        ('alarm_on',   v_a + interval '300 ms', '{}'),
        ('door_close', v_a + (20 + random() * 70) * interval '1 s', '{}');

      if v_day = v_today or random() < 0.7 then
        -- Silenciado pelo painel: comando → placa executa → ack
        v_cmd := v_a + (60 + random() * 120) * interval '1 s';
        v_end := v_cmd + interval '2.5 s';
        insert into public.commands (device_id, type, status, created_by, created_at, sent_at, acked_at)
        values (v_dev, 'silence_alarm', 'acked', v_user, v_cmd, v_cmd + interval '2 s', v_end + interval '3 s');
        insert into _ev values ('alarm_silenced', v_end, '{}');
        insert into public.alarms (device_id, started_at, ended_at, end_reason, acknowledged_by)
        values (v_dev, v_a + interval '300 ms', v_end, 'silenced', v_user);
      else
        -- Desarmado (troca manual para aberto) e rearmado minutos depois
        v_end := v_a + (90 + random() * 120) * interval '1 s';
        insert into public.mode_changes (device_id, from_mode, to_mode, source, requested_by, requested_at, applied_at)
        values (v_dev, 'security', 'counter', 'manual', v_user, v_end - interval '2 s', v_end);
        insert into _ev values
          ('mode_changed', v_end, '{"mode":"counter"}'),
          ('alarm_off',    v_end + interval '10 ms', '{"reason":"disarmed"}');
        insert into public.alarms (device_id, started_at, ended_at, end_reason)
        values (v_dev, v_a + interval '300 ms', v_end + interval '10 ms', 'disarmed');

        v_t := v_end + interval '5 min';
        insert into public.mode_changes (device_id, from_mode, to_mode, source, requested_by, requested_at, applied_at)
        values (v_dev, 'counter', 'security', 'manual', v_user, v_t, v_t + interval '3 s');
        insert into _ev values ('mode_changed', v_t + interval '3 s', '{"mode":"security"}');
      end if;
    end if;
  end loop;

  -- ---------------------------------------------------------------------------
  -- 4. Grava eventos até AGORA (nada no futuro) e corta o que passou de agora
  -- ---------------------------------------------------------------------------
  insert into public.events (device_id, boot_id, seq, type, occurred_at, received_at, payload)
  select v_dev, 0, row_number() over (order by at, type), type, at,
         at + (200 + random() * 900) * interval '1 ms',
         payload || '{"seed": true}'::jsonb
  from _ev
  where at <= now();

  delete from public.mode_changes where device_id = v_dev and requested_at > now();
  update public.mode_changes set applied_at = null where device_id = v_dev and applied_at > now();
  delete from public.alarms where device_id = v_dev and started_at > now();
  update public.alarms set ended_at = null, end_reason = null where device_id = v_dev and ended_at > now();
  delete from public.commands where device_id = v_dev and created_at > now();

  -- ---------------------------------------------------------------------------
  -- 5. Estado atual da placa coerente com a agenda (placa "offline" há 2 min)
  -- ---------------------------------------------------------------------------
  v_mode_now := public.expected_mode(v_dev, now());
  update public.devices
     set desired_mode     = v_mode_now,
         reported_mode    = v_mode_now,
         door_state       = case when v_mode_now = 'counter' then 'open' else 'closed' end,
         alarm_active     = false,
         last_seen_at     = now() - interval '2 min',
         firmware_version = '0.1.0',
         rssi             = -63,
         uptime_s         = extract(epoch from (now() - (((v_today - 12)::timestamp + time '05:40') at time zone v_tz)))::bigint
   where id = v_dev;

  drop table if exists pg_temp._ev;

  raise notice 'Seed ok: % eventos, % trocas de modo, % alarmes, % comandos',
    (select count(*) from public.events where device_id = v_dev),
    (select count(*) from public.mode_changes where device_id = v_dev),
    (select count(*) from public.alarms where device_id = v_dev),
    (select count(*) from public.commands where device_id = v_dev);
end $$;

-- Resumo
select type, count(*) from public.events group by type order by count(*) desc;

-- =============================================================================
-- Porta Inteligente — correções
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Fim do dia = 24:00
-- O "23:59" usado para passar da meia-noite deixava 23:59–00:00 fora da agenda,
-- ou seja, 1 min em modo segurança toda noite (com a porta aberta, o alarme
-- disparava depois do tempo para sair). O tipo time aceita '24:00' e o painel
-- agora oferece essa opção.
-- -----------------------------------------------------------------------------
update public.schedule_intervals set end_time = time '24:00' where end_time = time '23:59';

-- -----------------------------------------------------------------------------
-- 2. Quem silenciou o alarme
-- O heartbeat chega antes do evento alarm_on, então o painel pode silenciar
-- antes de a linha em alarms existir, e request_silence_alarm não tinha onde
-- gravar acknowledged_by. Agora o alarm_silenced preenche a partir do comando.
-- (Igual à versão anterior, exceto o bloco 'alarm_silenced', 'alarm_off'.)
-- -----------------------------------------------------------------------------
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
        update alarms a
           set ended_at = v_at,
               end_reason = case when v_type = 'alarm_silenced' then 'silenced' else 'disarmed' end,
               acknowledged_by = case
                 when v_type = 'alarm_silenced' then coalesce(a.acknowledged_by, (
                   select c.created_by from commands c
                   where c.device_id = p_device and c.type = 'silence_alarm'
                   order by c.id desc limit 1
                 ))
                 else a.acknowledged_by
               end
         where a.device_id = p_device and a.ended_at is null;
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

-- create or replace mantém os grants, mas reforça: só a service_role (Next.js) executa.
revoke execute on function public.device_ingest_events(uuid, bigint, jsonb) from public, anon, authenticated;
grant  execute on function public.device_ingest_events(uuid, bigint, jsonb) to service_role;

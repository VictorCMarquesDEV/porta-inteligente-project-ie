-- =============================================================================
-- Porta Inteligente — schema inicial
-- =============================================================================
-- Regras:
--   * O dashboard (usuário autenticado) só LÊ tabelas; toda escrita passa por
--     funções RPC "security definer" que validam a sessão.
--   * A ESP32 nunca acessa o Supabase diretamente: o Next.js autentica o token
--     do dispositivo e chama as RPCs de dispositivo com a service_role key.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.device_mode    as enum ('counter', 'security');
create type public.mode_source    as enum ('manual', 'schedule');
create type public.event_type     as enum (
  'entry', 'exit',
  'door_open', 'door_close',
  'alarm_on', 'alarm_off', 'alarm_silenced',
  'mode_changed', 'boot'
);
create type public.command_type   as enum ('silence_alarm');
create type public.command_status as enum ('pending', 'sent', 'acked');

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
create table public.devices (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  location         text,
  desired_mode     public.device_mode not null default 'counter',
  reported_mode    public.device_mode,
  door_state       text check (door_state in ('open', 'closed')),
  alarm_active     boolean not null default false,
  last_seen_at     timestamptz,
  firmware_version text,
  rssi             int,
  uptime_s         bigint,
  created_at       timestamptz not null default now()
);

-- Credencial da placa em tabela separada e SEM policy de leitura:
-- nem o usuário logado consegue ler, só a service_role (Next.js).
create table public.device_credentials (
  device_id  uuid primary key references public.devices(id) on delete cascade,
  token_hash text not null unique,                 -- sha256 (hex) do token
  created_at timestamptz not null default now()
);

create table public.events (
  id          bigserial primary key,
  device_id   uuid not null references public.devices(id) on delete cascade,
  boot_id     bigint not null default 0,          -- aleatório a cada boot da placa
  seq         bigint not null,                    -- sequência dentro do boot
  type        public.event_type not null,
  occurred_at timestamptz not null,               -- hora em que aconteceu (placa)
  received_at timestamptz not null default now(), -- hora em que chegou
  payload     jsonb not null default '{}'::jsonb,
  unique (device_id, boot_id, seq)                -- idempotência de reenvio
);
create index events_device_time_idx on public.events (device_id, occurred_at desc);
create index events_device_type_time_idx on public.events (device_id, type, occurred_at desc);

create table public.mode_changes (
  id           bigserial primary key,
  device_id    uuid not null references public.devices(id) on delete cascade,
  from_mode    public.device_mode,
  to_mode      public.device_mode not null,
  source       public.mode_source not null,
  requested_by uuid references auth.users(id),
  requested_at timestamptz not null default now(),
  applied_at   timestamptz                         -- quando a placa confirmou
);
create index mode_changes_device_time_idx on public.mode_changes (device_id, requested_at desc);

create table public.alarms (
  id              bigserial primary key,
  device_id       uuid not null references public.devices(id) on delete cascade,
  started_at      timestamptz not null,
  ended_at        timestamptz,
  end_reason      text check (end_reason in ('silenced', 'disarmed')),
  acknowledged_by uuid references auth.users(id)
);
create index alarms_device_time_idx on public.alarms (device_id, started_at desc);

create table public.schedule_settings (
  device_id      uuid primary key references public.devices(id) on delete cascade,
  enabled        boolean not null default false,
  timezone       text not null default 'America/Recife',
  override_until timestamptz,                     -- troca manual vale até aqui
  updated_at     timestamptz not null default now()
);

-- Intervalos de FUNCIONAMENTO (modo counter). Fora deles = modo security.
create table public.schedule_intervals (
  id         bigserial primary key,
  device_id  uuid not null references public.devices(id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),  -- 0 = domingo
  start_time time not null,
  end_time   time not null,
  check (end_time > start_time)
);
create index schedule_intervals_device_idx on public.schedule_intervals (device_id, weekday);

create table public.commands (
  id         bigserial primary key,
  device_id  uuid not null references public.devices(id) on delete cascade,
  type       public.command_type not null,
  status     public.command_status not null default 'pending',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  acked_at   timestamptz
);
create index commands_device_status_idx on public.commands (device_id, status);

-- Todo dispositivo novo ganha uma linha de configuração de agenda
create or replace function public.tg_device_defaults()
returns trigger language plpgsql as $$
begin
  insert into public.schedule_settings (device_id) values (new.id)
  on conflict do nothing;
  return new;
end $$;

create trigger device_defaults
after insert on public.devices
for each row execute function public.tg_device_defaults();

-- -----------------------------------------------------------------------------
-- RLS: autenticado lê tudo, ninguém escreve direto (só via RPC)
-- -----------------------------------------------------------------------------
alter table public.devices            enable row level security;
alter table public.events             enable row level security;
alter table public.mode_changes       enable row level security;
alter table public.alarms             enable row level security;
alter table public.schedule_settings  enable row level security;
alter table public.schedule_intervals enable row level security;
alter table public.commands           enable row level security;

create policy "authenticated read" on public.devices            for select to authenticated using (true);
create policy "authenticated read" on public.events             for select to authenticated using (true);
create policy "authenticated read" on public.mode_changes       for select to authenticated using (true);
create policy "authenticated read" on public.alarms             for select to authenticated using (true);
create policy "authenticated read" on public.schedule_settings  for select to authenticated using (true);
create policy "authenticated read" on public.schedule_intervals for select to authenticated using (true);
create policy "authenticated read" on public.commands           for select to authenticated using (true);

-- device_credentials: RLS ligado e nenhuma policy = inacessível para anon/authenticated
alter table public.device_credentials enable row level security;

-- -----------------------------------------------------------------------------
-- Realtime
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.devices, public.events, public.mode_changes, public.alarms,
  public.commands, public.schedule_settings;

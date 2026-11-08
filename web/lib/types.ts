// Tipos espelhando o schema em supabase/migrations.
// (Alternativa: `supabase gen types typescript` gera isso automaticamente.)

export type DeviceMode = 'counter' | 'security'
export type ModeSource = 'manual' | 'schedule'
export type EventType =
  | 'entry'
  | 'exit'
  | 'door_open'
  | 'door_close'
  | 'alarm_on'
  | 'alarm_off'
  | 'alarm_silenced'
  | 'mode_changed'
  | 'boot'

export interface Device {
  id: string
  name: string
  location: string | null
  desired_mode: DeviceMode
  reported_mode: DeviceMode | null
  door_state: 'open' | 'closed' | null
  alarm_active: boolean
  last_seen_at: string | null
  firmware_version: string | null
  rssi: number | null
  uptime_s: number | null
  created_at: string
}

export interface DeviceEvent {
  id: number
  device_id: string
  boot_id: number
  seq: number
  type: EventType
  occurred_at: string
  received_at: string
  payload: Record<string, unknown>
}

export interface ModeChange {
  id: number
  device_id: string
  from_mode: DeviceMode | null
  to_mode: DeviceMode
  source: ModeSource
  requested_by: string | null
  requested_at: string
  applied_at: string | null
}

export interface Alarm {
  id: number
  device_id: string
  started_at: string
  ended_at: string | null
  end_reason: 'silenced' | 'disarmed' | null
  acknowledged_by: string | null
}

export interface ScheduleSettings {
  device_id: string
  enabled: boolean
  timezone: string
  override_until: string | null
  updated_at: string
}

export interface ScheduleInterval {
  id?: number
  weekday: number // 0 = domingo
  start_time: string // "HH:MM" ou "HH:MM:SS"
  end_time: string
}

export interface FlowBucket {
  bucket: string
  entries: number
  exits: number
}

export interface DailyTotal {
  day: string
  entries: number
  exits: number
}

export interface HeatCell {
  weekday: number
  hour: number
  avg_entries: number
}

export interface DashboardSummary {
  timezone: string
  day_start: string
  alarms_today: number
  avg_apply_seconds_30d: number | null
}

export interface DashboardData {
  device: Device
  schedule: ScheduleSettings | null
  summary: DashboardSummary
  flow: FlowBucket[]
  daily: DailyTotal[]
  heatmap: HeatCell[]
  modeChanges: ModeChange[]
  modeAtDayStart: DeviceMode
  alarms: Alarm[]
  recentEvents: DeviceEvent[]
  generatedAt: number
}

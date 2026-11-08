import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type {
  Alarm,
  DailyTotal,
  DashboardData,
  DashboardSummary,
  Device,
  DeviceEvent,
  DeviceMode,
  FlowBucket,
  HeatCell,
  ModeChange,
  ScheduleInterval,
  ScheduleSettings,
} from '@/lib/types'

const DEVICE_COLUMNS =
  'id,name,location,desired_mode,reported_mode,door_state,alarm_active,last_seen_at,firmware_version,rssi,uptime_s,created_at'

/** Projeto com uma única placa: pega o primeiro dispositivo cadastrado. */
export async function getDevice(): Promise<Device | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('devices')
    .select(DEVICE_COLUMNS)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data as Device | null
}

export async function getDashboardData(): Promise<DashboardData | null> {
  const device = await getDevice()
  if (!device) return null

  const supabase = await createClient()
  const id = device.id

  const { data: summary, error: summaryError } = await supabase.rpc('dashboard_summary', { p_device: id })
  if (summaryError) throw summaryError
  const s = summary as DashboardSummary

  const [schedule, flow, daily, heatmap, changes, before, alarms, events] = await Promise.all([
    supabase.from('schedule_settings').select('*').eq('device_id', id).maybeSingle(),
    supabase.rpc('flow_by_bucket', { p_device: id, p_bucket_minutes: 15 }),
    supabase.rpc('daily_totals', { p_device: id, p_days: 30 }),
    supabase.rpc('weekly_heatmap', { p_device: id, p_weeks: 4 }),
    supabase
      .from('mode_changes')
      .select('*')
      .eq('device_id', id)
      .gte('requested_at', s.day_start)
      .order('requested_at', { ascending: true }),
    supabase
      .from('mode_changes')
      .select('to_mode')
      .eq('device_id', id)
      .lt('requested_at', s.day_start)
      .order('requested_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('alarms')
      .select('*')
      .eq('device_id', id)
      .gte('started_at', s.day_start)
      .order('started_at', { ascending: true }),
    supabase
      .from('events')
      .select('*')
      .eq('device_id', id)
      .order('occurred_at', { ascending: false })
      .limit(30),
  ])

  for (const r of [schedule, flow, daily, heatmap, changes, before, alarms, events]) {
    if (r.error) throw r.error
  }

  const modeChanges = (changes.data ?? []) as ModeChange[]
  const modeAtDayStart: DeviceMode =
    (before.data?.to_mode as DeviceMode | undefined) ??
    modeChanges[0]?.from_mode ??
    device.reported_mode ??
    device.desired_mode

  return {
    device,
    schedule: schedule.data as ScheduleSettings | null,
    summary: s,
    flow: (flow.data ?? []) as FlowBucket[],
    daily: (daily.data ?? []) as DailyTotal[],
    heatmap: ((heatmap.data ?? []) as HeatCell[]).map((c) => ({ ...c, avg_entries: Number(c.avg_entries) })),
    modeChanges,
    modeAtDayStart,
    alarms: (alarms.data ?? []) as Alarm[],
    recentEvents: (events.data ?? []) as DeviceEvent[],
    generatedAt: Date.now(),
  }
}

export async function getScheduleData() {
  const device = await getDevice()
  if (!device) return null

  const supabase = await createClient()
  const [settings, intervals] = await Promise.all([
    supabase.from('schedule_settings').select('*').eq('device_id', device.id).maybeSingle(),
    supabase
      .from('schedule_intervals')
      .select('weekday,start_time,end_time')
      .eq('device_id', device.id)
      .order('weekday')
      .order('start_time'),
  ])
  if (settings.error) throw settings.error
  if (intervals.error) throw intervals.error

  return {
    device,
    settings: settings.data as ScheduleSettings | null,
    intervals: ((intervals.data ?? []) as ScheduleInterval[]).map((i) => ({
      weekday: i.weekday,
      start_time: i.start_time.slice(0, 5),
      end_time: i.end_time.slice(0, 5),
    })),
  }
}

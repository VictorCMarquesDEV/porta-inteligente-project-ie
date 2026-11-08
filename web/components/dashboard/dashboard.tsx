'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeftFromLine, ArrowRightToLine, DoorClosed, DoorOpen, Siren, Timer, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatTime, ONLINE_THRESHOLD_MS, zonedParts } from '@/lib/time'
import type { Alarm, DashboardData, Device, DeviceEvent, ModeChange, ScheduleSettings } from '@/lib/types'
import { ModeSwitch } from './mode-switch'
import { AlarmBanner } from './alarm-banner'
import { StatTile } from './stat-tile'
import { EventFeed } from './event-feed'
import { DeviceHealth } from './device-health'
import { HourlyFlowChart, type HourlyRow } from '@/components/charts/hourly-flow-chart'
import { OccupancyChart, type OccupancyRow } from '@/components/charts/occupancy-chart'
import { DailyTotalsChart } from '@/components/charts/daily-totals-chart'
import { WeeklyHeatmap } from '@/components/charts/weekly-heatmap'
import { ModeTimeline } from '@/components/charts/mode-timeline'

const BUCKET_MS = 15 * 60_000
const FULL_REFRESH_MS = 5 * 60_000 // reconsulta agregações pesadas (heatmap, 30 dias)

function upsertById<T extends { id: number }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id)
  if (i === -1) return [...list, item]
  const next = [...list]
  next[i] = item
  return next
}

export function Dashboard({ initial }: { initial: DashboardData }) {
  const router = useRouter()
  const tz = initial.summary.timezone
  const dayStart = initial.summary.day_start
  const deviceId = initial.device.id

  // ---------------- estado (inicia com dados do servidor) ----------------
  const [device, setDevice] = useState<Device>(initial.device)
  const [schedule, setSchedule] = useState<ScheduleSettings | null>(initial.schedule)
  const [flow, setFlow] = useState(initial.flow)
  const [daily, setDaily] = useState(initial.daily)
  const [modeChanges, setModeChanges] = useState<ModeChange[]>(initial.modeChanges)
  const [alarms, setAlarms] = useState<Alarm[]>(initial.alarms)
  const [events, setEvents] = useState<DeviceEvent[]>(initial.recentEvents)
  const [now, setNow] = useState(initial.generatedAt)

  // Quando o servidor manda dados novos (router.refresh), substitui o estado local.
  // (padrão "ajustar estado quando a prop muda", sem useEffect)
  const [prevInitial, setPrevInitial] = useState(initial)
  if (initial !== prevInitial) {
    setPrevInitial(initial)
    setDevice(initial.device)
    setSchedule(initial.schedule)
    setFlow(initial.flow)
    setDaily(initial.daily)
    setModeChanges(initial.modeChanges)
    setAlarms(initial.alarms)
    setEvents(initial.recentEvents)
  }

  // ---------------- relógio: online/offline e virada do dia ----------------
  const dayKeyRef = useRef(zonedParts(new Date(), tz).dateKey)
  useEffect(() => {
    const tick = () => {
      setNow(Date.now())
      const key = zonedParts(new Date(), tz).dateKey
      if (key !== dayKeyRef.current) {
        dayKeyRef.current = key
        router.refresh() // novo dia: zera contadores do dia
      }
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 5_000)
    const full = setInterval(() => router.refresh(), FULL_REFRESH_MS)
    return () => {
      clearTimeout(first)
      clearInterval(id)
      clearInterval(full)
    }
  }, [router, tz])

  // ---------------- Supabase Realtime ----------------
  useEffect(() => {
    const supabase = createClient()
    let wasSubscribed = false
    const startMs = Date.parse(dayStart)

    const channel = supabase
      .channel(`device-${deviceId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'events', filter: `device_id=eq.${deviceId}` },
        (payload) => {
          const e = payload.new as DeviceEvent
          setEvents((prev) => [e, ...prev.filter((x) => x.id !== e.id)].slice(0, 30))
          if (e.type !== 'entry' && e.type !== 'exit') return
          const key = e.type === 'entry' ? 'entries' : 'exits'

          // Incrementa o balde de 15 min correspondente (sem reconsultar o banco)
          const idx = Math.floor((Date.parse(e.occurred_at) - startMs) / BUCKET_MS)
          setFlow((prev) => {
            if (idx < 0 || idx >= prev.length) return prev
            const next = [...prev]
            next[idx] = { ...next[idx], [key]: next[idx][key] + 1 }
            return next
          })
          const dayKey = zonedParts(new Date(e.occurred_at), tz).dateKey
          setDaily((prev) => prev.map((d) => (d.day === dayKey ? { ...d, [key]: d[key] + 1 } : d)))
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'devices', filter: `id=eq.${deviceId}` },
        (payload) => setDevice((prev) => ({ ...prev, ...(payload.new as Device) })),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mode_changes', filter: `device_id=eq.${deviceId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') return
          setModeChanges((prev) => upsertById(prev, payload.new as ModeChange))
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alarms', filter: `device_id=eq.${deviceId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') return
          setAlarms((prev) => upsertById(prev, payload.new as Alarm))
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'schedule_settings', filter: `device_id=eq.${deviceId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') return
          setSchedule(payload.new as ScheduleSettings)
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Reconectou depois de uma queda: busca o que perdeu
          if (wasSubscribed) router.refresh()
          wasSubscribed = true
        }
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [deviceId, dayStart, tz, router])

  // ---------------- métricas derivadas ----------------
  const online = device.last_seen_at != null && now - Date.parse(device.last_seen_at) < ONLINE_THRESHOLD_MS

  const derived = useMemo(() => {
    const entriesToday = flow.reduce((s, b) => s + b.entries, 0)
    const exitsToday = flow.reduce((s, b) => s + b.exits, 0)

    // Ocupação: soma acumulada (nunca negativa), só até o balde atual
    const nowIdx = Math.floor((now - Date.parse(dayStart)) / BUCKET_MS)
    let occ = 0
    let peakValue = -1
    let peakLabel = ''
    const occupancy: OccupancyRow[] = []
    flow.forEach((b, i) => {
      const label = formatTime(b.bucket, tz)
      if (i > nowIdx) {
        occupancy.push({ label, occupancy: null })
        return
      }
      occ = Math.max(0, occ + b.entries - b.exits)
      if (occ > peakValue) {
        peakValue = occ
        peakLabel = label
      }
      occupancy.push({ label, occupancy: occ })
    })
    const peak = peakValue >= 0 ? { value: peakValue, label: peakLabel } : null

    // Fluxo por hora (agrupa 4 baldes de 15 min)
    const hourly: HourlyRow[] = Array.from({ length: 24 }, (_, h) => {
      const slice = flow.slice(h * 4, h * 4 + 4)
      return {
        hour: h,
        label: `${String(h).padStart(2, '0')}h`,
        entries: slice.reduce((s, b) => s + b.entries, 0),
        exits: slice.reduce((s, b) => s + b.exits, 0),
      }
    })

    // Tempo médio de permanência estimado pela Lei de Little: W = L / λ
    const firstIdx = flow.findIndex((b) => b.entries > 0)
    let dwellMin: number | null = null
    if (firstIdx >= 0 && nowIdx > firstIdx && entriesToday > 0) {
      const span = occupancy.slice(firstIdx, nowIdx + 1).map((o) => o.occupancy ?? 0)
      const L = span.reduce((s, v) => s + v, 0) / span.length // pessoas
      const hours = (span.length * BUCKET_MS) / 3_600_000
      const lambda = entriesToday / hours // pessoas/hora
      dwellMin = lambda > 0 ? (L / lambda) * 60 : null
    }

    return { entriesToday, exitsToday, currentOccupancy: occ, occupancy, hourly, peak, dwellMin }
  }, [flow, now, dayStart, tz])

  const alarmsToday = alarms.filter((a) => Date.parse(a.started_at) >= Date.parse(dayStart)).length
  const openAlarm = alarms.find((a) => !a.ended_at)
  const doorOpen = device.door_state === 'open'

  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <AlarmBanner
        key={openAlarm?.id ?? (device.alarm_active ? 'active' : 'none')}
        deviceId={device.id} active={device.alarm_active} openAlarm={openAlarm} timezone={tz} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <ModeSwitch device={device} schedule={schedule} online={online} timezone={tz} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          <StatTile
            hero
            className="col-span-2 md:col-span-1"
            label="Ocupação atual"
            icon={Users}
            value={derived.currentOccupancy.toLocaleString('pt-BR')}
            detail={derived.peak && derived.peak.value > 0 ? `Pico: ${derived.peak.value}` : 'Pessoas no local'}
          />
          <StatTile
            label="Entradas hoje"
            icon={ArrowRightToLine}
            value={derived.entriesToday.toLocaleString('pt-BR')}
          />
          <StatTile label="Saídas hoje" icon={ArrowLeftFromLine} value={derived.exitsToday.toLocaleString('pt-BR')} />
          <StatTile
            label="Porta"
            icon={doorOpen ? DoorOpen : DoorClosed}
            tone={doorOpen && device.desired_mode === 'security' ? 'critical' : 'muted'}
            value={device.door_state == null ? '—' : doorOpen ? 'Aberta' : 'Fechada'}
          />
          <StatTile
            label="Alarmes hoje"
            icon={Siren}
            tone={alarmsToday > 0 ? 'critical' : 'muted'}
            value={alarmsToday}
          />
          <StatTile
            className="col-span-2 md:col-span-1"
            label="Permanência média"
            icon={Timer}
            value={derived.dwellMin != null ? `≈ ${Math.round(derived.dwellMin)} min` : '—'}
            detail="Estimativa (Lei de Little)"
          />
        </div>
      </div>

      <ModeTimeline
        dayStart={dayStart}
        now={now}
        timezone={tz}
        modeAtDayStart={initial.modeAtDayStart}
        changes={modeChanges}
        alarms={alarms}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HourlyFlowChart data={derived.hourly} />
        <OccupancyChart data={derived.occupancy} peak={derived.peak} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DailyTotalsChart data={daily} />
        <WeeklyHeatmap data={initial.heatmap} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <EventFeed events={events} timezone={tz} />
        <DeviceHealth
          device={device}
          online={online}
          avgApplySeconds={initial.summary.avg_apply_seconds_30d}
          timezone={tz}
        />
      </div>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { Triangle } from 'lucide-react'
import { Card, LegendItem } from '@/components/ui/card'
import { formatTime, plural } from '@/lib/time'
import type { Alarm, DeviceMode, ModeChange } from '@/lib/types'

const DAY_MS = 86_400_000
const MODE_LABEL: Record<DeviceMode, string> = { counter: 'Aberto ao público', security: 'Segurança' }
const MODE_COLOR: Record<DeviceMode, string> = { counter: 'var(--mode-counter)', security: 'var(--mode-security)' }

type Segment = { mode: DeviceMode; start: number; end: number; source?: string }

export function ModeTimeline({
  dayStart,
  now,
  timezone,
  modeAtDayStart,
  changes,
  alarms,
}: {
  dayStart: string
  now: number
  timezone: string
  modeAtDayStart: DeviceMode
  changes: ModeChange[]
  alarms: Alarm[]
}) {
  const [hover, setHover] = useState<string | null>(null)
  const hoverProps = (label: string) => ({
    onPointerEnter: () => setHover(label),
    onPointerLeave: (e: React.PointerEvent) => e.pointerType === 'mouse' && setHover(null),
    onClick: () => setHover(label),
    onFocus: () => setHover(label),
  })
  const start = Date.parse(dayStart)
  const nowClamped = Math.min(Math.max(now, start), start + DAY_MS)

  // Usa a hora em que a placa confirmou (applied_at); se ainda não confirmou, a hora do pedido.
  const segments: Segment[] = []
  let current: Segment = { mode: modeAtDayStart, start, end: nowClamped }
  for (const c of [...changes].sort((a, b) => a.requested_at.localeCompare(b.requested_at))) {
    const t = Date.parse(c.applied_at ?? c.requested_at)
    if (t <= current.start || t > nowClamped) continue
    segments.push({ ...current, end: t })
    current = { mode: c.to_mode, start: t, end: nowClamped, source: c.source }
  }
  segments.push(current)

  const pctOf = (ms: number) => `${Math.round((ms / DAY_MS) * 1e6) / 1e4}%`
  const pct = (t: number) => pctOf(t - start)
  const counterMs = segments.filter((s) => s.mode === 'counter').reduce((a, s) => a + (s.end - s.start), 0)
  const openHours = counterMs / 3_600_000

  return (
    <Card
      title="Linha do tempo de modos"
      subtitle={`Hoje: ${openHours.toFixed(1).replace('.', ',')} h aberto ao público · ${plural(alarms.length, 'alarme', 'alarmes')}`}
      action={
        <div className="flex flex-wrap justify-center gap-3">
          <LegendItem color={MODE_COLOR.counter} label="Aberto" />
          <LegendItem color={MODE_COLOR.security} label="Segurança" />
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
            <Triangle className="size-2.5 fill-critical text-critical" aria-hidden /> Alarme
          </span>
        </div>
      }
    >
      <div className="relative pt-4">
        {/* marcadores de alarme */}
        {alarms.map((a) => {
          const t = Date.parse(a.started_at)
          if (t < start || t > start + DAY_MS) return null
          const label = `Alarme às ${formatTime(a.started_at, timezone)}${a.end_reason === 'silenced' ? ' (silenciado)' : a.end_reason === 'disarmed' ? ' (desarmado)' : ' (ativo)'
            }`
          return (
            <button
              key={a.id}
              type="button"
              className="absolute top-0 -translate-x-1/2 leading-none text-critical"
              style={{ left: pct(t) }}
              aria-label={label}
              {...hoverProps(label)}
            >
              <Triangle className="size-2.5 fill-critical" aria-hidden />
            </button>
          )
        })}

        <div className="relative h-7 overflow-hidden rounded-md bg-surface-2">
          {segments.map((s, i) => {
            const label = `${MODE_LABEL[s.mode]}: ${formatTime(new Date(s.start), timezone)} – ${s.end >= nowClamped && now < start + DAY_MS ? 'agora' : formatTime(new Date(s.end), timezone)
              }${s.source === 'schedule' ? ' (agenda)' : s.source === 'manual' ? ' (manual)' : ''}`
            return (
              <button
                key={i}
                type="button"
                aria-label={label}
                className="absolute inset-y-0 border-r-2 border-surface outline-none focus-visible:ring-2 focus-visible:ring-accent"
                style={{ left: pct(s.start), width: pctOf(s.end - s.start), backgroundColor: MODE_COLOR[s.mode] }}
                {...hoverProps(label)}
              />
            )
          })}
        </div>

        <div className="tabular mt-1 flex justify-between text-[10px] text-muted">
          {[0, 6, 12, 18, 24].map((h) => (
            <span key={h}>{String(h).padStart(2, '0')}h</span>
          ))}
        </div>
      </div>
      <p className="mt-2 min-h-4 text-xs text-ink-2" aria-live="polite">
        {hover ?? (
          <>
            <span className="md:hidden">Toque na faixa para ver os horários</span>
            <span className="hidden md:inline">Passe o mouse sobre a faixa para ver os horários</span>
          </>
        )}
      </p>
    </Card>
  )
}

import {
  ArrowLeftFromLine,
  ArrowRightToLine,
  BellOff,
  DoorClosed,
  DoorOpen,
  Power,
  RefreshCw,
  ShieldOff,
  Siren,
  type LucideIcon,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { formatDateTime } from '@/lib/time'
import type { DeviceEvent, EventType } from '@/lib/types'

const META: Record<EventType, { label: string; icon: LucideIcon; color: string }> = {
  entry: { label: 'Entrada', icon: ArrowRightToLine, color: 'var(--series-entry)' },
  exit: { label: 'Saída', icon: ArrowLeftFromLine, color: 'var(--series-exit)' },
  door_open: { label: 'Porta aberta', icon: DoorOpen, color: 'var(--text-secondary)' },
  door_close: { label: 'Porta fechada', icon: DoorClosed, color: 'var(--text-secondary)' },
  alarm_on: { label: 'Alarme disparado', icon: Siren, color: 'var(--status-critical)' },
  alarm_off: { label: 'Alarme desligado (desarmado)', icon: ShieldOff, color: 'var(--text-secondary)' },
  alarm_silenced: { label: 'Alarme silenciado', icon: BellOff, color: 'var(--text-secondary)' },
  mode_changed: { label: 'Modo alterado', icon: RefreshCw, color: 'var(--text-secondary)' },
  boot: { label: 'Placa reiniciada', icon: Power, color: 'var(--text-secondary)' },
}

function describe(e: DeviceEvent) {
  if (e.type === 'mode_changed') {
    const mode = e.payload?.mode
    return mode === 'security' ? 'Modo segurança ativado' : mode === 'counter' ? 'Aberto ao público' : META.mode_changed.label
  }
  return META[e.type].label
}

export function EventFeed({ events, timezone }: { events: DeviceEvent[]; timezone: string }) {
  return (
    <Card title="Eventos ao vivo" subtitle="Últimos 30 eventos da placa" className="lg:flex lg:flex-col">
      {events.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Nenhum evento ainda</p>
      ) : (
        <div className="relative lg:min-h-24 lg:flex-1">
          <ol
            className="max-h-80 divide-y divide-line overflow-y-auto pr-1 lg:absolute lg:inset-0 lg:max-h-none"
            aria-live="polite"
          >
            {events.map((e) => {
              const m = META[e.type]
              const Icon = m.icon
              return (
                <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
                  <Icon className="size-4 shrink-0" style={{ color: m.color }} aria-hidden />
                  <span className="flex-1">{describe(e)}</span>
                  <time className="tabular text-xs text-muted" dateTime={e.occurred_at}>
                    {formatDateTime(e.occurred_at, timezone)}
                  </time>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </Card>
  )
}

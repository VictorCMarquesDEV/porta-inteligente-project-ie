import { Card } from '@/components/ui/card'
import { formatDateTime, formatDuration } from '@/lib/time'
import type { Device } from '@/lib/types'

function signalLabel(rssi: number | null) {
  if (rssi == null) return '—'
  const q = rssi >= -55 ? 'excelente' : rssi >= -67 ? 'bom' : rssi >= -75 ? 'fraco' : 'muito fraco'
  return `${rssi} dBm (${q})`
}

export function DeviceHealth({
  device,
  online,
  avgApplySeconds,
  timezone,
}: {
  device: Device
  online: boolean
  avgApplySeconds: number | null
  timezone: string
}) {
  const rows: [string, React.ReactNode][] = [
    [
      'Conexão',
      <span key="c" className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className="size-2 rounded-full"
          style={{ backgroundColor: online ? 'var(--status-good)' : 'var(--status-critical)' }}
        />
        {online ? 'Online' : 'Offline'}
      </span>,
    ],
    ['Último contato', device.last_seen_at ? formatDateTime(device.last_seen_at, timezone) : 'Nunca'],
    ['Sinal Wi-Fi', signalLabel(device.rssi)],
    ['Ligada há', device.uptime_s != null && online ? formatDuration(device.uptime_s) : '—'],
    ['Firmware', device.firmware_version ?? '—'],
    [
      'Tempo médio p/ aplicar modo',
      avgApplySeconds != null ? `${avgApplySeconds.toLocaleString('pt-BR')} s (30 dias)` : '—',
    ],
  ]

  return (
    <Card title="Saúde da placa" subtitle={device.name + (device.location ? ` · ${device.location}` : '')}>
      <dl className="divide-y divide-line text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-2">
            <dt className="text-ink-2">{k}</dt>
            <dd className="tabular text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

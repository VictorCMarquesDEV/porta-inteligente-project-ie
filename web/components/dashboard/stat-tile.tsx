import type { LucideIcon } from 'lucide-react'

export function StatTile({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'default',
  hero = false,
}: {
  label: string
  value: React.ReactNode
  detail?: React.ReactNode
  icon?: LucideIcon
  tone?: 'default' | 'good' | 'warning' | 'critical' | 'muted'
  hero?: boolean
}) {
  const toneColor = {
    default: 'var(--text-muted)',
    good: 'var(--status-good)',
    warning: 'var(--status-warning)',
    critical: 'var(--status-critical)',
    muted: 'var(--text-muted)',
  }[tone]

  return (
    <div className={`flex flex-col rounded-2xl border border-line bg-surface p-4 ${hero ? 'sm:p-5' : ''}`}>
      <div className="flex items-center gap-1.5 text-xs text-ink-2">
        {Icon && <Icon className="size-3.5" style={{ color: toneColor }} aria-hidden />}
        {label}
      </div>
      <div className={`mt-2 font-semibold leading-none ${hero ? 'text-5xl' : 'text-2xl'}`}>{value}</div>
      {detail && <div className="mt-2 text-xs text-muted">{detail}</div>}
    </div>
  )
}

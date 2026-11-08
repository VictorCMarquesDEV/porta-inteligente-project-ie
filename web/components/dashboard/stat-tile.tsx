import type { LucideIcon } from 'lucide-react'

export function StatTile({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'default',
  hero = false,
  className = '',
}: {
  label: string
  value: React.ReactNode
  detail?: React.ReactNode
  icon?: LucideIcon
  tone?: 'default' | 'good' | 'warning' | 'critical' | 'muted'
  hero?: boolean
  className?: string
}) {
  const toneColor = {
    default: 'var(--text-muted)',
    good: 'var(--status-good)',
    warning: 'var(--status-warning)',
    critical: 'var(--status-critical)',
    muted: 'var(--text-muted)',
  }[tone]

  return (
    <div className={`flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-4 ${hero ? 'md:p-5' : ''} ${className}`}>
      <div className="flex items-center gap-1.5 text-xs text-ink-2">
        {Icon && <Icon className="size-3.5 shrink-0" style={{ color: toneColor }} aria-hidden />}
        <span className="truncate md:whitespace-normal">{label}</span>
      </div>
      <div className={`mt-2 font-semibold leading-none ${hero ? 'text-4xl md:text-5xl' : 'text-2xl'}`}>{value}</div>
      {detail && <div className="mt-2 text-xs text-muted">{detail}</div>}
    </div>
  )
}

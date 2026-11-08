export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string
  subtitle?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-surface p-4 md:p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {action && <div className="flex justify-center md:justify-end">{action}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function LegendItem({ color, label, shape = 'square' }: { color: string; label: string; shape?: 'square' | 'line' }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
      <span
        aria-hidden
        className={shape === 'line' ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-[3px]'}
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  )
}

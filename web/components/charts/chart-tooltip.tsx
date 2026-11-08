// Tooltip compartilhado pelos gráficos Recharts (texto sempre em tokens de texto;
// a cor da série aparece só no marcador ao lado).

export type TooltipRow = { color: string; label: string; value: string }

export function TooltipBox({ title, rows }: { title: string; rows: TooltipRow[] }) {
  return (
    <div className="min-w-36 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-[2px]" style={{ backgroundColor: r.color }} />
            {r.label}
          </span>
          <span className="tabular font-medium text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  )
}

/** Props que o Recharts injeta no elemento passado em <Tooltip content={...} />. */
export type InjectedTooltipProps<T> = {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: T }>
}

export const axisTick = { fill: 'var(--text-muted)', fontSize: 11 }

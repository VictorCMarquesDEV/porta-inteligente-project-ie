'use client'

import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { WEEKDAYS_PT, WEEKDAYS_SHORT_PT } from '@/lib/time'
import type { HeatCell } from '@/lib/types'

// Ordem de exibição: segunda → domingo
const ROW_ORDER = [1, 2, 3, 4, 5, 6, 0]
const HOURS = Array.from({ length: 24 }, (_, h) => h)

/** Sequencial de um matiz: opacidade do azul sobre a superfície (claro→escuro / escuro→claro). */
function cellStyle(value: number, max: number): React.CSSProperties {
  if (value <= 0 || max <= 0) return { backgroundColor: 'var(--surface-2)' }
  const t = value / max
  return {
    backgroundColor: `color-mix(in oklab, var(--series-entry) ${Math.round(15 + t * 85)}%, var(--surface))`,
  }
}

export function WeeklyHeatmap({ data }: { data: HeatCell[] }) {
  const [hover, setHover] = useState<HeatCell | null>(null)
  const max = Math.max(0, ...data.map((c) => c.avg_entries))
  const get = (w: number, h: number) => data.find((c) => c.weekday === w && c.hour === h)

  return (
    <Card
      title="Horários de pico"
      subtitle="Média de entradas por dia da semana e hora (últimas 4 semanas)"
      action={
        <div className="flex items-center gap-1.5 text-xs text-muted" aria-hidden>
          <span>Menos</span>
          {[0.15, 0.4, 0.65, 1].map((t) => (
            <span
              key={t}
              className="size-3 rounded-[3px]"
              style={{ backgroundColor: `color-mix(in oklab, var(--series-entry) ${t * 100}%, var(--surface))` }}
            />
          ))}
          <span>Mais</span>
        </div>
      }
    >
      <div className="overflow-x-auto">
        <div className="min-w-[560px]">
          <div className="grid grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-[2px]">
            {ROW_ORDER.map((w) => (
              <Row key={w} weekday={w} get={get} max={max} onHover={setHover} />
            ))}
            <span />
            {HOURS.map((h) => (
              <span key={h} className="tabular pt-1 text-center text-[10px] text-muted">
                {h % 3 === 0 ? `${h}h` : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 min-h-4 text-xs text-ink-2" aria-live="polite">
        {hover
          ? `${WEEKDAYS_PT[hover.weekday]}, ${hover.hour}h–${hover.hour + 1}h: ${hover.avg_entries.toLocaleString('pt-BR')} entradas em média`
          : (
            <>
              <span className="md:hidden">Toque numa célula para ver o valor · arraste para o lado</span>
              <span className="hidden md:inline">Passe o mouse sobre uma célula para ver o valor</span>
            </>
          )}
      </p>
    </Card>
  )
}

function Row({
  weekday,
  get,
  max,
  onHover,
}: {
  weekday: number
  get: (w: number, h: number) => HeatCell | undefined
  max: number
  onHover: (c: HeatCell | null) => void
}) {
  return (
    <>
      <span className="flex items-center text-xs text-ink-2">{WEEKDAYS_SHORT_PT[weekday]}</span>
      {HOURS.map((h) => {
        const cell = get(weekday, h) ?? { weekday, hour: h, avg_entries: 0 }
        return (
          <button
            key={h}
            type="button"
            className="aspect-square rounded-[3px] outline-none transition hover:ring-2 hover:ring-ink/40 focus-visible:ring-2 focus-visible:ring-accent"
            style={cellStyle(cell.avg_entries, max)}
            aria-label={`${WEEKDAYS_PT[weekday]} ${h}h: ${cell.avg_entries} entradas em média`}
            onPointerEnter={() => onHover(cell)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
            onClick={() => onHover(cell)}
            onFocus={() => onHover(cell)}
          />
        )
      })}
    </>
  )
}

'use client'

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { formatShortDate, WEEKDAYS_SHORT_PT } from '@/lib/time'
import type { DailyTotal } from '@/lib/types'
import { axisTick, TooltipBox, type InjectedTooltipProps } from './chart-tooltip'

type Row = DailyTotal & { label: string; weekday: string }

function DayTooltip({ active, payload }: InjectedTooltipProps<Row>) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <TooltipBox
      title={`${row.weekday}, ${row.label}`}
      rows={[{ color: 'var(--series-entry)', label: 'Visitantes', value: String(row.entries) }]}
    />
  )
}

export function DailyTotalsChart({ data }: { data: DailyTotal[] }) {
  const rows: Row[] = data.map((d) => ({
    ...d,
    label: formatShortDate(d.day),
    weekday: WEEKDAYS_SHORT_PT[new Date(`${d.day}T12:00:00Z`).getUTCDay()],
  }))
  const openDays = rows.filter((r) => r.entries > 0)
  const avg = openDays.length ? openDays.reduce((s, r) => s + r.entries, 0) / openDays.length : 0

  return (
    <Card
      title="Visitantes por dia"
      subtitle={avg > 0 ? `Últimos 30 dias · média de ${Math.round(avg)} por dia com movimento` : 'Últimos 30 dias'}
    >
      <div className="h-52 md:h-60" role="img" aria-label="Gráfico de barras de visitantes por dia nos últimos 30 dias">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: 'var(--axis)' }}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip content={<DayTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
            {avg > 0 && (
              <ReferenceLine
                y={avg}
                stroke="var(--text-muted)"
                strokeWidth={1}
                label={{ value: 'Média', position: 'insideTopRight', fill: 'var(--text-muted)', fontSize: 11 }}
              />
            )}
            <Bar dataKey="entries" fill="var(--series-entry)" radius={[4, 4, 0, 0]} maxBarSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, LegendItem } from '@/components/ui/card'
import { axisTick, TooltipBox, type InjectedTooltipProps } from './chart-tooltip'

export type HourlyRow = { hour: number; label: string; entries: number; exits: number }

function HourTooltip({ active, payload }: InjectedTooltipProps<HourlyRow>) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <TooltipBox
      title={`${row.label} – ${String(row.hour + 1).padStart(2, '0')}:00`}
      rows={[
        { color: 'var(--series-entry)', label: 'Entradas', value: String(row.entries) },
        { color: 'var(--series-exit)', label: 'Saídas', value: String(row.exits) },
      ]}
    />
  )
}

export function HourlyFlowChart({ data }: { data: HourlyRow[] }) {
  return (
    <Card
      title="Fluxo por hora"
      subtitle="Entradas e saídas hoje"
      action={
        <div className="flex gap-3">
          <LegendItem color="var(--series-entry)" label="Entradas" />
          <LegendItem color="var(--series-exit)" label="Saídas" />
        </div>
      }
    >
      <div className="h-52 md:h-60" role="img" aria-label="Gráfico de barras de entradas e saídas por hora">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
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
            <Tooltip content={<HourTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
            <Bar dataKey="entries" fill="var(--series-entry)" radius={[4, 4, 0, 0]} maxBarSize={12} />
            <Bar dataKey="exits" fill="var(--series-exit)" radius={[4, 4, 0, 0]} maxBarSize={12} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

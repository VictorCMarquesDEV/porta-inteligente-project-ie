'use client'

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { axisTick, TooltipBox, type InjectedTooltipProps } from './chart-tooltip'

export type OccupancyRow = { label: string; occupancy: number | null }

function OccTooltip({ active, payload }: InjectedTooltipProps<OccupancyRow>) {
  const row = payload?.[0]?.payload
  if (!active || !row || row.occupancy == null) return null
  return (
    <TooltipBox
      title={row.label}
      rows={[{ color: 'var(--accent)', label: 'Pessoas no local', value: String(row.occupancy) }]}
    />
  )
}

export function OccupancyChart({ data, peak }: { data: OccupancyRow[]; peak: { value: number; label: string } | null }) {
  return (
    <Card
      title="Ocupação ao longo do dia"
      subtitle={peak && peak.value > 0 ? `Pico de ${peak.value} pessoas às ${peak.label}` : 'Pessoas no local a cada 15 min'}
    >
      <div className="h-52 md:h-60" role="img" aria-label="Gráfico de área da ocupação ao longo do dia">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: 'var(--axis)' }}
              interval="preserveStartEnd"
              minTickGap={32}
            />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip content={<OccTooltip />} cursor={{ stroke: 'var(--axis)', strokeWidth: 1 }} />
            <Area
              type="monotone"
              dataKey="occupancy"
              stroke="var(--accent)"
              strokeWidth={2}
              fill="var(--accent)"
              fillOpacity={0.1}
              connectNulls={false}
              isAnimationActive={false}
              activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2, fill: 'var(--accent)' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

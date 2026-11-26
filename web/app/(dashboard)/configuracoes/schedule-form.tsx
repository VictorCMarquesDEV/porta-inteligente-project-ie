'use client'

import { useMemo, useState, useTransition } from 'react'
import { Check, Copy, Loader2, Plus, Trash2 } from 'lucide-react'
import { saveSchedule } from '@/app/actions/schedule'
import { WEEKDAYS_PT } from '@/lib/time'
import type { ScheduleInterval } from '@/lib/types'

type Interval = Pick<ScheduleInterval, 'weekday' | 'start_time' | 'end_time'> & { key: string }

// Segunda → domingo
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
let keySeq = 0
const newKey = () => `i${++keySeq}`

function validate(intervals: Interval[]) {
  const errors = new Map<string, string>()
  for (const d of DAY_ORDER) {
    const day = intervals.filter((i) => i.weekday === d).sort((a, b) => a.start_time.localeCompare(b.start_time))
    day.forEach((i, k) => {
      if (!i.start_time || !i.end_time) errors.set(i.key, 'Preencha início e fim')
      else if (i.end_time <= i.start_time) errors.set(i.key, 'O fim deve ser depois do início')
      else if (k > 0 && i.start_time < day[k - 1].end_time) errors.set(i.key, 'Sobrepõe outro intervalo')
    })
  }
  return errors
}

export function ScheduleForm({
  deviceId,
  initialEnabled,
  timezone,
  initialIntervals,
}: {
  deviceId: string
  initialEnabled: boolean
  timezone: string
  initialIntervals: Omit<Interval, 'key'>[]
}) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [intervals, setIntervals] = useState<Interval[]>(() =>
    initialIntervals.map((i) => ({ ...i, key: newKey() })),
  )
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const errors = useMemo(() => validate(intervals), [intervals])

  const update = (key: string, patch: Partial<Interval>) => {
    setMessage(null)
    setIntervals((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  }
  const remove = (key: string) => {
    setMessage(null)
    setIntervals((prev) => prev.filter((i) => i.key !== key))
  }
  const add = (weekday: number) => {
    setMessage(null)
    const last = intervals.filter((i) => i.weekday === weekday).sort((a, b) => a.end_time.localeCompare(b.end_time)).at(-1)
    const start = last ? last.end_time : '08:00'
    const [h] = start.split(':').map(Number)
    const end = h + 4 >= 24 ? '24:00' : `${String(h + 4).padStart(2, '0')}:${start.split(':')[1]}`
    setIntervals((prev) => [...prev, { key: newKey(), weekday, start_time: start, end_time: end }])
  }
  const copyMondayToWeekdays = () => {
    setMessage(null)
    const monday = intervals.filter((i) => i.weekday === 1)
    setIntervals((prev) => [
      ...prev.filter((i) => i.weekday === 1 || i.weekday === 0 || i.weekday === 6),
      ...[2, 3, 4, 5].flatMap((d) => monday.map((m) => ({ ...m, weekday: d, key: newKey() }))),
    ])
  }

  function submit() {
    if (errors.size > 0) {
      setMessage({ ok: false, text: 'Corrija os intervalos destacados antes de salvar' })
      return
    }
    startTransition(async () => {
      const res = await saveSchedule({
        deviceId,
        enabled,
        intervals: intervals.map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time })),
      })
      setMessage(res.ok ? { ok: true, text: 'Agenda salva e aplicada' } : { ok: false, text: res.error })
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Liga/desliga */}
      <section className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-4 md:p-5">
        <div>
          <h2 className="text-sm font-semibold">Troca automática de modo</h2>
          <p className="mt-0.5 text-xs text-muted">
            {enabled
              ? 'Dentro dos horários abaixo: aberto ao público. Fora deles: segurança.'
              : 'Desligada: só o switch manual do painel muda o modo.'}{' '}
            Fuso: {timezone}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Troca automática de modo"
          onClick={() => {
            setMessage(null)
            setEnabled((v) => !v)
          }}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? 'bg-accent' : 'bg-surface-2 ring-1 ring-line'}`}
        >
          <span
            className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${enabled ? 'left-[22px]' : 'left-0.5'}`}
          />
        </button>
      </section>

      {/* Intervalos */}
      <section
        className={`rounded-2xl border border-line bg-surface p-4 transition md:p-5 ${enabled ? '' : 'opacity-60'}`}
      >
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Horários de funcionamento</h2>
            <p className="mt-0.5 text-xs text-muted">
              Para passar da meia-noite, divida em dois dias (ex.: 22h00–24h00 e 00h00–02h00).
            </p>
          </div>
          <button
            type="button"
            onClick={copyMondayToWeekdays}
            className="mx-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-ink-2 ring-1 ring-line transition hover:bg-surface-2 hover:text-ink md:mx-0"
          >
            <Copy className="size-3.5" aria-hidden /> Copiar segunda para dias úteis
          </button>
        </header>

        <ul className="divide-y divide-line">
          {DAY_ORDER.map((d) => {
            const day = intervals
              .filter((i) => i.weekday === d)
              .sort((a, b) => a.start_time.localeCompare(b.start_time))
            return (
              <li key={d} className="flex flex-col gap-2 py-3 md:flex-row md:items-start">
                <span className="w-24 shrink-0 pt-1.5 text-sm font-medium">{WEEKDAYS_PT[d]}</span>
                <div className="flex flex-1 flex-col gap-2">
                  {day.length === 0 && <span className="pt-1.5 text-sm text-muted">Fechado o dia todo</span>}
                  {day.map((i) => {
                    const err = errors.get(i.key)
                    return (
                      <div key={i.key} className="flex flex-wrap items-center gap-2">
                        <TimeInput
                          value={i.start_time}
                          invalid={!!err}
                          label={`${WEEKDAYS_PT[d]}: início`}
                          onChange={(v) => update(i.key, { start_time: v })}
                        />
                        <span className="text-muted">–</span>
                        <TimeInput
                          value={i.end_time}
                          end
                          invalid={!!err}
                          label={`${WEEKDAYS_PT[d]}: fim`}
                          onChange={(v) => update(i.key, { end_time: v })}
                        />
                        <button
                          type="button"
                          onClick={() => remove(i.key)}
                          className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-critical"
                          aria-label={`Remover intervalo de ${WEEKDAYS_PT[d]}`}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                        {err && <span className="text-xs text-critical">{err}</span>}
                      </div>
                    )
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => add(d)}
                  className="inline-flex items-center gap-1 self-start rounded-lg px-2 py-1.5 text-xs text-ink-2 transition hover:bg-surface-2 hover:text-ink"
                >
                  <Plus className="size-3.5" aria-hidden /> Intervalo
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {message && (
          <span
            role={message.ok ? 'status' : 'alert'}
            className={`inline-flex items-center gap-1.5 text-sm ${message.ok ? 'text-good-ink' : 'text-critical'}`}
          >
            {message.ok && <Check className="size-4" aria-hidden />}
            {message.text}
          </span>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-60"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Salvar
        </button>
      </div>
    </div>
  )
}

// Opções de 15 em 15 min. Valor interno "HH:MM"; exibição "HHhMM".
const START_OPTIONS = Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, '0')
  const m = String((i % 4) * 15).padStart(2, '0')
  return `${h}:${m}`
})
const END_OPTIONS = [...START_OPTIONS.slice(1), '24:00']
const showTime = (v: string) => v.replace(':', 'h')

function TimeInput({
  value,
  onChange,
  invalid,
  label,
  end = false,
}: {
  value: string
  onChange: (v: string) => void
  invalid: boolean
  label: string
  end?: boolean
}) {
  const base = end ? END_OPTIONS : START_OPTIONS
  // Valor salvo fora da grade de 15 min continua aparecendo como opção
  const options = base.includes(value) ? base : [...base, value].sort()
  return (
    <select
      value={value}
      aria-label={label}
      aria-invalid={invalid}
      onChange={(e) => onChange(e.target.value)}
      className={`tabular h-9 rounded-lg border bg-page px-2 text-sm outline-none focus:ring-2 focus:ring-accent/25 ${invalid ? 'border-critical' : 'border-line focus:border-accent'
        }`}
    >
      {options.map((t) => (
        <option key={t} value={t}>
          {showTime(t)}
        </option>
      ))}
    </select>
  )
}

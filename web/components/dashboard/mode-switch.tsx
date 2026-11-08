'use client'

import { useState, useTransition } from 'react'
import { CalendarClock, Check, Loader2, ShieldCheck, Users } from 'lucide-react'
import { setMode } from '@/app/actions/device'
import { formatTime } from '@/lib/time'
import type { Device, DeviceMode, ScheduleSettings } from '@/lib/types'

const OPTIONS: { mode: DeviceMode; label: string; hint: string; icon: typeof Users }[] = [
  { mode: 'counter', label: 'Aberto ao público', hint: 'Conta entradas e saídas', icon: Users },
  { mode: 'security', label: 'Segurança', hint: 'Porta aberta dispara o alarme', icon: ShieldCheck },
]

export function ModeSwitch({
  device,
  schedule,
  online,
  timezone,
}: {
  device: Device
  schedule: ScheduleSettings | null
  online: boolean
  timezone: string
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const applying = device.reported_mode !== device.desired_mode

  function choose(mode: DeviceMode) {
    if (mode === device.desired_mode || pending) return
    setError(null)
    startTransition(async () => {
      const res = await setMode(device.id, mode)
      if (!res.ok) setError(res.error)
    })
  }

  let scheduleText: string | null = null
  if (schedule?.enabled) {
    if (schedule.override_until) {
      scheduleText =
        schedule.override_until === 'infinity'
          ? 'Troca manual ativa até você mudar de novo'
          : `Troca manual ativa até ${formatTime(schedule.override_until, timezone)}; depois a agenda volta a mandar`
    } else {
      scheduleText = 'Agenda automática ativa'
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border border-line bg-surface p-4 md:p-5">
      <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-3">
        <h2 className="text-sm font-semibold">Modo de atuação</h2>
        <StatusLine applying={applying} online={online} pending={pending} />
      </div>

      <div className="mt-auto">
        <div role="radiogroup" aria-label="Modo de atuação" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
          {OPTIONS.map(({ mode, label, hint, icon: Icon }) => {
            const selected = device.desired_mode === mode
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={pending}
                onClick={() => choose(mode)}
                className={`flex flex-col items-start justify-center gap-1 rounded-lg px-3 py-2.5 text-left transition disabled:cursor-wait md:justify-start ${selected ? 'bg-surface shadow-sm ring-1 ring-line' : 'text-ink-2 hover:bg-surface/60'
                  }`}
              >
                <span className="flex items-center gap-2 text-[13px] leading-tight font-medium text-ink md:text-sm">
                  <Icon
                    className="size-4"
                    aria-hidden
                    style={{ color: selected ? (mode === 'counter' ? 'var(--mode-counter)' : 'var(--mode-security)') : undefined }}
                  />
                  {label}
                </span>
                <span className="hidden text-xs text-muted md:block">{hint}</span>
              </button>
            )
          })}
        </div>

        {scheduleText && (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-ink-2">
            <CalendarClock className="size-3.5 shrink-0" aria-hidden /> {scheduleText}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-center text-xs text-critical md:text-left">
            {error}
          </p>
        )}
      </div>
    </section>
  )
}

const STATUS_BASE =
  'flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-1 text-center text-xs md:w-auto md:justify-end md:rounded-none md:bg-transparent md:p-0 md:text-right'

function StatusLine({ applying, online, pending }: { applying: boolean; online: boolean; pending: boolean }) {
  if (pending || applying) {
    return (
      <span className={`${STATUS_BASE} bg-surface-2 text-ink-2`}>
        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
        {pending ? 'Enviando…' : online ? 'Aplicando na placa…' : 'Aguardando a placa ficar online'}
      </span>
    )
  }
  return (
    <span className={`${STATUS_BASE} bg-good/15 font-medium text-good-ink`}>
      <Check className="size-3.5 shrink-0" aria-hidden /> Confirmado pela placa
    </span>
  )
}

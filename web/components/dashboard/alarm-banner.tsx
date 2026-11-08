'use client'

import { useState, useTransition } from 'react'
import { BellOff, Loader2, Siren } from 'lucide-react'
import { silenceAlarm } from '@/app/actions/device'
import { formatTime } from '@/lib/time'
import type { Alarm } from '@/lib/types'

export function AlarmBanner({
  deviceId,
  active,
  openAlarm,
  timezone,
}: {
  deviceId: string
  active: boolean
  openAlarm: Alarm | undefined
  timezone: string
}) {
  const [pending, startTransition] = useTransition()
  const [requested, setRequested] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // O pai passa key = id do alarme: cada alarme novo recria o banner com estado limpo.
  if (!active) return null

  function silence() {
    setError(null)
    startTransition(async () => {
      const res = await silenceAlarm(deviceId)
      if (res.ok) setRequested(true)
      else setError(res.error)
    })
  }

  const waiting = pending || requested

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-critical/40 bg-critical/10 p-4 sm:flex-row sm:items-center"
    >
      <div className="flex items-center gap-3">
        <span className="alarm-pulse flex size-10 shrink-0 items-center justify-center rounded-full bg-critical text-white">
          <Siren className="size-5" aria-hidden />
        </span>
        <div>
          <p className="font-semibold">Alarme disparado</p>
          <p className="text-sm text-ink-2">
            Porta aberta com o modo segurança ativo
            {openAlarm ? ` · desde ${formatTime(openAlarm.started_at, timezone)}` : ''}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-1 sm:ml-auto sm:items-end">
        <button
          type="button"
          onClick={silence}
          disabled={waiting}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-critical px-4 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-70"
        >
          {waiting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BellOff className="size-4" aria-hidden />}
          {waiting ? 'Silenciando na placa…' : 'Silenciar alarme'}
        </button>
        <span className="text-xs text-ink-2">O modo segurança continua ativo</span>
        {error && <span className="text-xs text-critical">{error}</span>}
      </div>
    </div>
  )
}

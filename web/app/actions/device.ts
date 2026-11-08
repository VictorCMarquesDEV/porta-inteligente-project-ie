'use server'

import { z } from 'zod'
import { createClient, getUser } from '@/lib/supabase/server'

export type ActionResult = { ok: true } | { ok: false; error: string }

const modeSchema = z.object({
  deviceId: z.uuid(),
  mode: z.enum(['counter', 'security']),
})

/** Troca manual do modo (switch da home). A placa aplica no próximo heartbeat. */
export async function setMode(deviceId: string, mode: 'counter' | 'security'): Promise<ActionResult> {
  if (!(await getUser())) return { ok: false, error: 'Sessão expirada' }

  const parsed = modeSchema.safeParse({ deviceId, mode })
  if (!parsed.success) return { ok: false, error: 'Parâmetros inválidos' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('request_mode', {
    p_device: parsed.data.deviceId,
    p_mode: parsed.data.mode,
  })
  if (error) {
    console.error('[setMode]', error)
    return { ok: false, error: 'Não foi possível trocar o modo' }
  }
  return { ok: true }
}

/** Silencia o buzzer SEM desarmar o modo segurança. */
export async function silenceAlarm(deviceId: string): Promise<ActionResult> {
  if (!(await getUser())) return { ok: false, error: 'Sessão expirada' }
  if (!z.uuid().safeParse(deviceId).success) return { ok: false, error: 'Parâmetros inválidos' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('request_silence_alarm', { p_device: deviceId })
  if (error) {
    console.error('[silenceAlarm]', error)
    return {
      ok: false,
      error: error.message.includes('no active alarm')
        ? 'Não há alarme ativo'
        : 'Não foi possível silenciar o alarme',
    }
  }
  return { ok: true }
}

'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient, getUser } from '@/lib/supabase/server'
import type { ActionResult } from './device'

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido')
const endTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Horário inválido')

const intervalSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    start_time: time,
    end_time: endTime,
  })
  .refine((i) => i.end_time > i.start_time, { message: 'O fim deve ser depois do início' })

const scheduleSchema = z.object({
  deviceId: z.uuid(),
  enabled: z.boolean(),
  intervals: z.array(intervalSchema).max(7 * 12),
})

export type ScheduleInput = z.infer<typeof scheduleSchema>

/** Mesmo dia + sobreposição → erro (o banco também valida). */
function findOverlap(intervals: ScheduleInput['intervals']) {
  for (let d = 0; d < 7; d++) {
    const day = intervals.filter((i) => i.weekday === d).sort((a, b) => a.start_time.localeCompare(b.start_time))
    for (let k = 1; k < day.length; k++) {
      if (day[k].start_time < day[k - 1].end_time) return d
    }
  }
  return -1
}

export async function saveSchedule(input: ScheduleInput): Promise<ActionResult> {
  if (!(await getUser())) return { ok: false, error: 'Sessão expirada' }

  const parsed = scheduleSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos' }
  }
  if (findOverlap(parsed.data.intervals) >= 0) {
    return { ok: false, error: 'Há intervalos sobrepostos no mesmo dia' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('save_schedule', {
    p_device: parsed.data.deviceId,
    p_enabled: parsed.data.enabled,
    p_intervals: parsed.data.intervals,
  })
  if (error) {
    return { ok: false, error: 'Não foi possível salvar a agenda' }
  }

  revalidatePath('/configuracoes')
  revalidatePath('/')
  return { ok: true }
}

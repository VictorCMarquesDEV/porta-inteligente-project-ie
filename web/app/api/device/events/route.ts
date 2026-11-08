import { NextResponse } from 'next/server'
import { z } from 'zod'
import { authenticateDevice } from '@/lib/device-auth'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

/**
 * POST /api/device/events — lote de eventos da ESP32.
 *
 * Request:  { boot_id: number, events: [{ seq, type, occurred_at, payload? }] }
 * Response: { accepted, received }
 *
 * Idempotente: (device, boot_id, seq) repetido é ignorado, então a placa pode
 * reenviar o mesmo lote com segurança se não receber a resposta.
 */
const eventSchema = z.object({
  seq: z.number().int().positive(),
  type: z.enum([
    'entry',
    'exit',
    'door_open',
    'door_close',
    'alarm_on',
    'alarm_off',
    'alarm_silenced',
    'mode_changed',
    'boot',
  ]),
  occurred_at: z.iso.datetime({ offset: true }),
  payload: z.record(z.string(), z.unknown()).optional(),
})

const batchSchema = z.object({
  boot_id: z.number().int().nonnegative().max(0xffffffff),
  events: z.array(eventSchema).min(1).max(100),
})

export async function POST(request: Request) {
  const auth = await authenticateDevice(request)
  if ('error' in auth) return auth.error

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 })
  }

  const parsed = batchSchema.safeParse(body)
  if (!parsed.success) {
    // 422 = a placa NÃO deve reenviar este lote (está malformado)
    return NextResponse.json({ error: 'invalid payload', issues: parsed.error.issues }, { status: 422 })
  }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('device_ingest_events', {
    p_device: auth.deviceId,
    p_boot_id: parsed.data.boot_id,
    p_events: parsed.data.events,
  })
  if (error) {
    console.error('[events]', error)
    return NextResponse.json({ error: 'internal error' }, { status: 500 })
  }

  return NextResponse.json(data)
}

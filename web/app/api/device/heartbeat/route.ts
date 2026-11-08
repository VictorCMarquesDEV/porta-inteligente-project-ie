import { NextResponse } from 'next/server'
import { z } from 'zod'
import { authenticateDevice } from '@/lib/device-auth'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

/**
 * POST /api/device/heartbeat — chamado pela ESP32 a cada ~3 s.
 *
 * Request:  { reported_mode, door_state, alarm_active, fw, rssi, uptime_s, acked_commands: number[] }
 * Response: { desired_mode, server_time, commands: [{ id, type }] }
 *
 * É o canal servidor → placa: a resposta carrega o modo desejado e os comandos.
 */
const heartbeatSchema = z.object({
  reported_mode: z.enum(['counter', 'security']),
  door_state: z.enum(['open', 'closed']).optional(),
  alarm_active: z.boolean().optional(),
  fw: z.string().max(32).optional(),
  rssi: z.number().int().min(-127).max(0).optional(),
  uptime_s: z.number().int().nonnegative().optional(),
  acked_commands: z.array(z.number().int().positive()).max(50).default([]),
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

  const parsed = heartbeatSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid payload', issues: parsed.error.issues }, { status: 422 })
  }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('device_heartbeat', {
    p_device: auth.deviceId,
    p: parsed.data,
  })
  if (error) {
    console.error('[heartbeat]', error)
    return NextResponse.json({ error: 'internal error' }, { status: 500 })
  }

  return NextResponse.json(data)
}

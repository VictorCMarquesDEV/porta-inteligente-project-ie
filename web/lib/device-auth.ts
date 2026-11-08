import 'server-only'

import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Autentica a placa pelo header `Authorization: Bearer <token>`.
 * O banco guarda apenas sha256(token) em device_credentials.
 */
export async function authenticateDevice(
  request: Request,
): Promise<{ deviceId: string } | { error: NextResponse }> {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+([A-Za-z0-9]{32,128})$/.exec(header)
  if (!match) {
    return { error: NextResponse.json({ error: 'missing or malformed token' }, { status: 401 }) }
  }

  const tokenHash = createHash('sha256').update(match[1]).digest('hex')
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('device_credentials')
    .select('device_id')
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (error) {
    console.error('[device-auth]', error)
    return { error: NextResponse.json({ error: 'internal error' }, { status: 500 }) }
  }
  if (!data) {
    return { error: NextResponse.json({ error: 'invalid token' }, { status: 401 }) }
  }
  return { deviceId: data.device_id as string }
}

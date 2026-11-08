import 'server-only'

import { createClient } from '@supabase/supabase-js'

/**
 * Client com a SECRET key (ignora RLS). Uso EXCLUSIVO nas rotas /api/device/*,
 * depois de autenticar o token da placa. Nunca importe em código de cliente.
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

'use client'

import { createBrowserClient } from '@supabase/ssr'

/** Client do navegador: sessão do usuário via cookies. Usado para Realtime. */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  )
}

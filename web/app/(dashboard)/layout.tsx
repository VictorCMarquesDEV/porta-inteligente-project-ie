import { redirect } from 'next/navigation'
import { DoorClosed } from 'lucide-react'
import { getUser } from '@/lib/supabase/server'
import { NavLinks } from '@/components/nav-links'
import { logout } from '@/app/actions/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Defesa em profundidade: o proxy.ts já redireciona, mas validamos aqui também.
  const user = await getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-page/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <div className="flex items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-white">
              <DoorClosed className="size-4" aria-hidden />
            </span>
            <span className="hidden sm:inline">Porta Inteligente</span>
          </div>
          <NavLinks />
          <form action={logout} className="ml-auto">
            <button
              type="submit"
              className="rounded-lg px-3 py-1.5 text-sm text-ink-2 transition hover:bg-surface-2 hover:text-ink"
              title={user.email ?? undefined}
            >
              Sair
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  )
}
